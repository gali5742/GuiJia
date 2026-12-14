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
const fit=rs=>balancedFit(rs,['other','target']);
function gold(row) {
  const spans=row.spans??row.links.flatMap(link=>link.map(i=>[row.marks[i].start,row.marks[i].end]));
  const masks=spans.map(([a,b])=>enc.mask({text:row.text,marks:[[a,b]]}));
  return Array.from({length:masks.length/2},(_,i)=>masks.slice(2*i,2*i+2));
}

async function fitObject() {
  const samples=[];
  for (const row of [...panel('training'),...pool.filter(r=>r.panel==='prose-train')]) {
    const ends=gold(row).map(pair=>pair[0].lastIndexOf(1));
    const tokens=await enc.tokens(row.text);
    for (const [i,vector] of tokens.entries()) samples.push({vector,label:ends.includes(i)?'target':'other'});
  }
  const {weights:[neg,pos]}=fit(samples);
  const diff=pos.map((v,i)=>v-neg[i]);
  const norm=Math.hypot(...diff);
  return diff.map(v=>v/norm);
}
const selectors={old:selector,learned:{...selector,object:await fitObject()}};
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
  const first=represent(model,tokens).pred.map(s=>s.split('/').map(Number));
  return {objects:objects.map(o=>o.i),results:results.map(r=>r.i),pairs,first};
}
const inside=([i,j],[o,r])=>o[i]===1 && r[j]===1;
const rankSamples={old:[],learned:[]};
for (const plan of ['160-0-0','160-100-0']) {
  for (const index of treatments[plan]) {
    const row=pool[index], target=gold(row), tokens=await enc.tokens(row.text);
    for (const [name,model] of Object.entries(selectors)) {
      for (const {edge,vector} of generate(tokens,model).pairs) {
        rankSamples[name].push({vector,label:target.some(pair=>inside(edge,pair))?'target':'other'});
      }
    }
  }
}
const rankers=Object.fromEntries(Object.entries(rankSamples).map(([k,s])=>[k,fit(s)]));
writeFileSync('out/selector.json',JSON.stringify({object:selectors.learned.object,rankers}));

// At most one hit per gold occurrence. Repeated predictions inside a span count as false positives.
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
function summarize(rows) {
  const stats={n:rows.length};
  for (const name of ['old','learned']) {
    const items=rows.map(r=>({predictions:r[name],gold:r.gold}));
    stats[name]=Object.fromEntries(['objects','results','all','first','reranked'].map(k=>[k,metrics(items,k)]));
  }
  return stats;
}
const previous=read('hist').filter(r=>r.spans);
const oral=JSON.parse(readFileSync(new URL('../liuyao-composition-v01/diagnostics/revealed-oral.json',import.meta.url)));
const sets={
  fresh:read('fresh').filter(r=>r.spans),
  encoder:previous.filter(r=>r.panel==='encoder120'),
  equivalent:previous.filter(r=>r.panel==='equivalence120'),
  binding:panel('evaluation').map(r=>r.marks?r:oral.find(x=>x.id===r.id))
};
assert.deepEqual(Object.values(sets).map(rs=>rs.length),[60,85,90,900]);
const report={source:process.env.GITHUB_SHA}, detail=[];
for (const [set,rows] of Object.entries(sets)) {
  const cases=[];
  for (const row of rows) {
    const tokens=await enc.tokens(row.text);
    const record={set,id:row.id,rel:row.rel};
    for (const [name,model] of Object.entries(selectors)) {
      const {objects,results,pairs,first}=generate(tokens,model);
      const ranked=pairs.map(p=>({...p,s:probs(rankers[name],p.vector)[1]})).sort((a,b)=>b.s-a.s);
      record[name]={objects,results,all:pairs.map(x=>x.edge),first,reranked:ranked.slice(0,4).map(x=>x.edge)};
      assert.equal(record[name].reranked.length,4);
    }
    record.gold=gold(row);
    cases.push(record);
    detail.push(record);
  }
  report[set]={...summarize(cases),relations:Object.fromEntries([...Map.groupBy(cases,r=>r.rel)].map(([k,rs])=>[k,summarize(rs)]))};
}
writeFileSync('out/ranking.json',JSON.stringify(report));
writeFileSync('out/ranking-detail.json.gz',gzipSync(JSON.stringify(detail)));
