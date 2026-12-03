import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {hash,makeEncoder,split} from '../liuyao-full-question-contrast-v01/data.mjs';
import {balancedFit,vectors} from '../liuyao-full-question-contrast-v01/model.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {phraseTraining,trainingPairs,evalGroups,freshRows,regression,audit} from './data.mjs';
import {tokenEncoder,fitSelector,probs,focus,compareTokens} from './tokens.mjs';

const stopLabel=k=>k==='outcome'||k==='ref';
async function encoder(){
  const raw=await makeEncoder(),cache=new Map();
  return async x=>{
    if(!cache.has(x))cache.set(x,await raw(x));
    return cache.get(x);
  };
}

async function train(){
  const enc=await tokenEncoder(),selector=await fitSelector(enc,phraseTraining()),uniform=[],selected=[];
  for(const r of trainingPairs()){
    const [a,b]=[await enc.tokens(r.a),await enc.tokens(r.b)],label=r.label==='outcome'?'changed':'shared';
    uniform.push({label,vector:compareTokens(a,b,a.map(()=>1),b.map(()=>1))});
    selected.push({label,vector:compareTokens(a,b,focus(selector,a),focus(selector,b))});
  }
  const fit=rows=>balancedFit(rows,['shared','changed']);
  writeFileSync('result-weights.json',JSON.stringify({source:process.env.GITHUB_SHA,selector,uniform:fit(uniform),selected:fit(selected)})+'\n');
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

const labels=['same','ref','outcome','context'];
const pick=p=>labels[p.indexOf(Math.max(...p))];
function combine(prev,change){
  const both=1-prev[3],old=prev[0]+prev[1],left=both*(1-change);
  return pick([left*prev[0]/old,left*prev[1]/old,both*change,prev[3]]);
}
async function score(){
  const bytes=readFileSync('result-weights.json'),model=JSON.parse(bytes);
  assert.equal(hash(bytes),process.env.LOCK_DIGEST);assert.equal(model.source,process.env.GITHUB_SHA);
  const path='experiments/liuyao-full-question-contrast-v01/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim(),'e75246df954d1bf199a6b38556115b4d343d5064');
  const prior=JSON.parse(gunzipSync(readFileSync(path))).aux;assert.deepEqual(prior.labels,labels);
  const enc=await tokenEncoder(),encode=await encoder(),routing=lockedRouting(encode);
  const downstream={locate:routing.locate,route:async(t,v)=>routing.expanded(await encode(t),v)};
  const groups=evalGroups(),goldByText=new Map(groups.flatMap(f=>f.cells.map(c=>[c.text,c])));
  const arms=['retained','prior','uniform','selected'],rows=[],stats={};
  for(const [panel,qs] of Object.entries({fresh:freshRows(groups),...regression()})){
    for(const q of qs){
      const whole=await encode(q.text),raw=routing.raw(whole),parts=split(q.text),pred={},change={};
      if(parts.length===2){
        const prev=probs(prior,(await vectors(encode,...parts)).joint);pred.prior=pick(prev);
        const [a,b]=[await enc.tokens(parts[0]),await enc.tokens(parts[1])];
        const weights={uniform:[a.map(()=>1),b.map(()=>1)],selected:[focus(model.selector,a),focus(model.selector,b)]};
        if(panel==='fresh'&&q.clauses)weights.oracle=parts.map(t=>enc.mask(goldByText.get(t)));
        for(const [arm,w] of Object.entries(weights)){
          const p=probs(arm==='uniform'?model.uniform:model.selected,compareTokens(a,b,...w))[1];
          change[arm]=p>=0.5;pred[arm]=combine(prev,p);
        }
      }
      const states={};
      for(const arm of arms)states[arm]=await gate(arm==='retained'||parts.length!==2?raw:stopLabel(pred[arm]),q.text,whole,downstream);
      rows.push({panel,id:q.id,variant:q.variant,text:q.text,multi:q.multi,route:q.route,pred,change,states});
    }
    stats[panel]=summary(rows.filter(r=>r.panel===panel),arms);
  }
  const reportFile='experiments/liuyao-full-question-contrast-v01/outputs/report.json.gz';
  assert.equal(execFileSync('git',['hash-object',reportFile],{encoding:'utf8'}).trim(),'356bddced56e072c50dcd6235a1d8824e43afa31'));
  const archive=JSON.parse(gunzipSync(readFileSync(reportFile)));
  const index=new Map(archive.rows.map(r=>[r.panel+'/'+r.id,r]));
  const differences=[];
  for(const row of rows.filter(r=>r.panel!=='fresh')){
    const p=row.panel==='grid'?'fresh':row.panel;
    const ref=index.get(p+'/'+row.id);
    assert.equal(ref.text,row.text);assert.equal(ref.multi,row.multi);assert.equal(ref.route,row.route);
    for(const [now,then] of [['retained','retained'],['prior','aux']]){
      const x=row.states[now],y=ref.states[then];
      if(x.stop!==y.stop||x.route!==y.route)differences.push({panel:row.panel,id:row.id,arm:now,current:[x.stop,x.route],archive:[y.stop,y.route]});
    }
  }
  assert.equal(index.size,rows.filter(r=>r.panel!=='fresh').length);
  console.log('REPLAY '+JSON.stringify(differences));
  const fresh=rows.filter(r=>r.panel==='fresh'),diagnostic={};
  for(const k of ['same','ref','outcome','ellipsisSame','ellipsisOutcome','background','excluded']){
    const sub=fresh.filter(r=>r.variant===k),expected={ellipsisSame:'same',ellipsisOutcome:'outcome',background:'context',excluded:'context'}[k]??k;
    const modes=['prior','uniform','selected',...(sub[0].pred.oracle?['oracle']:[])];
    diagnostic[k]={...summary(sub,arms),exact:Object.fromEntries(modes.map(a=>[a,sub.filter(r=>r.pred[a]===expected).length]))};
    if(!['background','excluded'].includes(k))diagnostic[k].goalCorrect=Object.fromEntries(modes.filter(a=>a!=='prior').map(a=>[a,sub.filter(r=>r.change[a]===(expected==='outcome')).length]));
  }
  const phrase={tp:0,fp:0,fn:0,exact:0,n:goldByText.size};
  for(const c of goldByText.values()){
    const bits=enc.mask(c),p=focus(model.selector,await enc.tokens(c.text)).map(x=>Number(x>=0.5));
    if(bits.every((v,i)=>v===p[i]))phrase.exact++;
    bits.forEach((v,i)=>{if(v&&p[i])phrase.tp++;else if(v)phrase.fn++;else if(p[i])phrase.fp++;});
  }
  const clear=(s,b)=>s.selected.miss<=s[b].miss&&s.selected.falseStop<=s[b].falseStop&&s.selected.multiSelected<=s[b].multiSelected&&s.selected.correct>=s[b].correct;
  const retain=differences.length===0&&Object.values(stats).every(s=>clear(s,'retained')&&clear(s,'prior'))&&diagnostic.outcome.exact.selected>diagnostic.outcome.exact.prior&&diagnostic.ellipsisOutcome.exact.selected>=diagnostic.ellipsisOutcome.exact.prior;
  const metrics={source:model.source,digest:hash(bytes),stats,diagnostic,phrase,differences,retain};
  writeFileSync('result-report.json',JSON.stringify({...metrics,rows},null,2)+'\n');
  console.log('METRICS '+JSON.stringify(metrics));
  for(const k of ['same','outcome','ellipsisOutcome','background']){
    const sub=fresh.filter(r=>r.variant===k);
    for(const good of [true,false]){
      const r=sub.find(r=>(r.states.selected.stop===r.multi)===good);
      if(r)console.log('EXAMPLE '+JSON.stringify({text:r.text,variant:k,pred:r.pred.selected,stop:r.states.selected.stop}));
    }
  }
  function emit(name,bytes){
    const zip=gzipSync(bytes);
    console.log(name+'_META '+JSON.stringify({length:zip.length,blob:createHash('sha1').update('blob '+zip.length+'\0').update(zip).digest('hex')}));
    for(const part of zip.toString('base64').match(/.{1,1800}/g))console.log(name+' '+part);
  }
  emit('REPORT',readFileSync('result-report.json'));emit('WEIGHT',bytes);
}
const phase=process.argv[2];
if(phase==='audit') audit();
else if(phase==='train') await train();
else if(phase==='score') await score();
else throw Error('Expected audit, train or score');
