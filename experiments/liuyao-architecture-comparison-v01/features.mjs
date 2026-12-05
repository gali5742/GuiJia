import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {split,makeEncoder} from '../liuyao-full-question-contrast-v01/data.mjs';
import {relationFeatures} from '../liuyao-full-question-contrast-v01/model.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {lockedRouting} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {probs,focus,compareTokens,tokenEncoder} from '../liuyao-outcome-supervision-v01/tokens.mjs';
export function weights(exp,sha){
 const file='experiments/liuyao-'+exp+'-v01/outputs/weights.json.gz';
 assert.equal(execFileSync('git',['hash-object',file],{encoding:'utf8'}).trim(),sha);
 return JSON.parse(gunzipSync(readFileSync(file)));
}
export const countHead=()=>weights('contrast-training','05a1f221a5e34118d7bc257dcfe665980e8ea5bc').count;
export async function extractor(){
 const raw=await makeEncoder(),cache=new Map(),token=await tokenEncoder();
 const encode=async t=>{if(!cache.has(t))cache.set(t,await raw(t));return cache.get(t);};
 const count=countHead(),routing=lockedRouting(encode);
 const role=weights('followup-request','30be2760691f7c3860a7cdd3f65fd0557f9c2fb7').paired;
 const selector=weights('outcome-supervision','03d2e7a396873286a511ca6a0fb6e816b3d66e46').selector;
 const relation=weights('crossed-followup','ce26b5b23b2b51f710ca1ccfa8ef0c1afc468953').ranked;
 assert.deepEqual(relation.labels,['same','ref','outcome']);assert.equal(role.labels[0],'request');
 const roleScores=async (x,y)=>probs(role,[...await encode(x),...await encode(y+'。'+x)]);
 function pool(vs){const sum=new Float64Array(512);for(const v of vs)for(let j=0;j<512;j++)sum[j]+=v[j];const norm=Math.hypot(...sum)||1;return Array.from(sum,x=>x/norm);}
 async function features(text){
  const whole=await encode(text),base=probabilities(count,whole)[1];assert.equal(base>=0.5,routing.raw(whole));
  const vs=await token.tokens(text),mid=Math.ceil(vs.length/2);
  const contextual=[...whole,...pool(vs.slice(0,mid)),...pool(vs.slice(Math.min(mid,vs.length-1)))];
  const parts=split(text),f={whole,contextual,base,n:parts.length};
  if(parts.length===2){
   const [x,y]=parts,a=await token.tokens(x),b=await token.tokens(y);
   const v=[...relationFeatures(await encode(x),await encode(y),x,y),...compareTokens(a,b,focus(selector,a),focus(selector,b))];
   const q=probs(relation,v),u=await roleScores(x,y),w=await roleScores(y,x),both=u[0]*w[0];
   const masses=[...q.map(p=>both*p),1-both];
   Object.assign(f,{raw:[...u,...w,...q],q,u,w,both,masses,arg:Math.max(masses[1],masses[2])-Math.max(masses[0],masses[3]),sum:masses[1]+masses[2]});
  }
  return f;
 }
 return {features,downstream:{locate:routing.locate,route:async(t,v)=>routing.expanded(await encode(t),v)}};
}