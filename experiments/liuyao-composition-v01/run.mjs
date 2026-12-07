import assert from 'node:assert/strict';
import os from 'node:os';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {balancedFit} from '../liuyao-full-question-contrast-v01/model.mjs';
import {makeEncoder} from '../liuyao-full-question-contrast-v01/data.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {tokenEncoder,probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';
import {represent} from '../liuyao-binding-reliability-v01/binding.mjs';
import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
import {tune,folds} from '../liuyao-binding-reliability-v01/reliability.mjs';
import {audit,draw,pools,natural,history,seeds,ratios} from './data.mjs';
import {counterfactuals,modes} from './oracle.mjs';
const dir='composition-results/';mkdirSync(dir,{recursive:true});const phase=process.argv[2],source=process.env.GITHUB_SHA;
const save=(k,x)=>writeFileSync(dir+k,k.endsWith('.gz')?gzipSync(JSON.stringify(x)):JSON.stringify(x));
const read=k=>JSON.parse(k.endsWith('.gz')?gunzipSync(readFileSync(dir+k)):readFileSync(dir+k));
const digest=b=>createHash('sha256').update(b).digest('hex');
if(phase==='audit'){audit();process.exit(0);}
const oldDir='../liuyao-binding-reliability-v01/outputs/',frozen=JSON.parse(gunzipSync(readFileSync(new URL(oldDir+'weights.json.gz',import.meta.url))));
const enc=await tokenEncoder(),raw=await makeEncoder(),original=countHead(),cache=new Map();
async function encode(t){if(!cache.has(t))cache.set(t,await raw(t));return cache.get(t);}
const routing=lockedRouting(encode),down={locate:routing.locate,route:async(t,v)=>routing.expanded(await encode(t),v)};
const labels=['single','multi'];
function fit(rows,key,seed){const a=rows.slice();for(let i=a.length-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=Math.floor((seed/4294967296)*(i+1));[a[i],a[j]]=[a[j],a[i]];}
 return balancedFit(a.map(r=>({label:r.multi?'multi':'single',vector:r[key]})),labels);}
async function features(r){const v=await enc.tokens(r.text),x=represent(frozen.selector,v);return {whole:await encode(r.text),role:x.role,binding:x.binding};}
if(phase==='train'){
 const p=pools(),seen=new Map(),models={},manifest={};
 for(const pct of ratios){const rows=draw(p,pct);manifest[pct]=rows.map(r=>({text:r.text,source:r.source,multi:r.multi}));
  for(const r of rows){if(!seen.has(r.text))seen.set(r.text,await features(r));Object.assign(r,seen.get(r.text));}
  for(const seed of seeds)for(const key of ['whole','role','binding'])models[[pct,seed,key].join('/')]=fit(rows,key,seed);}
 save('weights.json.gz',{source,models});save('membership.json.gz',manifest);process.exit(0);
}
if(phase==='oracle'){
 const previousCut=JSON.parse(readFileSync(new URL(oldDir+'calibration.json',import.meta.url))).cuts.binding.matched.t;
 async function prep(s){const rs=[];for(const r of panel(s).filter(r=>r.marks)){const v=await enc.tokens(r.text),z=counterfactuals(frozen.selector,v,r,enc);rs.push({...r,...z.features,mentions:z.mentionPairs,uniqueCount:z.identityPairs});}return rs;}
 const train=await prep('training'),models=Object.fromEntries(modes.map(k=>[k,fit(train,k,103)])),rows=[];
 const oral=JSON.parse(readFileSync(new URL('./diagnostics/revealed-oral.json',import.meta.url)));const originalOral=panel('evaluation').filter(r=>!r.marks);for(const r of oral){const sourceRow=originalOral.find(o=>o.id===r.id);assert.equal(sourceRow.text,r.text);assert.equal(sourceRow.multi,r.multi);const z=counterfactuals(frozen.selector,await enc.tokens(r.text),r,enc);Object.assign(r,z.features,{mentions:z.mentionPairs,uniqueCount:z.identityPairs,oral:true});}
 for(const r of [...await prep('evaluation'),...oral]){const cases={};for(const k of modes){assert.equal(r[k].length,frozen.binding.count.weights[0].length);cases[k]={frozen:probs(frozen.binding.count,r[k])[1],refit:probs(models[k],r[k])[1]};assert(Object.values(cases[k]).every(Number.isFinite));}
 rows.push({id:r.id,oral:!!r.oral,rel:r.rel,multi:r.multi,occurrences:r.mentions,identities:r.uniqueCount,cases});}
 save('oracle-verified.json.gz',{source,previousCut,rows});process.exit(0);
}
assert.equal(digest(readFileSync(dir+'weights.json.gz')),process.env.WEIGHT_LOCK);
const {models}=read('weights.json.gz'),keys=Object.keys(models);
async function score(input,useCuts){
 const rows=[];
 for(const r of input){const x=await features(r),s={base:probabilities(original,x.whole)[1]};
  for(const k of keys)s[k]=probs(models[k],x[k.split('/')[2]])[1];
  const row={id:r.id,family:r.family,topic:r.topic,text:r.text,rel:r.rel,multi:r.multi,panel:r.panel,s};
  if(useCuts){const stopped=await gate(true,r.text,x.whole,down);assert.equal(stopped.locateCalls+stopped.routeCalls,0);
   const release=Object.entries(s).some(([k,v])=>v<.5||v<(useCuts[k]?.t??.5));
   row.released=release?await gate(false,r.text,x.whole,down):null;
   row.stopped=stopped;
  }rows.push(row);
 }return rows;
}
const makeProxy=(rs,k)=>rs.map(r=>({family:r.family,multi:r.multi,n:2,reasons:{},s:{base:r.s.base,role:r.s[k],binding:r.s[k],reason:r.s.base,rawHead:r.s.base}}));
if(phase==='calibrate'){
 const rows=await score(natural('calibration')),cuts={},cv={};
 for(const k of keys){const rs=makeProxy(rows,k);cuts[k]=tune(rs).role.matched;cv[k]=folds(rs).map(f=>({held:f.held,cut:f.cuts.role.matched,val:f.validation.role}));}
 save('calibration.json',{source,cuts,cv,rows});process.exit(0);
}
assert.equal(phase,'evaluate');assert.equal(digest(readFileSync(dir+'calibration.json')),process.env.CAL_LOCK);
const cal=read('calibration.json');const fresh=await score(natural('evaluation'),cal.cuts),hist=await score(history(),cal.cuts);
function summary(rs,k,t){
 const o={miss:0,release:0,single:0,multi:0,selected:0,afterStop:0};
 for(const r of rs){const pass=r.s[k]<t;if(r.multi){o.multi++;o.miss+=Number(pass);if(pass&&r.released?.route!=null)o.selected++;}else{o.single++;o.release+=Number(pass);}
 if(!pass)o.afterStop+=r.stopped.locateCalls+r.stopped.routeCalls;}return o;
}
function panels(rs){return Object.fromEntries(['base',...keys].map(k=>[k,{default:summary(rs,k,.5),matched:summary(rs,k,cal.cuts[k]?.t??.5)}]));}
const groups=(rs,key)=>Object.fromEntries([...new Set(rs.map(key))].map(g=>[g,panels(rs.filter(r=>key(r)===g))]));
save('metrics.json',{source,host:os.cpus()[0].model,fresh:panels(fresh),hist:panels(hist),histPanels:groups(hist,r=>r.panel),relations:groups(fresh,r=>r.rel),topics:groups(fresh,r=>r.topic),foldTransfer:Object.fromEntries(keys.map(k=>[k,cal.cv[k].map(f=>({t:f.cut.t,miss:fresh.filter(r=>r.multi&&r.s[k]<f.cut.t).length,release:fresh.filter(r=>!r.multi&&r.s[k]<f.cut.t).length}))]))});
save('predictions.json.gz',{source,fresh,hist});
