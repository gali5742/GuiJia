// Exact selector, pair score and spread from liuyao-request-set-v01/freeze.mjs.
// Operate on this run's sealed raw tensors, with CLS and SEP stripped.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const unit=v=>{const n=Math.sqrt(dot(v,v))||1;return Float32Array.from(v,x=>x/n);};
export function probs(head,v){
  const scores=head.weights.map((w,i)=>dot(w,v)+head.bias[i]),m=Math.max(...scores);
  const p=scores.map(s=>Math.exp(s-m)),sum=p.reduce((a,b)=>a+b,0);
  return p.map(x=>x/sum);
}

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const weights=new URL('../liuyao-binding-reliability-v01/outputs/weights.json.gz',import.meta.url);
const {selector}=JSON.parse(gunzipSync(readFileSync(weights)));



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


const meta=JSON.parse(readFileSync('out/snapshot.json'));
const buffer=readFileSync('cache/tokens.bin');
assert.equal(hash(buffer),meta.raw);
const raw=new Float32Array(buffer.buffer,buffer.byteOffset,buffer.length/4);
const alignment=JSON.parse(gunzipSync(readFileSync('out/alignment.json.gz')));
const rows=[];
for(const [,id,start,n] of alignment) {
  const v=Array.from({length:n-2},(_,j)=>{
    const offset=512*(start+1+j);
    return unit(raw.subarray(offset,offset+512));
  });
  const generated=generate(v,model);
  const ranked=generated.pairs.map(p=>({...p,s:proba(rankers.learned,p.vector)})).sort((a,b)=>b.s-a.s);
  const links=spread(ranked).map(({edge,s})=>({edge,s}));
  rows.push({id,links,results:generated.results,all:ranked.map(p=>p.edge)});
}
const candidates=gzipSync(JSON.stringify(rows));
writeFileSync('out/candidates.json.gz',candidates);
writeFileSync('out/inputs.json',JSON.stringify({selector:hash(readFileSync(weights)),
  ranker:hash(readFileSync(weightsFile)),candidates:hash(candidates),raw:meta.raw}));
