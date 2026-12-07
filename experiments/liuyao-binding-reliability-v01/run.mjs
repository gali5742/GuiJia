import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import os from 'node:os';
import {panel,audit,historical,labels} from './data.mjs';
import {fitAnchors,anchors,represent,fitDecisions} from './binding.mjs';
import {names,rates,stop,tune,folds,group,metrics} from './reliability.mjs';
import {extractor} from '../liuyao-architecture-comparison-v01/features.mjs';
import {tokenEncoder,probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';
import {gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
const dir='binding-results/';mkdirSync(dir,{recursive:true});const source=process.env.GITHUB_SHA;
const hash=b=>createHash('sha256').update(b).digest('hex');
const save=(k,x)=>writeFileSync(dir+k,k.endsWith('.gz')?gzipSync(JSON.stringify(x)):JSON.stringify(x));
const read=k=>JSON.parse(k.endsWith('.gz')?gunzipSync(readFileSync(dir+k)):readFileSync(dir+k));
const phase=process.argv[2];if(phase==='audit'){audit();process.exit(0);}
const enc=await tokenEncoder();
if(phase==='train'){
 const rs=panel('training');for(const r of rs){r.v=await enc.tokens(r.text);r.anchors=anchors(r,enc);}
 const selector=fitAnchors(rs);for(const r of rs)Object.assign(r,represent(selector,r.v));
 save('weights.json.gz',{source,selector,role:fitDecisions(rs,'role'),binding:fitDecisions(rs,'binding')});process.exit(0);
}
const model=read('weights.json.gz');assert.equal(model.source,source);assert.equal(hash(readFileSync(dir+'weights.json.gz')),process.env.WEIGHT_LOCK);
const old=JSON.parse(gunzipSync(readFileSync(new URL('../liuyao-architecture-comparison-v01/outputs/weights.json.gz',import.meta.url)))).model;
const ex=await extractor();
async function score(rows,cuts){
 const result=[];
 for(const r of rows){
  const f=await ex.features(r.text),v=await enc.tokens(r.text),repr=represent(model.selector,v);
  const q={id:r.id,text:r.text,family:r.family??r.id,shape:r.shape,topic:r.topic,panel:r.panel,rel:r.rel,pair:r.pair,multi:r.multi,goals:r.goals,n:f.n,reasons:{},s:{base:f.base,reason:f.raw?(1+f.arg)/2:f.base,rawHead:f.raw?probs(old.rawHead,f.raw)[1]:f.base},predEdges:repr.pred,goldEdges:r.marks?anchors(r,enc).edges:null};
  if(f.raw){const idx=f.masses.indexOf(Math.max(...f.masses));q.reasons.reason=['same','ref','outcome','context'][idx];q.reasons.rawHead=q.reasons.reason;}
  for(const key of ['role','binding']){q.s[key]=probs(model[key].count,repr[key])[1];const p=probs(model[key].rel,repr[key]);q.reasons[key]=labels[p.indexOf(Math.max(...p))];}
  if(cuts){q.states={};for(const k of names)for(const op of ['default','matched']){
   const t=op==='default'?0.5:cuts[k].matched.t;
   q.states[k+'@'+op]=await gate(stop(q,k,t),r.text,f.whole,ex.downstream);
  }}
  result.push(q);
 }
 return result;
}
if(phase==='calibrate'){
 const rows=await score(panel('calibration'));save('calibration.json',{source,cuts:tune(rows),cv:folds(rows),rows});process.exit(0);
}
assert.equal(phase,'evaluate');assert.equal(hash(readFileSync(dir+'calibration.json')),process.env.CAL_LOCK);
const cal=read('calibration.json'),fresh=await score(panel('evaluation'),cal.cuts);
const hist=await score(historical().map(r=>({...r,rel:null,pair:undefined})),cal.cuts);
const reportGroups=(rs,key)=>Object.fromEntries(Object.entries(group(rs,key)).map(([k,sub])=>[k,metrics(sub)]));
const transfer={};
for(const k of names){transfer[k]={};for(const op of ['matched','ten','twenty']){const c=cal.cuts[k][op];transfer[k][op]={cal:c,test:rates(fresh,k,c.t)};}
 transfer[k].foldToTest=cal.cv.map(f=>rates(fresh,k,f.cuts[k].matched.t));}
const report={source,host:os.cpus()[0].model,independent:metrics(fresh),history:metrics(hist),historyPanels:reportGroups(hist,r=>r.panel),structures:reportGroups(fresh,r=>r.shape),topics:reportGroups(fresh,r=>r.topic),relations:reportGroups(fresh,r=>r.rel??'未分型'),transfer,cv:cal.cv};
for(const block of [report.independent,report.history])assert(Object.values(block).every(v=>v.afterStop===0));
save('metrics.json',report);save('predictions.json.gz',{source,fresh,hist});console.log(JSON.stringify(report.independent));