// Locked inference replay. The training code is left at its original commit.
// Compare with both stored logits to expose any execution drift before attribution.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {tokenEncoder,probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';
const enc=await tokenEncoder();
const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0);
const archived=name=>JSON.parse(gunzipSync(readFileSync(new URL('./outputs/'+name+'.json.gz',import.meta.url))));
const source=new URL('../liuyao-diversity-v01/outputs/selector.json',import.meta.url);
const {object,rankers}=JSON.parse(readFileSync(source));
const original=new URL('../liuyao-binding-reliability-v01/outputs/weights.json.gz',import.meta.url);
const {selector}=JSON.parse(gunzipSync(readFileSync(original)));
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
function marked(row) {
  return gold(row).map(pair=>pair.map(mask=>mask.lastIndexOf(1)));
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
const empty=new Float64Array(512);
let aux;
function slots(v,links,truth=null) {
  const raw=[],extra=[],identity=[],roles=[];
  for (let i=0;i<4;i++) {
    const link=links[i];
    const [a,b]=link?.edge??[];
    raw.push(...(v[a]??empty),...(v[b]??empty),link?.s??0);
    const role=link?proba(aux[4],roleInput(v,link.edge)):0;
    roles.push(role);
    extra.push(truth?.roles?.[i]??role);
    for (let j=0;j<i;j++) {
      if (!link) {
        raw.push(0,0,0,0);
        extra.push(0,0,0,0);
        continue;
      }
      const other=links[j].edge;
      const x=pairInput(v,other,link.edge);
      raw.push(x[0],x[1],x[514],x[515]);
      const predicted=aux.slice(0,4).map(h=>proba(h,x));
      identity.push(predicted);
      // Direct equality is never substituted, even in the identity oracle.
      extra.push(...predicted.map((p,k)=>k<3?(truth?.ids?.[k]??p):p));
    }
  }
  return {raw,full:[...raw,...extra],identity,roles};
}

const report={source:process.env.GITHUB_SHA,seeds:{}};
const cases=archived('decisions');
for (const seed of [103,271,811]) {
  const checkpoint=archived('heads-'+seed);
  aux=checkpoint.aux;
  const head=checkpoint.heads.R2;
  const results=[];
  for (const r of [...cases.fresh,...cases.probe]) {
    if (!r.spans) continue;
    const v=await enc.tokens(r.text);
    const ranked=generate(v,model).pairs.map(p=>({...p,s:proba(rankers.learned,p.vector)})).sort((a,b)=>b.s-a.s);
    const links=spread(ranked);
    assert.equal(links.length,4);
    const edges=marked(r);
    const score=(items,truth)=>proba(head,slots(v,items,truth).full);
    const originalPair=links.slice(0,2);
    const annotated=edges.map((edge,i)=>({edge,s:links[i].s}));
    const pinned=[...annotated,...links.slice(2)];
    // Hold slots 3/4 and all four scores fixed. Compare both possible mention orders.
    const reverse=links.map((p,i)=>i<2?{edge:edges[1-i],s:p.s}:p);
    const values={
      automatic:score(links),
      removeTail:score(originalPair),
      twoPerfect:score(edges.map(edge=>({edge,s:1}))),
      twoScored:score(annotated),
      preserve:score(pinned),
      reverse:score(reverse),
      identity:score(pinned,{ids:r.labels}),
      role:score(pinned,{ids:r.labels,roles:r.request})
    };
    const prior=r.diagnostics[seed];
    results.push({id:r.id,panel:r.panel,multi:r.multi,rel:r.rel,hits:prior.hits,values,
      autoDelta:Math.abs(values.automatic-r.s['R2/'+seed]),
      oracleDelta:Math.abs(values.twoPerfect-prior.scores[0])});
  }
  assert.equal(results.length,90);
  report.seeds[seed]=results;
}
writeFileSync('out/slots.json',JSON.stringify(report));
