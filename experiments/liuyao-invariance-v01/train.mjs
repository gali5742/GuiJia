import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {balancedFit} from '../liuyao-full-question-contrast-v01/model.mjs';
import {probs,tokenEncoder} from '../liuyao-outcome-supervision-v01/tokens.mjs';
import {represent} from '../liuyao-binding-reliability-v01/binding.mjs';

const read=k=>JSON.parse(readFileSync(k+'.json'));
const train=read('train'), improved=read('auxiliary');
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
const arms=['R0','R1','R2','Fold','Set','Pairs','Variable'];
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

const archive=new URL('../liuyao-readout-v01/outputs/heads-'+seed+'.json.gz',import.meta.url);
const previous=JSON.parse(gunzipSync(readFileSync(archive)));
const heads=Object.fromEntries(arms.slice(0,3).map(k=>[k,previous.heads[k]]));
const names=['object','result','event','equivalence','request'];
const proba=(head,x)=>probs(head,x)[1];
const foldOf=r=>parseInt(digest('fold/'+(r.family??r.id??r.text)).slice(0,8),16)%2;
const widthOf=r=>2+parseInt(digest('width/'+(r.family??r.id??r.text)).slice(0,8),16)%3;
async function examples(rows) {
  const sets=names.map(()=>[]);
  for(const r of rows) {
    if (!r.spans || !r.labels) continue;
    const v=await enc.tokens(r.text);
    const edges=marked(r);
    const vector=pairInput(v,...edges);
    const fold=foldOf(r);
    r.labels.forEach((y,j)=>{
      if(y!=null) sets[j].push({multi:!!y,features:{x:vector},fold});
    });
    edges.forEach((e,i)=>sets[4].push({multi:!!(r.request??[1,1])[i],features:{x:roleInput(v,e)},fold}));
  }
  return sets;
}
const original=await examples(train);
const revised=await examples(improved);
function sizes(sets) {
  return sets.map((rs,i)=>[names[i],rs.length,rs.filter(r=>r.multi).length]);
}
meta.supervision=sizes(original);
assert.deepEqual(meta.supervision,sizes(revised));
// Hold request role supervision constant. Only identity targets see substitutions.
function auxiliary(sets,held,role) {
  return sets.map((rows,i)=>{
    if(i===4 && role) return role;
    return fit(rows.filter(r=>r.fold!==held),'x',seed);
  });
}
const folds=[0,1].map(held=>{
  const prior=auxiliary(original,held);
  return {prior,newPairs:auxiliary(revised,held,prior[4])};
});
const aux=previous.aux;
const newPairs=auxiliary(revised,null,aux[4]);
const empty=new Float64Array(512);
function slots(v,links,aux) {
  const raw=[],extra=[],identity=[],roles=[];
  for (let i=0;i<4;i++) {
    const link=links[i];
    const [a,b]=link?.edge??[];
    raw.push(...(v[a]??empty),...(v[b]??empty),link?.s??0);
    const role=link?proba(aux[4],roleInput(v,link.edge)):0;
    roles.push(role);
    extra.push(role);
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
      extra.push(...predicted);
    }
  }
  return {raw,full:[...raw,...extra],identity,roles};
}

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
const fitted=[];
meta.widths={};
for(const r of train) {
  const {v,links}=await extract(r.text);
  const {prior,newPairs:adjusted}=folds[foldOf(r)];
  const g=graph(v,links,adjusted);
  const width=Math.min(links.length,widthOf(r));
  const key=width+'/'+Number(r.multi);
  meta.widths[key]=(meta.widths[key]??0)+1;
  fitted.push({multi:r.multi,features:{
    Fold:slots(v,links,prior).full,Set:symmetric(v,graph(v,links,prior)),
    Pairs:symmetric(v,g),Variable:symmetric(v,g,g.edges.slice(0,width))
  }});
}
for(const arm of arms.slice(3)) {
  heads[arm]=fit(fitted,arm,seed);
  console.log('fit',seed,arm,heads[arm].weights[0].length);
}
fitted.length=0;
const lock=JSON.stringify({heads,aux,newPairs});
meta.weights=digest(lock);
writeFileSync('out/heads-'+seed+'.json.gz',gzipSync(lock));

function predict(v,links) {
  const a=slots(v,links,aux).full;
  const b=symmetric(v,graph(v,links,aux));
  const c=symmetric(v,graph(v,links,newPairs));
  return {R2:proba(heads.R2,a),Fold:proba(heads.Fold,a),Set:proba(heads.Set,b),
    Pairs:proba(heads.Pairs,c),Variable:proba(heads.Variable,c)};
}
function inspect(row,v,links) {
  const edges=marked(row);
  const pinned=[...edges.map((edge,i)=>({edge,s:links[i].s})),...links.slice(2)];
  const prior=graph(v,pinned,aux),revised=graph(v,pinned,newPairs);
  const pair=g=>g.pairs.find(({a,b})=>a.i+b.i===1).ids;
  const hits=match(links.map(x=>x.edge),gold(row),inside).hits;
  const scores={};
  for(const arm of ['Set','Pairs','Variable']) {
    const g=arm==='Set'?prior:revised;
    scores[arm]=[null,row.labels].map(ids=>proba(heads[arm],symmetric(v,g,g.edges,ids)));
  }
  return {hits,before:pair(prior),after:pair(revised),scores};
}
for (const split of ['cal','fresh','probe','hist']) {
  const scores=[];
  for (const row of read(split)) {
    const {v,links}=await extract(row.text);
    const values={R0:proba(heads.R0,await raw(row.text)),
      R1:proba(heads.R1,combine(v,represent(model,v).role,links)),...predict(v,links)};
    const diag={n:links.length};
    if(split!=='cal') {
      const reversed=links.slice().reverse();
      const orders={reverse:reversed,swap:[links[1],links[0],...links.slice(2)],
        top2:links.slice(0,2),top3:links.slice(0,3)};
      for(const [name,order] of Object.entries(orders)) {
        diag[name]=predict(v,order);
        if(name==='reverse'||name==='swap') for(const arm of ['Set','Pairs','Variable']) {
          assert.equal(diag[name][arm],values[arm]);
        }
      }
      if(row.spans && row.labels) diag.manual=inspect(row,v,links);
    }
    scores.push({text:row.text,values,diag});
  }
  assert.equal(digest(JSON.stringify({heads,aux,newPairs})),meta.weights);
  const bytes=gzipSync(JSON.stringify(scores));
  meta[split]=digest(bytes);
  writeFileSync('out/'+split+'-'+seed+'.json.gz',bytes);
}
writeFileSync('out/train-'+seed+'.json',JSON.stringify(meta));
