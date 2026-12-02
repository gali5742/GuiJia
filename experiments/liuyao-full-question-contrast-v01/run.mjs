import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {audit,hash,makeEncoder,grid,newFamilies,pairsTrain,samples,marked,panels,split} from './data.mjs';
import {balancedFit,vectors,predict} from './model.mjs';
import {lockedRouting,gate} from './baseline.mjs';

const labels=['same','ref','outcome','context'];
const models=['separate','joint','aux'];
const stopLabel=k=>k==='ref'||k==='outcome';
async function encoder(){
  const raw=await makeEncoder(),cache=new Map();
  return async x=>{
    if(!cache.has(x))cache.set(x,await raw(x));
    return cache.get(x);
  };
}
function mask(x){return x.text.slice(0,x.start)+'此对象'+x.text.slice(x.start+x.span.length);}
async function train(){
  const encode=await encoder(),plain=[],joint=[],aug=[];
  async function add(x,y,label,annotations){
    const v=await vectors(encode,x,y);
    plain.push({label,vector:v.separate});joint.push({label,vector:v.joint});
    if(annotations&&label!=='context'){
      const [a,b]=annotations.map(mask);
      aug.push({label:label==='ref'?'same':label,vector:(await vectors(encode,a,b)).joint});
    }
  }
  for(const f of pairsTrain()){
    await add(f.lead,f.same,'same');
    await add(f.lead,f.extra,f.kind==='entity'?'ref':'outcome');
  }
  for(const f of samples('train'))for(const k of ['same','ref','outcome','fact','excluded']){
    await add(f.lead,f[k],labels.includes(k)?k:'context');
  }
  for(const f of marked('train'))for(const k of ['same','ref','outcome','fact','excluded']){
    await add(f.lead.text,f[k].text,labels.includes(k)?k:'context',[f.lead,f[k]]);
  }
  for(const r of grid(newFamilies('train')))await add(r.clauses[0].text,r.clauses[1].text,r.variant,r.clauses);
  assert.equal(plain.length,328);assert.equal(aug.length,168);
  const fit=rows=>balancedFit(rows,labels);
  const model={source:process.env.GITHUB_SHA,separate:fit(plain),joint:fit(joint),aux:fit([...joint,...aug])};
  writeFileSync('pair-weights.json',JSON.stringify(model)+'\n');
}
function summary(rows,arms){
  const s={single:rows.filter(r=>!r.multi).length,multi:rows.filter(r=>r.multi).length,known:rows.filter(r=>r.route).length};
  for(const arm of arms){
    const get=r=>r.states[arm];
    s[arm]={miss:rows.filter(r=>r.multi&&!get(r).stop).length,falseStop:rows.filter(r=>!r.multi&&get(r).stop).length,
      correct:rows.filter(r=>r.route&&r.route===get(r).route).length,multiSelected:rows.filter(r=>r.multi&&get(r).route!==null).length,
      afterStop:rows.filter(r=>get(r).stop).reduce((sum,r)=>sum+get(r).locateCalls+get(r).routeCalls,0)};
  }
  return s;
}
async function score(){
  const bytes=readFileSync('pair-weights.json'),model=JSON.parse(bytes);
  assert.equal(hash(bytes),process.env.LOCK_DIGEST);assert.equal(model.source,process.env.GITHUB_SHA);
  const encode=await encoder(),routing=lockedRouting(encode);
  const arms=['retained','aligned',...models],rows=[],stats={};
  const downstream={locate:routing.locate,route:async(t,v)=>routing.expanded(await encode(t),v)};
  for(const [panel,questions] of Object.entries(panels())){
    for(const q of questions){
      const whole=await encode(q.text),raw=routing.raw(whole),parts=split(q.text);
      const stops={retained:raw,aligned:await routing.previousStop(parts,raw)},pred={};
      const v=parts.length===2?await vectors(encode,...parts):null;
      for(const arm of models){
        pred[arm]=v?predict(model[arm],arm==='separate'?v.separate:v.joint):null;
        stops[arm]=v?stopLabel(pred[arm]):raw;
      }
      const states={};
      for(const arm of arms)states[arm]=await gate(stops[arm],q.text,whole,downstream);
      rows.push({panel,id:q.id,text:q.text,family:q.family,multi:q.multi,route:q.route,variant:q.variant,pred,states});
    }
    stats[panel]=summary(rows.filter(r=>r.panel===panel),arms);
  }
  const prior=JSON.parse(readFileSync('experiments/liuyao-identity-roles-v01/outputs/metrics.json','utf8')).stats;
  for(const [k,s] of Object.entries(stats))if(k!=='fresh'){
    const reference=prior[k==='roles'?'fresh':k].all;
    for(const arm of ['retained','aligned'])for(const key of ['miss','falseStop','multiSelected','correct'])assert.equal(s[arm][key],reference[arm][key],k+'/'+arm+'/'+key);
  }
  const fresh=rows.filter(r=>r.panel==='fresh'),diagnostic={};
  for(const k of ['same','ref','outcome']){
    const sub=fresh.filter(r=>r.variant===k);
    diagnostic[k]={...summary(sub,arms),exact:Object.fromEntries(models.map(arm=>[arm,sub.filter(r=>r.pred[arm]===k).length]))};
  }
  const noreg=(s,a,b)=>s[a].miss<=s[b].miss&&s[a].falseStop<=s[b].falseStop&&s[a].multiSelected<=s[b].multiSelected&&s[a].correct>=s[b].correct;
  const retain=Object.values(stats).every(s=>['aligned','retained'].every(b=>noreg(s,'aux',b)))&&stats.fresh.aux.miss<stats.fresh.retained.miss&&stats.fresh.aux.falseStop<stats.fresh.retained.falseStop;
  const metrics={source:model.source,digest:hash(bytes),stats,diagnostic,retain};
  writeFileSync('pair-report.json',JSON.stringify({...metrics,rows},null,2)+'\n');
  console.log('METRICS '+JSON.stringify(metrics));
  for(const k of ['same','ref','outcome']){
    const sub=fresh.filter(r=>r.variant===k);
    for(const good of [true,false]){
      const r=sub.find(r=>(r.states.aux.stop===r.multi)===good);
      if(r)console.log('EXAMPLE '+JSON.stringify({text:r.text,variant:k,pred:r.pred.aux,stop:r.states.aux.stop}));
    }
  }
  function emit(name,bytes){
    const zip=gzipSync(bytes);
    console.log(name+'_META '+JSON.stringify({length:zip.length,blob:createHash('sha1').update('blob '+zip.length+'\0').update(zip).digest('hex')}));
    for(const part of zip.toString('base64').match(/.{1,1800}/g))console.log(name+' '+part);
  }
  emit('REPORT',readFileSync('pair-report.json'));emit('WEIGHT',bytes);
}
const phase=process.argv[2];
if(phase==='audit') audit();
else if(phase==='train') await train();
else if(phase==='score') await score();
else throw Error('Expected audit, train or score');
