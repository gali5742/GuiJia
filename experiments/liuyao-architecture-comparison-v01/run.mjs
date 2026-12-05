import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {panel,training,regression,audit,relations} from './data.mjs';
import {extractor} from './features.mjs';
import {train,predict,stop,names,calibrate} from './models.mjs';
import {gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
const output='architecture-results/';mkdirSync(output,{recursive:true});
const bytes=x=>Buffer.from(JSON.stringify(x));
const hash=b=>createHash('sha256').update(b).digest('hex');
const save=(k,o)=>writeFileSync(output+k,k.endsWith('.gz')?gzipSync(bytes(o)):bytes(o));
const read=k=>{const b=readFileSync(output+k);return JSON.parse(k.endsWith('.gz')?gunzipSync(b):b);};
const phase=process.argv[2],source=process.env.GITHUB_SHA;
if(phase==='audit'){audit();process.exit(0);}
const ex=await extractor();
if(phase==='train'){
 const rs=training();for(const r of rs)r.f=await ex.features(r.text);
 save('weights.json.gz',{source,model:train(rs),n:rs.length});process.exit(0);
}
const model=read('weights.json.gz');assert.equal(model.source,source);
const digest=hash(readFileSync(output+'weights.json.gz'));
async function scores(rows){
 const out=[];
 for(const r of rows){
  const f=await ex.features(r.text),p=predict(model.model,f);
  out.push({id:r.id,text:r.text,multi:r.multi,goals:r.goals,route:r.route,rel:r.rel,twin:r.twin,family:r.family,topic:r.topic,shape:r.shape,panel:r.panel,
   n:f.n,s:p.s,predRel:p.rel,role1:f.u,role2:f.w,relationScores:f.q,requestProduct:f.both,masses:f.masses});
 }
 return out;
}
if(phase==='calibrate'){
 const rows=await scores(panel('calibration')),budget=rows.filter(r=>r.multi&&!stop(r,'base',0.5)).length;
 const thresholds=Object.fromEntries(names.map(k=>[k,calibrate(rows,k,budget)]));
 save('thresholds.json',{source,digest,budget,thresholds,rows});process.exit(0);
}
assert.equal(phase,'score');
const cal=read('thresholds.json');assert.equal(cal.digest,digest);assert.equal(cal.source,source);
assert.equal(process.env.CAL_LOCK,hash(readFileSync(output+'thresholds.json')));
const specs=Object.fromEntries([...names.map(k=>[k,[k,0.5]]),...names.map(k=>[k+'Matched',[k,cal.thresholds[k].t]])]);
async function evaluate(rows){
 for(const r of rows){
  const f=await ex.features(r.text);r.results={};
  for(const [name,[k,t]] of Object.entries(specs)){
   const s=stop(r,k,t),state=await gate(s,r.text,f.whole,ex.downstream);
   assert(!s||(!state.locateCalls&&!state.routeCalls&&state.route===null));
   r.results[name]=state;
  }
 }
}
function stats(rs){
 const out={n:rs.length,single:rs.filter(r=>!r.multi).length,multi:rs.filter(r=>r.multi).length,known:rs.filter(r=>r.route).length,arms:{}};
 for(const [a,[k]] of Object.entries(specs)){
  const d={miss:0,release:0,wrongEntry:0,wrongSelection:0,correctRoute:0,afterStop:0,pairs:0,bothActions:0,relationAction:[0,0,0,0],conditionalRelationAction:[0,0,0,0]};
  const groups=new Map();
  for(const r of rs){const x=r.results[a],ok=x.stop===r.multi;
   d.miss+=Number(r.multi&&!x.stop);d.release+=Number(!r.multi&&!x.stop);d.wrongEntry+=Number(r.multi&&x.locateCalls>0);
   d.wrongSelection+=Number(r.multi&&x.route!==null);d.correctRoute+=Number(!!r.route&&r.route===x.route);d.afterStop+=x.stop?x.locateCalls+x.routeCalls:0;
   const relation=k==='aux'?r.predRel.aux:['reason','sum','rawHead'].includes(k)?r.predRel.fixed:null;
   if(relation&&relations.includes(r.rel))d.relationAction[2*Number(relation!==r.rel)+Number(!ok)]++;
   if(['reason','sum','rawHead'].includes(k)&&r.predRel.conditional&&['same','ref','outcome'].includes(r.rel))d.conditionalRelationAction[2*Number(r.predRel.conditional!==r.rel)+Number(!ok)]++;
   if(r.twin){const g=groups.get(r.twin)||[];g.push({r,ok});groups.set(r.twin,g);}
  }
  for(const g of groups.values())if(g.length===2&&g[0].r.multi!==g[1].r.multi){d.pairs++;d.bothActions+=Number(g.every(x=>x.ok));}
  out.arms[a]=d;
 }
 return out;
}
const group=(rs,key)=>Object.fromEntries([...new Set(rs.map(key))].map(k=>[k,stats(rs.filter(r=>key(r)===k))]));
const fresh=await scores(panel('evaluation')),old=await scores(regression());await evaluate(fresh);await evaluate(old);
const metrics={source,digest,train:model.n,thresholds:cal.thresholds,independent:stats(fresh),topics:group(fresh,r=>r.topic),structures:group(fresh,r=>r.shape),parts:group(fresh,r=>String(r.n)),history:stats(old),historicalPanels:group(old,r=>r.panel)};
save('metrics.json',metrics);save('predictions.json.gz',{source,fresh,old});console.log('INDEPENDENT '+JSON.stringify(metrics.independent));