import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {digest,manifest,frozen,proba,marked,fit,pairInput,roleInput,distinct,graph,symmetric} from './shared.mjs';
import {readSet} from './sets.mjs';

const seed=Number(process.env.SEED);
const {train,aux,cal,fresh,history,probe}=frozen('panels');
const vectors=frozen('vectors'),whole=frozen('whole');
const arms=['Full','Pairs','Unique','Cluster'];
const meta={source:process.env.GITHUB_SHA,run:manifest.run,seed,arms,files:manifest.files};
const names=['object','result','event','equivalence','request'];

const foldOf=r=>parseInt(digest('fold/'+(r.family??r.id??r.text)).slice(0,8),16)%2;

function examples(rows) {
  const sets=names.map(()=>[]);
  for(const r of rows) {
    if (!r.spans || !r.labels) continue;
    const {v}=vectors.get(r.text);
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

const samples=examples(aux);
samples[4]=examples(train)[4];
const build=held=>samples.map(rs=>fit(rs.filter(r=>r.fold!==held),'x',seed));
const folds=[build(0),build(1)];
const final=build(null);
const archive=(name,obj)=>{
  const bytes=gzipSync(JSON.stringify(obj));
  writeFileSync('out/'+name+'-'+seed+'.json.gz',bytes);
  meta[name]=digest(bytes);
};
const batches={train,cal,fresh,hist:history,probe};
function serializeGraph(g) {
  return {edges:g.edges,pairs:g.pairs.map(({a,b,ids,similar})=>({a:a.i,b:b.i,ids,similar}))};
}
function restore({edges,pairs}) {
  return {edges,pairs:pairs.map(p=>({...p,a:edges[p.a],b:edges[p.b]}))};
}
const graphs={};
for(const [name,batch] of Object.entries(batches)) {
  graphs[name]=batch.map(row=>{
    const {v,links}=vectors.get(row.text);
    const models=name==='train'?folds[foldOf(row)]:final;
    const unique=distinct(links);
    const g=graph(v,unique,models);
    // No equality assumption for a future selector that emits literal duplicates.
    const raw=graph(v,links,models);
    assert.deepEqual(symmetric(v,raw),symmetric(v,g));
    return serializeGraph(g);
  });
}
archive('graphs',graphs);
const locked=readFileSync('out/graphs-'+seed+'.json.gz');
assert.equal(digest(locked),meta.graphs);
const fixed=JSON.parse(gunzipSync(locked));
const features=train.map((row,i)=>({
  multi:row.multi,features:{Full:whole.get(row.text),Pairs:symmetric(vectors.get(row.text).v,restore(fixed.train[i]))}
}));
const heads={Full:fit(features,'Full',seed),Pairs:fit(features,'Pairs',seed)};
archive('weights',{folds,final,heads});
meta.perturbations=0;
function verify(v,links,features,score,expected) {
  const [a,b]=links;
  const reverse=links.slice().reverse();
  const variants=[reverse,[b,a,...links.slice(2)],[...links,a],[b,...links],[...links,a,b],
    [...reverse,...links,...reverse,...links]];
  for(const order of variants) {
    const g=graph(v,distinct(order),final);
    const x=symmetric(v,g);
    assert.deepEqual(x,features);
    assert.equal(proba(heads.Pairs,x),score);
    assert.deepEqual(readSet(g),expected);
    meta.perturbations++;
  }
}
function diagnostics(r,g,v) {
  const ids=marked(r);
  const manual=graph(v,ids.map(edge=>({edge,s:1})),final);
  // Bypass mention proximity for hand-delimited spans. Role and equivalence remain learned.
  const hand=readSet(manual,false);
  const validRoles=manual.edges.map(e=>e.role);
  const active=manual.edges.map(e=>({...e,role:1}));
  const given=readSet({...manual,edges:active},false);
  const membership=g.edges.map(({edge})=>ids.findIndex((_,i)=>
    edge.every((pos,j)=>{
      const [lo,hi]=r.spansTokens[2*i+j];
      return lo<=pos && pos<hi;
    })));
  return {membership,hand,given,validRoles,relations:manual.pairs.map(p=>p.ids)};
}
for(const name of ['cal','fresh','hist','probe']) {
  const records=batches[name].map((row,i)=>{
    const {v,links}=vectors.get(row.text);
    const g=restore(fixed[name][i]);
    const x=symmetric(v,g);
    const auto=readSet(g);
    const values={Full:proba(heads.Full,whole.get(row.text)),Pairs:proba(heads.Pairs,x),
      Unique:proba(heads.Pairs,x),Cluster:auto.score};
    const diag={auto,withoutNear:readSet(g,false)};
    if(name!=='cal') verify(v,links,x,values.Unique,auto);
    if(row.spansTokens && (name==='fresh'||name==='probe'||row.panel==='invariance200')) {
      diag.audit=diagnostics(row,g,v);
    }
    return {text:row.text,values,diag};
  });
  archive(name,records);
}
writeFileSync('out/train-'+seed+'.json',JSON.stringify(meta));
