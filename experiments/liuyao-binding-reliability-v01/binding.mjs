import assert from 'node:assert/strict';
import {balancedFit} from '../liuyao-full-question-contrast-v01/model.mjs';
import {probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';
import {labels} from './data.mjs';
const dot=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s;};
const unit=v=>{const n=Math.hypot(...v)||1;return Array.from(v,x=>x/n);};
export function anchors(r,enc){
 if(!r.marks)return null;
 const marks=r.marks.map(m=>enc.mask({text:r.text,marks:[[m.start,m.end]]}).lastIndexOf(1));assert(marks.every(i=>i>=0));
 return {o:[...new Set(r.marks.flatMap((m,i)=>m.k==='object'?[marks[i]]:[]))],r:[...new Set(r.marks.flatMap((m,i)=>m.k==='result'?[marks[i]]:[]))],edges:[...new Set(r.links.map(([i,j])=>marks[i]+'/'+marks[j]))]};
}
function centroid(rows,key){
 const yes=new Float64Array(512),no=new Float64Array(512);let ny=0,nn=0;
 for(const r of rows)for(const [i,v] of r.v.entries()){
  const pos=r.anchors[key].includes(i),sum=pos?yes:no;if(pos)ny++;else nn++;
  for(let j=0;j<512;j++)sum[j]+=v[j];
 }
 return unit(yes.map((v,j)=>v/ny-no[j]/nn));
}
function edge(v,i,j){
 const a=v[i],b=v[j],s=j-i,out=[s/v.length,Math.abs(s)/v.length,Math.exp(-Math.abs(s)/5),dot(a,b)];
 // Preserve ordered interaction between the two contextual token vectors.
 for(let k=0;k<24;k++){let n=0;for(let h=k;h<512;h+=24)n+=a[h]*b[h];out.push(12*n);}
 return out;
}
export function fitAnchors(rows){
 const object=centroid(rows,'o'),result=centroid(rows,'r'),samples=[];
 for(const r of rows)for(const i of r.anchors.o)for(const j of r.anchors.r)samples.push({label:r.anchors.edges.includes(i+'/'+j)?'link':'other',vector:edge(r.v,i,j)});
 return {object,result,edge:balancedFit(samples,['other','link'])};
}
function top(scores){return scores.map((s,i)=>({s,i})).sort((a,b)=>b.s-a.s).slice(0,4);}
export function represent(model,v){
 const o=top(v.map(t=>dot(t,model.object))),r=top(v.map(t=>dot(t,model.result))),pairs=[];
 for(const a of o)for(const b of r)if(a.i!==b.i)pairs.push({i:a.i,j:b.i,s:probs(model.edge,edge(v,a.i,b.i))[1]});
 pairs.sort((a,b)=>b.s-a.s);
 function pooled(terms){const z=new Float64Array(512);for(const {s,i} of terms){const w=Math.exp(6*s);for(let j=0;j<512;j++)z[j]+=v[i][j]*w;}return unit(z);}
 const role=[...pooled(o),...pooled(r)],links=pairs.slice(0,4),z=new Float64Array(512);
 for(const e of links)for(let j=0;j<512;j++)z[j]+=e.s*(v[e.i][j]-v[e.j][j]);
 return {role,binding:[...role,...unit(z),...Array.from({length:4},(_,i)=>links[i]?.s??0)],pred:links.map(e=>e.i+'/'+e.j)};
}
export const fitDecisions=(rows,key)=>({
 count:balancedFit(rows.map(r=>({label:r.multi?'multi':'single',vector:r[key]})),['single','multi']),
 rel:balancedFit(rows.map(r=>({label:r.rel,vector:r[key]})),labels)
});
