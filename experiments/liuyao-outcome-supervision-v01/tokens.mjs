import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {balancedFit} from '../liuyao-full-question-contrast-v01/model.mjs';

const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const unit=v=>{const n=Math.sqrt(dot(v,v))||1;return Float32Array.from(v,x=>x/n);};
export function probs(head,v){
  const scores=head.weights.map((w,i)=>dot(w,v)+head.bias[i]),m=Math.max(...scores);
  const p=scores.map(s=>Math.exp(s-m)),sum=p.reduce((a,b)=>a+b,0);
  return p.map(x=>x/sum);
}
export async function tokenEncoder(){
  const dir=process.env.GUIJIA_TRANSFORMERS_PACKAGE_DIR;
  const e=JSON.parse(readFileSync('data/liuyao-semantic-embedding-execution-contract-v0.1.json')).encoder;
  assert.equal(JSON.parse(readFileSync(path.join(dir,'package.json'))).version,e.transformersJsVersion);
  const {pipeline,env}=await import(pathToFileURL(path.join(dir,'dist/transformers.node.mjs')).href);
  env.allowLocalModels=false;env.useBrowserCache=false;env.cacheDir=process.env.GUIJIA_ENCODER_CACHE_DIR;
  const extract=await pipeline('feature-extraction',e.modelId,{revision:e.revision,dtype:e.dtype,device:'cpu'});
  const cache=new Map();
  const ids=s=>s?Array.from(extract.tokenizer(s,{add_special_tokens:false}).input_ids.data,Number):[];
  async function tokens(text){
    if(cache.has(text))return cache.get(text);
    const plain=ids(text),wrapped=Array.from(extract.tokenizer(text).input_ids.data,Number);
    assert.deepEqual(wrapped.slice(1,-1),plain);
    const t=await extract([text],{pooling:'none',normalize:false});
    assert.deepEqual(t.dims,[1,wrapped.length,512]);
    const v=plain.map((_,i)=>unit(t.data.subarray((i+1)*512,(i+2)*512)));
    assert(v.length);cache.set(text,v);return v;
  }
  function mask(c){
    const plain=ids(c.text),bits=plain.map(()=>0);
    for(const [a,b] of c.marks){
      const left=ids(c.text.slice(0,a)),right=ids(c.text.slice(0,b));
      assert.deepEqual(plain.slice(0,left.length),left);assert.deepEqual(plain.slice(0,right.length),right);
      assert(right.length>left.length);bits.fill(1,left.length,right.length);
    }
    return bits;
  }
  return {tokens,mask};
}
export async function fitSelector(encoder,clauses){
  const rows=[];
  for(const c of clauses){
    const tokens=await encoder.tokens(c.text),mask=encoder.mask(c);
    tokens.forEach((v,i)=>rows.push({label:mask[i]?'result':'other',vector:v}));
  }
  return balancedFit(rows,['other','result']);
}
export const focus=(head,vs)=>vs.map(v=>probs(head,v)[1]);
export function compareTokens(a,b,wa,wb){
  function mean(vs,w){
    const pooled=new Float32Array(512);
    for(let i=0;i<vs.length;i++)for(let j=0;j<512;j++)pooled[j]+=vs[i][j]*w[i];
    return unit(pooled);
  }
  const x=mean(a,wa),y=mean(b,wb);
  const bestA=a.map(()=>-1),bestB=b.map(()=>-1);
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){
    const sim=dot(a[i],b[j]);
    if(wb[j]>0)bestA[i]=Math.max(bestA[i],sim*wb[j]);
    if(wa[i]>0)bestB[j]=Math.max(bestB[j],sim*wa[i]);
  }
  const avg=(v,w)=>dot(v,w)/Math.max(1e-9,w.reduce((s,x)=>s+x,0));
  return [...Array.from(x,(n,i)=>Math.abs(n-y[i])),5*(dot(x,y)-0.7),5*((avg(bestA,wa)+avg(bestB,wb))/2-0.7)];
}
