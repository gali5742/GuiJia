import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';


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
  return {tokens,ids};
}
import {serialize} from 'node:v8';
import os from 'node:os';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {makeEncoder,split} from '../liuyao-full-question-contrast-v01/data.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const weights=new URL('../liuyao-binding-reliability-v01/outputs/weights.json.gz',import.meta.url);
const {selector}=JSON.parse(gunzipSync(readFileSync(weights)));
const enc=await tokenEncoder();

const raw=await makeEncoder();
const weightsFile=new URL('../liuyao-diversity-v01/outputs/selector.json',import.meta.url);
const {object,rankers}=JSON.parse(readFileSync(weightsFile));
const model={...selector,object};

const proba=(head,x)=>probs(head,x)[1];
function top(tokens,w) {
  return tokens.map((v,i)=>({i,s:dot(v,w)})).sort((a,b)=>b.s-a.s).slice(0,4);
}
function generate(tokens,model) {
  const objects=top(tokens,model.object),results=top(tokens,model.result);
  const pairs=[];
  for (const [oi,o] of objects.entries()) for (const [ri,r] of results.entries()) {
    if (o.i===r.i) continue;
    const delta=(r.i-o.i)/tokens.length;
    const vector=[o.s*5,r.s*5,oi/3,ri/3,delta,Math.abs(delta),Number(delta<0),
      Math.exp(-Math.abs(r.i-o.i)/5),dot(tokens[o.i],tokens[r.i])];
    pairs.push({edge:[o.i,r.i],vector});
  }
  return {objects:objects.map(o=>o.i),results:results.map(r=>r.i),pairs};
}


function spread(ranked) {
  const selected=[];
  const remaining=ranked.slice();
  // Discourage near-duplicates only when BOTH endpoints are close.
  function gain({edge:[a,b],s}) {
    let overlap=0;
    for (const {edge:[x,y]} of selected) {
      overlap=Math.max(overlap,Math.exp(-(Math.abs(a-x)+Math.abs(b-y))/2));
    }
    return s-.25*overlap;
  }
  while (selected.length<4 && remaining.length) {
    remaining.sort((a,b)=>gain(b)-gain(a));
    selected.push(remaining.shift());
  }
  return selected.sort((a,b)=>b.s-a.s);
}

const panels=JSON.parse(readFileSync('panels.json'));
const vectors=new Map(),whole=new Map();
const manifest={source:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,
  cpu:os.cpus()[0].model,arch:os.arch(),kernel:os.release(),node:process.version,
  encoder:JSON.parse(readFileSync('data/liuyao-semantic-embedding-execution-contract-v0.1.json')).encoder,
  selector:hash(readFileSync(weights)),ranker:hash(readFileSync(weightsFile)),panels:{},
  duplicates:0,widths:{},files:{}};
for(const [name,rows] of Object.entries(panels)) {
  manifest.panels[name]={n:rows.length,hash:hash(JSON.stringify(rows)),families:new Set(rows.map(r=>r.family)).size};
  for(const row of rows) {
    const {text}=row;
    if(!whole.has(text)) whole.set(text,await raw(text));
    if(name==='history'||name==='fresh') {
      for(const part of split(text)) if(!whole.has(part)) whole.set(part,await raw(part));
    }
    if(!vectors.has(text)) {
      const v=await enc.tokens(text);
      const ids=enc.ids(text);
      const generated=generate(v,model);
      const ranked=generated.pairs.map(p=>({...p,s:proba(rankers.learned,p.vector)})).sort((a,b)=>b.s-a.s);
      const links=spread(ranked).map(({edge,s})=>({edge,s}));
      assert(links.length>=2,text);
      manifest.duplicates+=links.length-new Set(links.map(x=>x.edge.join(','))).size;
      manifest.widths[links.length]=(manifest.widths[links.length]??0)+1;
      vectors.set(text,{v,ids,links,ranked,objects:generated.objects,results:generated.results});
    }
    const {ids}=vectors.get(text);
    for(const key of ['spans','requests','events']) if(row[key]) {
      row[key+'Tokens']=row[key].map(([a,b])=>{
        const ends=[a,b].map(j=>{
          const prefix=enc.ids(text.slice(0,j));
          assert.deepEqual(ids.slice(0,prefix.length),prefix,text);
          return prefix.length;
        });
        assert(ends[1]>ends[0],text);
        return ends;
      });
    }
  }
  console.log(name,rows.length,'encoded',vectors.size);
}
for(const [name,data] of Object.entries({panels,vectors,whole})) {
  const bytes=serialize(data);
  const file=name+'.bin';
  writeFileSync('frozen/'+file,bytes);
  manifest.files[file]={bytes:bytes.length,sha256:hash(bytes)};
}
manifest.count=vectors.size;
writeFileSync('out/snapshot.json',JSON.stringify(manifest));
