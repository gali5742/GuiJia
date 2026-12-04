import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {hash,makeEncoder,split} from '../liuyao-full-question-contrast-v01/data.mjs';
import {vectors} from '../liuyao-full-question-contrast-v01/model.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {trainRows,pairs,sets,audit} from './data.mjs';
import {fit,labels as relLabels} from './loss.mjs';
import {tokenEncoder,probs,focus,compareTokens} from '../liuyao-outcome-supervision-v01/tokens.mjs';

const stopLabel=k=>k==='outcome'||k==='ref';
async function encoder(){
  const raw=await makeEncoder(),cache=new Map();
  return async x=>{
    if(!cache.has(x))cache.set(x,await raw(x));
    return cache.get(x);
  };
}


async function roleInputs(encode,other,target){
  const local=await encode(target),ordered=await encode(other+'。'+target);
  return {local,paired:[...local,...ordered]};
}

const resultDir='experiments/liuyao-outcome-supervision-v01/outputs/';
function lockedResult(){return artifact(resultDir+'weights.json.gz','03d2e7a396873286a511ca6a0fb6e816b3d66e46');}
async function inputs(enc,encode,selector,x,y){
  const [a,b]=[await enc.tokens(x),await enc.tokens(y)];
  const focusVector=compareTokens(a,b,focus(selector,a),focus(selector,b));
  const full=await vectors(encode,x,y);
  return {v:[...full.separate,...focusVector],full,focusVector};
}
async function train(){
  const enc=await tokenEncoder(),encode=await encoder(),fixed=lockedResult(),rs=trainRows();
  for(const r of rs)r.v=(await inputs(enc,encode,fixed.selector,...r.parts)).v;
  const ts=pairs(rs);
  const model={source:process.env.GITHUB_SHA,point:fit(rs,ts,false),ranked:fit(rs,ts,true)};
  writeFileSync('flip-weights.json',JSON.stringify(model)+'\n');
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
function artifact(path,sha){
  assert.equal(execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim(),sha);
  return JSON.parse(gunzipSync(readFileSync(path)));
}
function withRoles(prev,change,both){
  const matched=both*(1-change),denom=prev[0]+prev[1];
  return pick([matched*prev[0]/denom,matched*prev[1]/denom,both*change,1-both]);
}

function grouped(items,arms){
  const twins=pairs(items);
  return Object.fromEntries(arms.map(arm=>[arm,{n:twins.length,
    actions:twins.filter(({same,outcome})=>!same.states[arm].stop&&outcome.states[arm].stop).length,
    ...(arm==='retained'?{}:{relations:twins.filter(({same,outcome})=>same.pred[arm]==='same'&&outcome.pred[arm]==='outcome').length,
      oracle:twins.filter(({same,outcome})=>same.oracle[arm]==='same'&&outcome.oracle[arm]==='outcome').length,
      ordered:twins.filter(({same,outcome})=>outcome.margin[arm]>same.margin[arm]).length})}]));
}
async function score(){
  const bytes=readFileSync('flip-weights.json'),model=JSON.parse(bytes);
  assert.equal(hash(bytes),process.env.LOCK_DIGEST);assert.equal(model.source,process.env.GITHUB_SHA);
  const prior=artifact('experiments/liuyao-full-question-contrast-v01/outputs/weights.json.gz','e75246df954d1bf199a6b38556115b4d343d5064').aux;
  const dir='experiments/liuyao-followup-request-v01/outputs/';
  const request=artifact(dir+'weights.json.gz','30be2760691f7c3860a7cdd3f65fd0557f9c2fb7').paired;
  const fixed=lockedResult(),enc=await tokenEncoder(),encode=await encoder(),routing=lockedRouting(encode);
  const downstream={locate:routing.locate,route:async(t,v)=>routing.expanded(await encode(t),v)};
  const arms=['retained','previous','point','ranked'],rows=[],stats={};
  for(const [panel,qs] of Object.entries(sets())){
    for(const q of qs){
      const whole=await encode(q.text),raw=routing.raw(whole),parts=split(q.text),pred={},oracle={},margin={};
      if(parts.length===2){
        const {v,full,focusVector}=await inputs(enc,encode,fixed.selector,...parts);
        const prev=probs(prior,full.joint),change=probs(fixed.selected,focusVector)[1];
        const roles=[await roleInputs(encode,parts[1],parts[0]),await roleInputs(encode,parts[0],parts[1])];
        const both=roles.map(r=>probs(request,r.paired)[0]).reduce((a,b)=>a*b,1);
        pred.previous=withRoles(prev,change,both);
        oracle.previous=withRoles(prev,change,1);
        margin.previous=Math.log(Math.max(1e-30,change))-Math.log(Math.max(1e-30,(1-change)*prev[0]/(prev[0]+prev[1])));
        for(const arm of ['point','ranked']){
          const p=probs(model[arm],v);
          oracle[arm]=relLabels[p.indexOf(Math.max(...p))];
          margin[arm]=Math.log(Math.max(1e-30,p[2]))-Math.log(Math.max(1e-30,p[0]));
          pred[arm]=pick([...p.map(x=>x*both),1-both]);
        }
      }
      const states={};
      for(const arm of arms)states[arm]=await gate(arm==='retained'||parts.length!==2?raw:stopLabel(pred[arm]),q.text,whole,downstream);
      rows.push({panel,id:q.id,text:q.text,parts,twin:q.twin,family:q.family,style:q.style,variant:q.variant,rel:q.rel,pred,oracle,margin,states,multi:q.multi,route:q.route});
    }
    stats[panel]=summary(rows.filter(r=>r.panel===panel),arms);
  }
  const archive=artifact(dir+'report.json.gz','5da2e73f9b6344760b7f983e90f9b7237f0dce7a');
  const index=new Map(archive.rows.map(r=>[r.panel+'/'+r.id,r])),diffs=[];
  for(const r of rows.filter(r=>r.panel!=='fresh')){
    const old=index.get((r.panel==='followup'?'fresh':r.panel)+'/'+r.id);
    assert.equal(old.text,r.text);assert.equal(old.route,r.route);assert.equal(old.multi,r.multi);
    for(const [a,b] of [['retained','retained'],['previous','paired']]){
      const x=r.states[a],y=old.states[b];if(x.stop!==y.stop||x.route!==y.route)diffs.push({panel:r.panel,id:r.id,arm:a,now:[x.stop,x.route],was:[y.stop,y.route]});
    }
  }
  assert.equal(index.size,rows.filter(r=>r.panel!=='fresh').length);
  const fresh=rows.filter(r=>r.panel==='fresh'),old=rows.filter(r=>r.panel==='followup');
  const paired={fresh:grouped(fresh,arms),history:grouped(old,arms),direct:grouped(fresh.filter(r=>r.style==='direct'),arms),indirect:grouped(fresh.filter(r=>r.style==='indirect'),arms)};
  const diagnostics={};
  for(const k of ['same','outcome','fact','exclude']){
    const sub=fresh.filter(r=>r.variant===k);
    diagnostics[k]=summary(sub,arms);
  }
  const clear=(s,a)=>s.ranked.miss<=s[a].miss&&s.ranked.falseStop<=s[a].falseStop&&s.ranked.multiSelected<=s[a].multiSelected&&s.ranked.correct>=s[a].correct;
  const retain=!diffs.length&&Object.values(stats).every(s=>clear(s,'retained')&&clear(s,'previous'))&&paired.fresh.ranked.relations>paired.fresh.previous.relations&&paired.history.ranked.relations>paired.history.previous.relations;
  const metrics={source:model.source,digest:hash(bytes),stats,paired,diagnostics,diffs,retain};
  writeFileSync('flip-report.json',JSON.stringify({...metrics,rows},null,2)+'\n');
  console.log('METRICS '+JSON.stringify(metrics));
  for(const good of [true,false]){
    const pair=pairs(fresh).find(({same,outcome})=>(same.pred.ranked==='same'&&outcome.pred.ranked==='outcome')===good);
    if(pair)console.log('EXAMPLE '+JSON.stringify(Object.values(pair).map(r=>({text:r.text,rel:r.rel,pred:r.pred.ranked,oracle:r.oracle.ranked,stop:r.states.ranked.stop}))));
  }
  function emit(name,bytes){
    const zip=gzipSync(bytes);
    console.log(name+'_META '+JSON.stringify({length:zip.length,blob:createHash('sha1').update('blob '+zip.length+'\0').update(zip).digest('hex')}));
    for(const part of zip.toString('base64').match(/.{1,1800}/g))console.log(name+' '+part);
  }
  emit('REPORT',readFileSync('flip-report.json'));emit('WEIGHT',bytes);
}
const phase=process.argv[2];
if(phase==='audit') audit();
else if(phase==='train') await train();
else if(phase==='score') await score();
else throw Error('Expected audit, train or score');
