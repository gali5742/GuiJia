// Standalone replay of the sealed extraction and set readout, without a training pass.
// Compare against the archived top-two score before applying multiplicity interventions.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';

import {probs,tokenEncoder} from '../liuyao-outcome-supervision-v01/tokens.mjs';


const weights=new URL('../liuyao-binding-reliability-v01/outputs/weights.json.gz',import.meta.url);
const {selector}=JSON.parse(gunzipSync(readFileSync(weights)));
const enc=await tokenEncoder();
const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0);
const weightsFile=new URL('../liuyao-diversity-v01/outputs/selector.json',import.meta.url);
const {object,rankers}=JSON.parse(readFileSync(weightsFile));
const model={...selector,object};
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

function pairInput(v,a,b) {
  const x=[];
  for (let j=0;j<2;j++) {
    const one=v[a[j]],two=v[b[j]];
    x.push(Number(a[j]===b[j]),dot(one,two));
    for (let k=0;k<512;k++) x.push(Math.abs(one[k]-two[k]));
  }
  return x;
}
function roleInput(v,[i,j]) {
  return [...v[i],...v[j]];
}

const proba=(head,x)=>probs(head,x)[1];
function graph(v,links,models) {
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
function symmetric(v,g,selected=g.edges,oracle=null) {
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
    const identity=ids.map((p,k)=>a.i+b.i===1 && k<3 ? (oracle?.[k]??p) : p);
    pairRows.push([...similar,...identity,a.role*b.role*(1-identity[3])]);
  }
  return [...pooled,...summary(edges.map(e=>[e.s,e.role])),...summary(pairRows)];
}
async function extract(text) {
  const v=await enc.tokens(text);
  const ranked=generate(v,model).pairs.map(p=>({...p,s:proba(rankers.learned,p.vector)})).sort((a,b)=>b.s-a.s);
  const links=spread(ranked);
  assert(links.length>=2,text);
  return {v,links};
}

const read=name=>JSON.parse(gunzipSync(readFileSync(new URL('./outputs/'+name+'.json.gz',import.meta.url))));
const {fresh,hist}=read('decisions');
const seeds=[103,271,811];
const models=seeds.map(seed=>read('heads-'+seed));
const arms=['Set','Pairs','Variable'];
const rows=[];
const report={source:process.env.GITHUB_SHA,counts:{},hits:{},contrast:{}};
for(const row of [...fresh,...hist.filter(r=>r.panel==='readout160')]) {
  const {v,links}=await extract(row.text);
  const pair=links.slice(0,2);
  const variants={two:pair,both:pair.concat(pair),first:[...pair,pair[0]],second:[...pair,pair[1]]};
  const record={id:row.id,text:row.text,multi:row.multi,links:pair,scores:{}};
  if(row.spans) {
    const target=gold(row);
    const rel=row.panel+'/'+row.rel;
    const hits=report.hits[rel]??={n:0,two:0,four:0};
    hits.n++;
    hits.two+=match(pair.map(x=>x.edge),target,inside).full;
    hits.four+=match(links.map(x=>x.edge),target,inside).full;
  }
  for(const [i,seed] of seeds.entries()) {
    const {heads,aux,newPairs}=models[i];
    for(const arm of arms) {
      const key=arm+'/'+seed;
      const stats=report.counts[row.panel]??={};
      const group=stats[key]??={n:0,replayFlips:0,maxGap:0};
      const predictions=record.scores[key]={};
      group.n++;
      for(const [name,edges] of Object.entries(variants)) {
        const g=graph(v,edges,arm==='Set'?aux:newPairs);
        const score=proba(heads[arm],symmetric(v,g));
        assert(Number.isFinite(score));
        predictions[name]=score;
        if(name==='two') {
          const stored=row.diagnostics[seed].top2[arm];
          group.replayFlips+=Number((score>=.5)!==(stored>=.5));
          group.maxGap=Math.max(group.maxGap,Math.abs(score-stored));
          continue;
        }
        const counts=group[name]??={stopToPass:0,passToStop:0,max:0};
        counts.stopToPass+=Number(score<.5 && predictions.two>=.5);
        counts.passToStop+=Number(score>=.5 && predictions.two<.5);
        counts.max=Math.max(counts.max,Math.abs(score-predictions.two));
      }
    }
  }
  rows.push(record);
}
// Pair ranking is computed solely on the original locked scores.
for(const pair of Map.groupBy(fresh.filter(r=>r.panel==='controlled'),r=>r.family+'/'+r.variant).values()) {
  assert.equal(pair.length,2);
  const [a,b]=pair;
  assert(!a.multi && b.multi);
  const rel=report.contrast[b.rel]??={};
  for(const k of Object.keys(a.s)) {
    const t=rel[k]??={n:0,rank:0,opposite:0,both:0};
    t.n++;
    t.rank+=Number(a.s[k]<b.s[k]);
    t.opposite+=Number(a.s[k]>b.s[k]);
    t.both+=Number(a.s[k]<.5 && b.s[k]>=.5);
  }
}
writeFileSync('out/multiplicity.json',JSON.stringify(report));
writeFileSync('out/multiplicity-detail.json.gz',gzipSync(JSON.stringify(rows)));
