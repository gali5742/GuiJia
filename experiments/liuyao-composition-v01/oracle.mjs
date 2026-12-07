import {probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';
import {anchors,represent} from '../liuyao-binding-reliability-v01/binding.mjs';
import assert from 'node:assert/strict';
const dot=(a,b)=>{let s=0;for(let k=0;k<a.length;k++)s+=a[k]*b[k];return s;};
const unit=v=>{const n=Math.hypot(...v)||1;return Array.from(v,x=>x/n);};
export const modes=['auto','object','result','both','edges','identities'];
export function counterfactuals(model,v,r,enc){
 const gold=anchors(r,enc),loc=r.marks.map(m=>enc.mask({text:r.text,marks:[[m.start,m.end]]}).lastIndexOf(1));
 const ids=new Map(r.links.map(([i,j])=>[loc[i]+'/'+loc[j],r.marks[i].key+':'+r.marks[j].key]));
 assert.equal(new Set(ids.values()).size,r.goals.length);
 const ranked=w=>v.map((x,i)=>({i,s:dot(x,w)})).sort((a,b)=>b.s-a.s);
 const o=ranked(model.object),g=ranked(model.result);
 function pooled(arr){const z=new Float64Array(512);for(const {i,s} of arr){const a=Math.exp(6*s);for(let j=0;j<512;j++)z[j]+=a*v[i][j];}return unit(z);}
 function make(mode){
 const oo=['auto','result'].includes(mode)?o.slice(0,4):o.filter(x=>gold.o.includes(x.i));
 const rr=['auto','object'].includes(mode)?g.slice(0,4):g.filter(x=>gold.r.includes(x.i));
 let edges=[];for(const {i} of oo)for(const {i:j} of rr){if(i===j)continue;const key=i+'/'+j,s=j-i,a=v[i],b=v[j],x=[s/v.length,Math.abs(s)/v.length,Math.exp(-Math.abs(s)/5),dot(a,b)];
 for(let k=0;k<24;k++){let u=0;for(let h=k;h<512;h+=24)u+=a[h]*b[h];x.push(12*u);}
 edges.push({i,j,key,s:probs(model.edge,x)[1],id:ids.get(key)});}
 edges.sort((a,b)=>b.s-a.s);if(['edges','identities'].includes(mode))edges=edges.filter(x=>x.id);
 if(mode==='identities'){const seen=new Set();edges=edges.filter(x=>{if(seen.has(x.id))return false;seen.add(x.id);return true;});}
 edges=edges.slice(0,4);const z=new Float64Array(512);for(const e of edges)for(let j=0;j<512;j++)z[j]+=e.s*(v[e.i][j]-v[e.j][j]);
 return [...pooled(oo),...pooled(rr),...unit(z),...Array.from({length:4},(_,i)=>edges[i]?.s??0)];
 }
 const features=Object.fromEntries(modes.map(k=>[k,make(k)]));assert.deepEqual(features.auto,represent(model,v).binding);
 return {features,mentionPairs:ids.size,identityPairs:new Set(ids.values()).size};
}