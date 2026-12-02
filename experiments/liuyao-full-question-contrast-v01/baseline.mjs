import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {locateSpan,spanFeatures} from '../liuyao-referent-span-v01/spans.mjs';
import {base,dir,last,hash,split,threshold} from './data.mjs';
import {features,relationFeatures} from './model.mjs';
function withSpan(full,extras){
  const copy=full.slice();
  for(let i=0;i<6;i++)copy[504+i]=extras?.[i]??0;
  return copy;
}

const slots=['first','second'];
async function identityVector(encode,x,y){
  const a=await encode(x),b=await encode(y);
  const tips=spanFeatures(x,y,a,b);
  const vector=features(a,b);
  for(let i=0;i<tips.length;i++)vector[506+i]=tips[i];
  return vector;
}

function makeTerms(locator){
  const cache=new Map();
  return text=>{
    if(!cache.has(text))cache.set(text,slots.map(k=>locateSpan(text,locator[k]).text));
    return cache.get(text);
  };
}
async function align(encode,vector,left,right){
  const out=vector.slice();
  async function signals(x,y){
    const v=spanFeatures(x,y,await encode(x),await encode(y));
    return [v[0],v[1],v[5]];
  }
  const first=await signals(left[0],right[0]),second=await signals(left[1],right[1]);
  const crossA=await signals(left[0],right[1]),crossB=await signals(left[1],right[0]);
  for(let i=0;i<3;i++){
    out[497+i]=first[i];out[500+i]=second[i];out[503+i]=(crossA[i]+crossB[i])/2;
  }
  return out;
}
function select(model,v,min) {
  const p=probabilities(model,v), i=p.indexOf(Math.max(...p));
  return p[i]>=min ? model.labels[i] : null;
}



export function lockedRouting(encode){
  const path=dir+'/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim(),'3680accd94ad4b0656ef8b45c5a0016f45e4f9f4');
  const weights=JSON.parse(gunzipSync(readFileSync(path)));
  const gz=readFileSync(last+'/outputs/weights.json.gz');
  assert.equal(hash(gunzipSync(gz)),'084a8481077635a78c27ddddafb9c18858807353233fcdd3405f5816467fff1a');
  const baseline=JSON.parse(gunzipSync(gz));
  function old(v){
    const extra=select(baseline.extension,v,0.5);
    if(extra && extra!=='other') return extra;
    const route=select(base.routes,v,threshold);
    return route==='unresolved'?null:route;
  }
  function expanded(v,whole){
    const pred=select(weights.router,v,0.5);
    return pred && pred!=='other'?pred:old(whole);
  }
  async function locate(text){
    const parts=split(text);
    let best=null,score=-Infinity;
    for(const part of parts){
      const probability=probabilities(weights.locator,await encode(part))[1];
      if(probability>score){best=part;score=probability;}
    }
    return best??text;
  }


  const priorPath='experiments/liuyao-request-referent-v01/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',priorPath],{encoding:'utf8'}).trim(),'947c9dddf76c1aa306314d71191f9e58a4299253');
  const previous=JSON.parse(gunzipSync(readFileSync(priorPath)));
  function classify(head,v){const ps=probabilities(head,v),conf=Math.max(...ps);return {label:head.labels[ps.indexOf(conf)],conf};}

  const spanPath='experiments/liuyao-referent-span-v01/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',spanPath],{encoding:'utf8'}).trim(),'2d9f91ee68c484f899127e4a93a68ba57fd2c036');
  const anchor=JSON.parse(gunzipSync(readFileSync(spanPath)));


  const alignedPath='experiments/liuyao-identity-roles-v01/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',alignedPath],{encoding:'utf8'}).trim(),'d66193e2d395a2ddc74e4aeffc24851b5cf6acbc');
  const alignedModel=JSON.parse(gunzipSync(readFileSync(alignedPath)));
  const terms=makeTerms(alignedModel.locator);
  async function previousStop(parts,raw){
    if(parts.length!==2)return raw;
    const [x,y]=parts,a=await encode(x),b=await encode(y);
    const roles=[a,b].map(v=>classify(previous.roles,v));
    if(!roles.every(r=>r.conf>=0.55))return raw;
    const n=roles.filter(r=>r.label==='mention').length;
    if(n===1)return false;
    if(n!==2)return raw;
    const marks=parts.map(t=>locateSpan(t,anchor.locator).text);
    const v=await identityVector(encode,...marks);
    const id=probabilities(alignedModel.aligned,await align(encode,v,...marks.map(terms)))[1];
    const extra=spanFeatures(...marks,await encode(marks[0]),await encode(marks[1]));
    const out=probabilities(anchor.span,withSpan(relationFeatures(a,b,x,y),extra))[2];
    const p=[(1-out)*id,(1-out)*(1-id),out],max=Math.max(...p);
    return max>=0.55?p.indexOf(max)!==0:raw;
  }
  return {raw:v=>probabilities(baseline.count,v)[1]>=0.5,previousStop,locate,expanded};
}
// Count real invocations of the downstream functions for every decision.
export async function gate(stop,text,whole,downstream){
  let locateCalls=0,routeCalls=0;
  async function locate(){locateCalls++;return downstream.locate(text);}
  async function route(target){routeCalls++;return downstream.route(target,whole);}
  const result=stop?null:await route(await locate());
  assert.equal(locateCalls,Number(!stop));assert.equal(routeCalls,Number(!stop));
  return {stop,route:result,locateCalls,routeCalls};
}
