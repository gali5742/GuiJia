import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {balancedFit} from '../liuyao-full-question-contrast-v01/model.mjs';
import {probs,tokenEncoder} from '../liuyao-outcome-supervision-v01/tokens.mjs';
import {represent} from '../liuyao-binding-reliability-v01/binding.mjs';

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
const model={...selector,object};
const arms=['D0','D1','D2','R0','R1','R2raw','R2','R3'];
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

const train=treatments.D3.map(i=>pool[i]);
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
// Fit auxiliary targets only where the two literal mentions have a label.
// A missing label is distinct from a negative example.
const names=['object','result','event','equal','request'];
const examples=names.map(()=>[]);
for (const r of train) {
  if (!r.spans || !r.labels) continue;
  const v=await enc.tokens(r.text);
  const edges=marked(r);
  const vector=pairInput(v,...edges);
  r.labels.forEach((y,j)=>{
    if (y!=null) examples[j].push({multi:!!y,features:{x:vector}});
  });
  edges.forEach((e,i)=>examples[4].push({multi:!!(r.request??[1,1])[i],features:{x:roleInput(v,e)}}));
}
const aux=examples.map(rows=>fit(rows,'x',seed));
meta.supervision=examples.map((rs,i)=>[names[i],rs.length,rs.filter(r=>r.multi).length]);
const proba=(head,x)=>probs(head,x)[1];
const empty=new Float64Array(512);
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
async function extract(text) {
  const v=await enc.tokens(text);
  const {role}=represent(model,v);
  const ranked=generate(v,model).pairs.map(p=>({...p,s:proba(rankers.learned,p.vector)})).sort((a,b)=>b.s-a.s);
  const links=spread(ranked);
  const {raw:separate,full}=slots(v,links);
  const whole=await raw(text);
  return {v,links,features:{R0:whole,R1:combine(v,role,links),R2raw:separate,R2:full,R3:[...whole,...full]}};
}
const archived=new URL('../liuyao-structure-v01/outputs/',import.meta.url);
const previous=JSON.parse(gunzipSync(readFileSync(new URL('heads-'+seed+'.json.gz',archived))));
const heads={D0:previous['1792-repeat/whole'],D1:previous['1792-varied/whole']};
const d2=[];
for(const i of treatments.D2) d2.push({multi:pool[i].multi,features:{D2:await raw(pool[i].text)}});
heads.D2=fit(d2,'D2',seed);
const fitted=[];
for (const r of train) {
  const {features}=await extract(r.text);
  fitted.push({features,multi:r.multi});
}
for (const arm of arms.slice(3)) {
  heads[arm]=fit(fitted,arm,seed);
  console.log('fit',seed,arm,heads[arm].weights[0].length);
}
fitted.length=0;
const lock=JSON.stringify({heads,aux});
meta.weights=digest(lock);
writeFileSync('out/heads-'+seed+'.json.gz',gzipSync(lock));
function diagnostic(row,v,links) {
  const edges=marked(row);
  const goldLinks=edges.map(edge=>({edge,s:1}));
  const target=gold(row);
  const hits=match(links.map(x=>x.edge),target,inside).hits;
  const manual=slots(v,goldLinks);
  const identity=slots(v,goldLinks,{ids:row.labels});
  const roles=slots(v,goldLinks,{ids:row.labels,roles:row.request});
  return {hits,identity:manual.identity[0],roles:manual.roles.slice(0,2),
    scores:[manual,identity,roles].map(x=>proba(heads.R2,x.full))};
}
for (const split of ['cal','fresh','probe','hist']) {
  const scores=[];
  for (const row of read(split)) {
    const {v,links,features}=await extract(row.text);
    const values=Object.fromEntries(arms.map(k=>[k,proba(heads[k],features[k]??features.R0)]));
    const diag=row.spans && row.labels && split!=='cal'?diagnostic(row,v,links):null;
    scores.push({text:row.text,values,diag});
  }
  assert.equal(digest(JSON.stringify({heads,aux})),meta.weights);
  const bytes=gzipSync(JSON.stringify(scores));
  meta[split]=digest(bytes);
  writeFileSync('out/'+split+'-'+seed+'.json.gz',bytes);
}
writeFileSync('out/train-'+seed+'.json',JSON.stringify(meta));
