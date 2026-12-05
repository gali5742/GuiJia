import assert from 'node:assert/strict';
import {balancedFit} from '../liuyao-full-question-contrast-v01/model.mjs';
import {probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';
import {relations} from './data.mjs';
const sigmoid=s=>1/(1+Math.exp(-Math.max(-40,Math.min(40,s))));
const dot=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s;};
function hidden(m,x){return m.w.map((w,k)=>m.identity?dot(w,x)+m.b[k]:Math.tanh(dot(w,x)+m.b[k]));}
function net(rows,key,aux,identity=false){
 const d=rows[0].f[key].length,h=12;let seed=48239;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const arr=(n,fn)=>Array.from({length:n},fn);
 const m={identity,w:arr(h,()=>arr(d,()=>0.03*(rand()-0.5))),b:arr(h,()=>0),out:arr(5,()=>arr(h,()=>0.2*(rand()-0.5))),bias:arr(5,()=>0)};
 const order=rows.map((_,i)=>i),nPos=rows.filter(r=>r.multi).length;
 for(let ep=0;ep<50;ep++){
  const rate=0.08/(1+ep/15);
  for(let i=order.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  for(const i of order){
   const r=rows[i],x=r.f[key],z=hidden(m,x),log=m.out.map((w,k)=>dot(w,z)+m.bias[k]);
   const grad=[(Number(r.multi)-sigmoid(log[0]))*rows.length/(2*(r.multi?nPos:rows.length-nPos)),0,0,0,0];
   if(aux&&relations.includes(r.rel)){const a=log.slice(1),p=a.map(s=>Math.exp(s-Math.max(...a))),total=p.reduce((s,v)=>s+v,0);
    for(let k=0;k<4;k++)grad[k+1]=0.35*(Number(r.rel===relations[k])-p[k]/total);}
   const dz=z.map((v,j)=>(identity?1:1-v*v)*grad.reduce((v,g,k)=>v+g*m.out[k][j],0));
   for(let k=0;k<5;k++){m.bias[k]+=rate*grad[k];for(let j=0;j<h;j++)m.out[k][j]+=rate*grad[k]*z[j];}
   for(let j=0;j<h;j++){m.b[j]+=rate*dz[j];for(let k=0;k<d;k++)m.w[j][k]+=rate*(dz[j]*x[k]-0.0001*m.w[j][k]);}
  }
 }
 assert(m.w.every(w=>w.every(Number.isFinite)));return m;
}
export function train(rows){
 const binary=(rs,key)=>balancedFit(rs.map(r=>({vector:r.f[key],label:r.multi?'multi':'single'})),['single','multi']);
 return {rawHead:binary(rows.filter(r=>r.f.raw),'raw'),linear:binary(rows,'whole'),identity:net(rows,'whole',false,true),mlp:net(rows,'whole',false),tokens:net(rows,'contextual',false),aux:net(rows,'contextual',true)};
}
export const names=['base','reason','sum','rawHead','linear','identity','mlp','tokens','aux'];
export const firstStage=k=>['reason','sum','rawHead'].includes(k);
export function predict(m,f){
 const s={base:f.base,reason:f.raw?(1+f.arg)/2:f.base,sum:f.raw?f.sum:f.base,rawHead:f.raw?probs(m.rawHead,f.raw)[1]:f.base,linear:probs(m.linear,f.whole)[1]};
 const rel={};
 if(f.raw){const i=f.masses.indexOf(Math.max(...f.masses));rel.fixed=relations[i];rel.conditional=relations[f.q.indexOf(Math.max(...f.q))];}
 for(const k of ['identity','mlp','tokens','aux']){
  const model=m[k],z=hidden(model,['identity','mlp'].includes(k)?f.whole:f.contextual);s[k]=sigmoid(dot(model.out[0],z)+model.bias[0]);
  if(k==='aux'){const a=model.out.slice(1).map((w,i)=>dot(w,z)+model.bias[i+1]);rel.aux=relations[a.indexOf(Math.max(...a))];}
 }
 assert(Object.values(s).every(Number.isFinite));return {s,rel};
}
export function stop(r,k,t){
 if(firstStage(k)&&r.n!==2)return r.s.base>=0.5;
 if(k==='reason'&&t===0.5)return ['ref','outcome'].includes(r.predRel.fixed);
 return r.s[k]>=t;
}
export function calibrate(rows,k,budget){
 const ts=[...new Set([0,0.5,1+Number.EPSILON,...rows.map(r=>r.s[k])])];
 const opts=ts.map(t=>({t,miss:rows.filter(r=>r.multi&&!stop(r,k,t)).length,release:rows.filter(r=>!r.multi&&!stop(r,k,t)).length}));
 const feasible=opts.filter(x=>x.miss<=budget);
 const best=(feasible.length?feasible:opts).sort((a,b)=>feasible.length?b.release-a.release||b.miss-a.miss||Math.abs(a.t-0.5)-Math.abs(b.t-0.5):a.miss-b.miss||b.release-a.release)[0];
 return {...best,feasible:!!feasible.length,budget};
}