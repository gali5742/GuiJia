import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deserialize} from 'node:v8';
import {createHash} from 'node:crypto';
import {balancedFit} from '../liuyao-full-question-contrast-v01/model.mjs';
import {probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';

export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const manifest=JSON.parse(readFileSync(new URL('./outputs/snapshot.json',import.meta.url)));
export function frozen(name) {
  const file=name+'.bin';
  const bytes=readFileSync('frozen/'+file);
  assert.equal(digest(bytes),manifest.files[file].sha256);
  return deserialize(bytes);
}
export const proba=(head,x)=>probs(head,x)[1];
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export function marked(row) {
  const marks=row.spansTokens.map(([,b])=>b-1);
  return Array.from({length:marks.length/2},(_,i)=>marks.slice(2*i,2*i+2));
}
export function fit(rows,key,seed) {
  const a = rows.slice();
  for (let i=a.length-1; i>0; i--) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    const j = Math.floor(seed/4294967296*(i+1));
    [a[i],a[j]] = [a[j],a[i]];
  }
  return balancedFit(a.map(r => ({label:r.multi?'multi':'single',vector:r.features[key]})),['single','multi']);
}


export function pairInput(v,a,b) {
  const x=[];
  for (let j=0;j<2;j++) {
    const one=v[a[j]],two=v[b[j]];
    x.push(Number(a[j]===b[j]),dot(one,two));
    for (let k=0;k<512;k++) x.push(Math.abs(one[k]-two[k]));
  }
  return x;
}
export function roleInput(v,[i,j]) {
  return [...v[i],...v[j]];
}


export function distinct(links) {
  const byEndpoint=new Map();
  for(const link of links) {
    const key=link.edge.join('/');
    const prior=byEndpoint.get(key);
    if(!prior || link.s>prior.s) byEndpoint.set(key,link);
  }
  return [...byEndpoint.values()].sort((a,b)=>a.edge[0]-b.edge[0]||a.edge[1]-b.edge[1]);
}
export function graph(v,links,models) {
  const edges=links.map(({edge,s},i)=>({edge,s,i,role:proba(models[4],roleInput(v,edge))}));
  const pairs=[];
  const ordered=edges.slice().sort((a,b)=>a.edge[0]-b.edge[0]||a.edge[1]-b.edge[1]);
  for(const [index,a] of ordered.entries()) for(const b of ordered.slice(index+1)) {
    const x=pairInput(v,a.edge,b.edge);
    const ids=models.slice(0,4).map(h=>proba(h,x));
    pairs.push({a,b,ids,similar:[x[0],x[1],x[514],x[515]]});
  }
  return {edges,pairs};
}
function summary(rows) {
  const out=[];
  for(let i=0;i<rows[0].length;i++) {
    const values=rows.map(r=>r[i]);
    out.push(Math.min(...values),Math.max(...values),values.reduce((a,b)=>a+b,0)/values.length);
  }
  return out;
}
export function symmetric(v,g,selected=g.edges) {
  // Fix the summation order for floating point arithmetic. No rank or padding features.
  const edges=selected.slice().sort((a,b)=>a.edge[0]-b.edge[0]||a.edge[1]-b.edge[1]);
  const pooled=new Float64Array(1024);
  for(const {edge} of edges) for(let j=0;j<2;j++) {
    const token=v[edge[j]];
    for(let k=0;k<512;k++) pooled[512*j+k]+=token[k]/edges.length;
  }
  const pairRows=[];
  for(const {a,b,ids,similar} of g.pairs) {
    if(!edges.includes(a)||!edges.includes(b)) continue;
    const identity=ids;
    pairRows.push([...similar,...identity,a.role*b.role*(1-identity[3])]);
  }
  return [...pooled,...summary(edges.map(e=>[e.s,e.role])),...summary(pairRows)];
}

