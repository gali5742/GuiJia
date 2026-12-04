import assert from 'node:assert/strict';
import {probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';
export const labels=['same','ref','outcome'];
// Both arms train individual labels. The paired arm also compares scores on the exact same follow-up.
export function fit(rows,twins,ranked){
  const d=rows[0].v.length;
  const model={labels,bias:[0,0,0],weights:labels.map(()=>new Float64Array(d))};
  const counts=labels.map(k=>rows.filter(r=>r.rel===k).length);
  const contrasts=twins.map(({same,outcome})=>outcome.v.map((v,i)=>v-same.v[i]));
  const order=Array.from({length:rows.length},(_,i)=>i);let seed=2467;
  for(let epoch=0;epoch<90;epoch++){
    const rate=0.11/(1+epoch/30);
    for(let i=order.length-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=Math.floor(seed/4294967296*(i+1));[order[i],order[j]]=[order[j],order[i]];}
    for(let i=0;i<order.length;i++){
      const r=rows[order[i]],p=probs(model,r.v),y=labels.indexOf(r.rel);
      for(let k=0;k<labels.length;k++){
        const w=model.weights[k],g=((y===k?1:0)-p[k])*rows.length/(3*counts[y]);
        model.bias[k]+=rate*g;for(let j=0;j<d;j++)w[j]+=rate*(g*r.v[j]-0.0001*w[j]);
      }
      if(ranked&&i<contrasts.length){
        const v=contrasts[(i+epoch)%contrasts.length],a=model.weights[0],b=model.weights[2];
        let margin=0;for(let j=0;j<d;j++)margin+=(b[j]-a[j])*v[j];
        const update=rate/(1+Math.exp(margin));
        for(let j=0;j<d;j++){const delta=update*v[j];b[j]+=delta;a[j]-=delta;}
      }
    }
  }
  assert(model.bias.every(Number.isFinite)&&model.weights.every(w=>w.every(Number.isFinite)));
  return {...model,weights:model.weights.map(w=>Array.from(w))};
}
