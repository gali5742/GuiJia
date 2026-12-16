import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {digest,manifest,panels,wholeVectors,seeds,logit,sigmoid} from './shared.mjs';

function shuffleWith(seed) {
  return values=>{
    const order=values.slice();
    for(let i=order.length-1;i>0;i--) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const j=Math.floor(seed/4294967296*(i+1));
      [order[i],order[j]]=[order[j],order[i]];
    }
    return order;
  };
}

const sample=shuffleWith(7541);
const {old,train}=panels;
const singles=sample(old.filter(r=>!r.multi));
const multiples=sample(old.filter(r=>r.multi));
const legacy=singles.slice(0,600).map((r,i)=>[r,multiples[i]]);
const grouped=Map.groupBy(train,r=>r.family);
const chosen=new Set();
for(const families of Map.groupBy([...grouped.keys()],f=>grouped.get(f)[0].topic).values()) {
  for(const f of sample(families).slice(0,15)) chosen.add(f);
}
const contrasts=[...Map.groupBy(train,r=>r.family+'/'+r.variant).values()];
const mix=[...legacy.slice(0,300),...contrasts.filter(([r])=>chosen.has(r.family))];
const sets={Old:legacy,Mix:mix,New:contrasts};
const membership={};
for(const [name,pairs] of Object.entries(sets)) {
  assert.equal(pairs.length,600);
  assert.equal(new Set(pairs.flat().map(r=>r.text)).size,1200);
  assert(pairs.every(p=>p.length===2&&!p[0].multi&&p[1].multi));
  membership[name]=pairs.map(pair=>pair.map(r=>r.id));
}
writeFileSync('out/membership.json.gz',gzipSync(JSON.stringify(membership)));
for(const r of [...old,...train]) r.vector=wholeVectors.get(r.text);

// Prefer high-scoring singles against low-scoring multiples, repairing family collisions
// by swapping two assignments. Each family has at most two pairs per batch.
function hardPairs(batch) {
  const high=batch.map(pair=>pair[0]).sort((a,b)=>b.z-a.z);
  const low=batch.map(pair=>pair[1]).sort((a,b)=>a.z-b.z);
  for(const [i,s] of high.entries()) {
    if(s.family!==low[i].family) continue;
    const j=low.findIndex((m,j)=>s.family!==m.family&&high[j].family!==low[i].family);
    assert(j>=0);
    [low[i],low[j]]=[low[j],low[i]];
  }
  return high.map((s,i)=>{
    assert.notEqual(s.family,low[i].family);
    return [s,low[i]];
  });
}

const configs={
  Old:['Old',1,0,0],Mix:['Mix',1,0,0],T0:['New',1,0,0],
  T1:['New',0,1,0],T2:['New',.5,.5,0],T3:['New',.5,.25,.25]
};
function fit([name,bce,paired,hard],seed) {
  const shuffle=shuffleWith(seed);
  const pairs=sets[name];
  const dim=pairs[0][0].vector.length;
  const head={weights:new Float64Array(dim),bias:0};
  const grad=new Float64Array(dim);
  let steps=0;
  function rank(batch,weight) {
    for(const [s,m] of batch) {
      const g=weight*sigmoid(s.z-m.z);
      s.gradient+=g;
      m.gradient-=g;
    }
  }
  for(let epoch=0;epoch<100;epoch++) {
    const order=shuffle(pairs);
    const rate=.7/(1+epoch/30);
    for(let start=0;start<order.length;start+=20) {
      const batch=order.slice(start,start+20);
      const rows=batch.flat();
      grad.fill(0);
      let intercept=0;
      for(const r of rows) {
        r.z=logit(head,r.vector);
        r.gradient=bce*(sigmoid(r.z)-Number(r.multi))/2;
        intercept+=r.gradient;
      }
      if(paired) rank(batch,paired);
      if(hard) rank(hardPairs(batch),hard);
      for(const r of rows) {
        for(let j=0;j<dim;j++) grad[j]+=r.gradient*r.vector[j];
      }
      for(let j=0;j<dim;j++) head.weights[j]-=rate*(grad[j]/batch.length+.0001*head.weights[j]);
      head.bias-=rate*intercept/batch.length;
      steps++;
    }
  }
  assert.equal(steps,3000);
  assert(head.weights.every(Number.isFinite)&&Number.isFinite(head.bias));
  return {weights:[...head.weights],bias:head.bias};
}
for(const seed of seeds) {
  const heads={};
  for(const [arm,config] of Object.entries(configs)) heads[arm]=fit(config,seed);
  assert.equal(heads.T1.bias,0);
  const bytes=gzipSync(JSON.stringify(heads));
  writeFileSync('out/heads-'+seed+'.json.gz',bytes);
  writeFileSync('out/train-'+seed+'.json',JSON.stringify({
    seed,configs,arms:Object.keys(heads),source:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,
    snapshot:manifest.sha256,panels:manifest.panels,heads:digest(bytes),steps:3000,examplesPerEpoch:1200
  }));
}
