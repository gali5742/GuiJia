import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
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

import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {tune,folds} from '../liuyao-binding-reliability-v01/reliability.mjs';

const sets={};
for(const name of ['original','skew','cross']) {
  const groups=[...Map.groupBy(panels[name],r=>r.family).values()];
  assert.equal(groups.length,300);
  let eligible=0;
  for(const rows of groups){
    assert.deepEqual(rows.map(r=>r.multi),[false,true,false,true]);
    if(rows[0].kit!=null){
      assert.deepEqual(rows[0].slots,rows[2].slots);
      assert.deepEqual(rows[1].slots,rows[3].slots);
      eligible++;
    }
    for(const r of rows) r.vector=wholeVectors.get(r.text);
  }
  assert.equal(eligible,name==='original'?0:75);
  sets[name]=groups;
}

const configs={Original:['original',0],Skew:['skew',0],Cross:['cross',0],
               SkewCons:['skew',.125],CrossCons:['cross',.125]};
function fit([name,coefficient],seed) {
  const shuffle=shuffleWith(seed);
  const dim=manifest.encoder.vectorSize;
  const head={weights:new Float64Array(dim),bias:0};
  const grad=new Float64Array(dim);
  let steps=0;
  for(let epoch=0;epoch<100;epoch++) {
    const order=shuffle(sets[name]);
    const rate=.7/(1+epoch/30);
    for(let start=0;start<order.length;start+=10) {
      const batch=order.slice(start,start+10);
      grad.fill(0);
      let intercept=0;
      for(const rows of batch) {
        for(const r of rows) {
          r.z=logit(head,r.vector);
          r.gradient=sigmoid(r.z)-Number(r.multi);
          intercept+=r.gradient;
        }
        if(coefficient && rows[0].kit!=null) {
          for(const i of [0,1]){
            // Each difference occurs once per member in the per-example loss.
            const d=4*coefficient*(rows[i].z-rows[i+2].z);
            rows[i].gradient+=d;
            rows[i+2].gradient-=d;
          }
        }
        for(const r of rows) {
          for(let j=0;j<dim;j++) grad[j]+=r.gradient*r.vector[j];
        }
      }
      for(let j=0;j<dim;j++) head.weights[j]-=rate*(grad[j]/40+.0001*head.weights[j]);
      head.bias-=rate*intercept/40;
      steps++;
    }
  }
  assert.equal(steps,3000);
  assert(head.weights.every(Number.isFinite)&&Number.isFinite(head.bias));
  return {weights:[...head.weights],bias:head.bias};
}
const heads={};
for(const seed of seeds){
  const saved=readFileSync(new URL('../liuyao-full-objectives-v01/outputs/heads-'+seed+'.json.gz',import.meta.url));
  heads['T0/'+seed]=JSON.parse(gunzipSync(saved)).T0;
  for(const [arm,config] of Object.entries(configs)) heads[arm+'/'+seed]=fit(config,seed);
}
const weights=gzipSync(JSON.stringify(heads));
writeFileSync('out/heads.json.gz',weights);
const base=countHead();
const cuts={},cv={},budgets={};
for(const r of panels.cal) {
  const v=wholeVectors.get(r.text);
  r.s={base:probabilities(base,v)[1]};
  for(const [key,h] of Object.entries(heads)) r.s[key]=sigmoid(logit(h,v));
}
for(const key of Object.keys(heads)){
  const proxy=panels.cal.map(r=>({family:r.family,multi:r.multi,n:2,reasons:{},
    s:{base:r.s.base,role:r.s[key],binding:r.s[key],reason:r.s.base,rawHead:r.s.base}}));
  budgets[key]=tune(proxy).role;
  cuts[key]=budgets[key].matched;
  cv[key]=folds(proxy).map(f=>({held:f.held,cut:f.cuts.role.matched,val:f.validation.role}));
}
writeFileSync('out/calibration.json',JSON.stringify({source:process.env.GITHUB_SHA,
  run:process.env.GITHUB_RUN_ID,snapshot:manifest.sha256,panels:manifest.panels,weights:digest(weights),
  configs,seeds,steps:3000,cuts,cv,budgets}));
writeFileSync('out/cal-scores.json.gz',gzipSync(JSON.stringify(panels.cal)));
