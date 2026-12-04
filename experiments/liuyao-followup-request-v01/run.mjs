import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {hash,makeEncoder,split} from '../liuyao-full-question-contrast-v01/data.mjs';
import {balancedFit,vectors} from '../liuyao-full-question-contrast-v01/model.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {oldTraining,rows as buildRows,training,evaluation,history,audit} from './data.mjs';
import {tokenEncoder,probs,focus,compareTokens} from '../liuyao-outcome-supervision-v01/tokens.mjs';

const stopLabel=k=>k==='outcome'||k==='ref';
async function encoder(){
  const raw=await makeEncoder(),cache=new Map();
  return async x=>{
    if(!cache.has(x))cache.set(x,await raw(x));
    return cache.get(x);
  };
}


const roles=['request','background','excluded'];
async function roleInputs(encode,other,target){
  const local=await encode(target),ordered=await encode(other+'。'+target);
  return {local,paired:[...local,...ordered]};
}
async function train(){
  const encode=await encoder(),local=[],paired=[];
  for(const r of [...oldTraining(),...buildRows(training())]){
    for(const i of [0,1]){
      const v=await roleInputs(encode,r.parts[1-i],r.parts[i]),label=r.roles[i];
      local.push({label,vector:v.local});paired.push({label,vector:v.paired});
    }
  }
  assert.equal(local.length,800);
  const model={source:process.env.GITHUB_SHA,local:balancedFit(local,roles),paired:balancedFit(paired,roles)};
  writeFileSync('request-weights.json',JSON.stringify(model)+'\n');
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

function artifact(path,sha){
  assert.equal(execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim(),sha);
  return JSON.parse(gunzipSync(readFileSync(path)));
}
function withRoles(prev,change,both){
  const matched=both*(1-change),denom=prev[0]+prev[1];
  return pick([matched*prev[0]/denom,matched*prev[1]/denom,both*change,1-both]);
}
async function score(){
  const bytes=readFileSync('request-weights.json'),model=JSON.parse(bytes);
  assert.equal(hash(bytes),process.env.LOCK_DIGEST);assert.equal(model.source,process.env.GITHUB_SHA);
  const prior=artifact('experiments/liuyao-full-question-contrast-v01/outputs/weights.json.gz','e75246df954d1bf199a6b38556115b4d343d5064').aux;
  const dir='experiments/liuyao-outcome-supervision-v01/outputs/';
  const fixed=artifact(dir+'weights.json.gz','03d2e7a396873286a511ca6a0fb6e816b3d66e46');
  const enc=await tokenEncoder(),encode=await encoder(),routing=lockedRouting(encode);
  const downstream={locate:routing.locate,route:async(t,v)=>routing.expanded(await encode(t),v)};
  const arms=['retained','previous','local','paired'],rows=[],stats={};
  for(const [panel,qs] of Object.entries({fresh:buildRows(evaluation()),...history()})){
    for(const q of qs){
      const whole=await encode(q.text),raw=routing.raw(whole),parts=split(q.text),pred={},guessed={};
      if(parts.length===2){
        const prev=probs(prior,(await vectors(encode,...parts)).joint);
        const [a,b]=[await enc.tokens(parts[0]),await enc.tokens(parts[1])];
        const change=probs(fixed.selected,compareTokens(a,b,focus(fixed.selector,a),focus(fixed.selector,b)))[1];
        pred.previous=combine(prev,change);
        const v=[await roleInputs(encode,parts[1],parts[0]),await roleInputs(encode,parts[0],parts[1])];
        for(const arm of ['local','paired']){
          const ps=v.map(x=>probs(model[arm],x[arm]));
          guessed[arm]=ps.map(p=>roles[p.indexOf(Math.max(...p))]);
          pred[arm]=withRoles(prev,change,ps[0][0]*ps[1][0]);
        }
        if(panel==='fresh')pred.oracle=withRoles(prev,change,Number(q.roles.every(k=>k==='request')));
      }
      const states={};
      for(const arm of arms)states[arm]=await gate(arm==='retained'||parts.length!==2?raw:stopLabel(pred[arm]),q.text,whole,downstream);
      rows.push({panel,id:q.id,text:q.text,variant:q.variant,rel:q.rel,roles:q.roles,guessed,pred,states,multi:q.multi,route:q.route});
    }
    stats[panel]=summary(rows.filter(r=>r.panel===panel),arms);
  }
  const archive=artifact(dir+'report.json.gz','bc36fba0520684c89c433b01e94a20898481e819');
  const index=new Map(archive.rows.map(r=>[r.panel+'/'+r.id,r]));
  const diffs=[];
  for(const r of rows.filter(r=>r.panel!=='fresh')){
    const old=index.get((r.panel==='last'?'fresh':r.panel)+'/'+r.id);
    assert.equal(old.text,r.text);assert.equal(old.multi,r.multi);assert.equal(old.route,r.route);
    for(const [a,b] of [['retained','retained'],['previous','selected']]){
      const x=r.states[a],y=old.states[b];
      if(x.stop!==y.stop||x.route!==y.route)diffs.push({panel:r.panel,id:r.id,arm:a,now:[x.stop,x.route],was:[y.stop,y.route]});
    }
  }
  assert.equal(index.size,rows.filter(r=>r.panel!=='fresh').length);
  const fresh=rows.filter(r=>r.panel==='fresh'),diagnostic={};
  for(const k of new Set(fresh.map(r=>r.variant))){
    const sub=fresh.filter(r=>r.variant===k);
    diagnostic[k]={n:sub.length,...summary(sub,arms),
      exact:Object.fromEntries(['previous','local','paired','oracle'].map(a=>[a,sub.filter(r=>r.pred[a]===r.rel).length])),
      tailRole:Object.fromEntries(['local','paired'].map(a=>[a,sub.filter(r=>r.guessed[a][1]===r.roles[1]).length]))};
  }
  const lastTail=Object.fromEntries(['ellipsisOutcome','ellipsisSame','background','excluded'].map(k=>[k,summary(rows.filter(r=>r.panel==='last'&&r.variant===k),arms)]));
  const ok=(s,b)=>s.paired.miss<=s[b].miss&&s.paired.falseStop<=s[b].falseStop&&s.paired.correct>=s[b].correct&&s.paired.multiSelected<=s[b].multiSelected;
  const retain=!diffs.length&&Object.values(stats).every(s=>ok(s,'retained')&&ok(s,'previous'))&&diagnostic.directOutcome.paired.miss<diagnostic.directOutcome.previous.miss&&lastTail.ellipsisOutcome.paired.miss<lastTail.ellipsisOutcome.previous.miss;
  const metrics={source:model.source,digest:hash(bytes),stats,diagnostic,lastTail,diffs,retain};
  writeFileSync('request-report.json',JSON.stringify({...metrics,rows},null,2)+'\n');
  console.log('METRICS '+JSON.stringify(metrics));
  for(const k of ['directSame','directOutcome','indirectOutcome','reported','fact','excluded']){
    for(const good of [true,false]){
      const r=fresh.find(r=>r.variant===k&&(r.states.paired.stop===r.multi)===good);
      if(r)console.log('EXAMPLE '+JSON.stringify({text:r.text,k,pred:r.pred,guessed:r.guessed.paired}));
    }
  }
  function emit(name,bytes){
    const zip=gzipSync(bytes);
    console.log(name+'_META '+JSON.stringify({length:zip.length,blob:createHash('sha1').update('blob '+zip.length+'\0').update(zip).digest('hex')}));
    for(const part of zip.toString('base64').match(/.{1,1800}/g))console.log(name+' '+part);
  }
  emit('REPORT',readFileSync('request-report.json'));emit('WEIGHT',bytes);
}
const phase=process.argv[2];
if(phase==='audit') audit();
else if(phase==='train') await train();
else if(phase==='score') await score();
else throw Error('Expected audit, train or score');
