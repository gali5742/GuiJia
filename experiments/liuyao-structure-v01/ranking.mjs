import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {balancedFit} from '../liuyao-full-question-contrast-v01/model.mjs';
import {probs,tokenEncoder} from '../liuyao-outcome-supervision-v01/tokens.mjs';
import {represent} from '../liuyao-binding-reliability-v01/binding.mjs';

import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
const read=k=>JSON.parse(readFileSync(k+'.json'));
const pool=read('pool'), treatments=read('treatments');
const weights=new URL('../liuyao-binding-reliability-v01/outputs/weights.json.gz',import.meta.url);
const {selector}=JSON.parse(gunzipSync(readFileSync(weights)));
const enc=await tokenEncoder();
const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0);
import {makeEncoder} from '../liuyao-full-question-contrast-v01/data.mjs';
import {createHash} from 'node:crypto';

const seed=Number(process.env.SEED);
const raw=await makeEncoder();
const weightsFile=new URL('../liuyao-diversity-v01/outputs/selector.json',import.meta.url);
const {object,rankers}=JSON.parse(readFileSync(weightsFile));
const selectors={old:selector,learned:{...selector,object}};
const arms=['whole','original','object','rank','combined','spread'];
const digest=b=>createHash('sha256').update(b).digest('hex');
const meta={source:process.env.GITHUB_SHA,seed,arms,selector:digest(readFileSync(weightsFile))};
function gold(row) {
  const spans=row.spans??row.links.flatMap(link=>link.map(i=>[row.marks[i].start,row.marks[i].end]));
  const masks=spans.map(([a,b])=>enc.mask({text:row.text,marks:[[a,b]]}));
  return Array.from({length:masks.length/2},(_,i)=>masks.slice(2*i,2*i+2));
}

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
const inside=([i,j],[o,r])=>o[i]===1 && r[j]===1;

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
function combine(tokens,role,edges) {
  const z=new Float64Array(512);
  for (const {edge:[i,j],s} of edges) {
    for (let k=0;k<512;k++) z[k]+=s*(tokens[i][k]-tokens[j][k]);
  }
  const norm=Math.hypot(...z)||1;
  return [...role,...z.map(x=>x/norm),...Array.from({length:4},(_,i)=>edges[i]?.s??0)];
}
async function extract(text) {
  const v=await enc.tokens(text);
  const features={whole:await raw(text)};
  const predictions={};
  for (const [name,model] of Object.entries(selectors)) {
    const x=represent(model,v);
    const {objects,results,pairs}=generate(v,model);
    const ranked=pairs.map(p=>({...p,s:probs(rankers[name],p.vector)[1]})).sort((a,b)=>b.s-a.s);
    const original=name==='old'?'original':'object';
    const sorted=name==='old'?'rank':'combined';
    features[original]=x.binding;
    features[sorted]=combine(v,x.role,ranked.slice(0,4));
    predictions[original]=x.pred.map(k=>k.split('/').map(Number));
    predictions[sorted]=ranked.slice(0,4).map(x=>x.edge);
    predictions[name+'All']=pairs.map(p=>p.edge);
    if (name==='learned') {
      const chosen=spread(ranked);
      features.spread=combine(v,x.role,chosen);
      predictions.spread=chosen.map(p=>p.edge);
      Object.assign(predictions,{objects,results});
    }
  }
  return {features,predictions};
}
function fit(rows,key,seed) {
  const a = rows.slice();
  for (let i=a.length-1; i>0; i--) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    const j = Math.floor(seed/4294967296*(i+1));
    [a[i],a[j]] = [a[j],a[i]];
  }
  return balancedFit(a.map(r => ({label:r.multi?'multi':'single',vector:r.features[key]})),['single','multi']);
}

function match(pred,targets,accept) {
  const used=new Map();
  function tryMatch(i,visited) {
    for (const [j,t] of targets.entries()) {
      if (visited.has(j)||!accept(pred[i],t)) continue;
      visited.add(j);
      if (!used.has(j)||tryMatch(used.get(j),visited)) {
        used.set(j,i);
        return true;
      }
    }
    return false;
  }
  pred.forEach((_,i)=>tryMatch(i,new Set()));
  return {hits:used.size,pred:pred.length,gold:targets.length,full:Number(targets.length===used.size)};
}
function metrics(items,target) {
  const totals={hits:0,gold:0,pred:0,full:0};
  for (const {predictions,gold} of items) {
    const anchors=['objects','results'].includes(target);
    const labels=anchors?[...new Map(gold.map(g=>{
      const mask=g[Number(target==='results')];
      return [mask.join(''),mask];
    })).values()]:gold;
    const count=match(predictions[target],labels,anchors?(i,m)=>m[i]===1:inside);
    for (const k of Object.keys(totals)) totals[k]+=count[k];
  }
  const {hits,pred,gold}=totals;
  return {...totals,falsePositives:pred-hits,precision:hits/pred,recall:hits/gold,f1:2*hits/(pred+gold)};
}

const train=new Map();
for (const i of new Set(Object.values(treatments).flat())) {
  const {features}=await extract(pool[i].text);
  train.set(i,{multi:pool[i].multi,features});
}
const heads={};
for (const [plan,ids] of Object.entries(treatments)) {
  for (const arm of arms) {
    heads[plan+'/'+arm]=fit(ids.map(i=>train.get(i)),arm,seed);
  }
}
train.clear();
const lock=JSON.stringify(heads);
meta.weights=digest(lock);
writeFileSync('out/heads-'+seed+'.json.gz',gzipSync(lock));
const diagnostics={};
const oral=JSON.parse(readFileSync(new URL('../liuyao-composition-v01/diagnostics/revealed-oral.json',import.meta.url)));
const legacy=new Map(panel('evaluation').map(r=>[r.text,r.marks?r:oral.find(x=>x.id===r.id)]));
for (const split of ['cal','fresh','hist']) {
  const rows=read(split);
  const values=Object.fromEntries(Object.keys(heads).map(k=>[k,[]]));
  for (const [i,row] of rows.entries()) {
    const {features,predictions}=await extract(row.text);
    for (const [key,model] of Object.entries(heads)) {
      values[key].push(probs(model,features[key.split('/')[1]])[1]);
    }
    if (seed!==103 || split==='cal') continue;
    let target;
    if (row.spans) target=gold(row);
    if (legacy.has(row.text)) target=gold(legacy.get(row.text));
    if (!target) continue;
    const panel=split==='fresh'?'fresh':legacy.has(row.text)?'binding900':row.panel;
    (diagnostics[panel]??=[]).push({i,id:row.id,rel:row.rel,predictions,gold:target});
  }
  assert.equal(digest(JSON.stringify(heads)),meta.weights);
  const data=gzipSync(JSON.stringify(values));
  meta[split]=digest(data);
  writeFileSync('out/'+split+'-q8-'+seed+'.json.gz',data);
}
writeFileSync('out/q8-'+seed+'.json',JSON.stringify(meta));
if (seed===103) {
  assert.equal(diagnostics.fresh.length,60);
  assert.equal(diagnostics.binding900.length,900);
  const summary={};
  for (const [panel,items] of Object.entries(diagnostics)) {
    summary[panel]={n:items.length};
    for (const k of Object.keys(items[0].predictions)) summary[panel][k]=metrics(items,k);
    for (const item of items) {
      item.hits=Object.fromEntries(arms.slice(1).map(k=>[k,match(item.predictions[k],item.gold,inside).hits]));
    }
  }
  writeFileSync('out/ranking.json',JSON.stringify(summary));
  writeFileSync('out/bindings.json.gz',gzipSync(JSON.stringify(diagnostics)));
}
