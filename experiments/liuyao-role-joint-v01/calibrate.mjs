import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {manifest,digest,seeds,attach} from './shared.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {tune,folds} from '../liuyao-binding-reliability-v01/reliability.mjs';


const base=countHead();
const weights=readFileSync('out/heads.pt');
const rows=attach('cal',readFileSync('out/cal-scores.json.gz'),v=>probabilities(base,v)[1]);
const roles=JSON.parse(gunzipSync(readFileSync('out/cal-roles.json.gz')));
assert.deepEqual(roles.ids,rows.map(r=>r.id));
function calibrate(input,full=false){
  const cuts={},cv={},budgets={};
  for(const key of Object.keys(input[0].s).filter(k=>k!=='base')){
    const proxy=input.map(r=>({family:r.family,multi:r.multi,n:2,reasons:{},
      s:{base:r.s.base,role:r.s[key],binding:r.s[key],reason:r.s.base,rawHead:r.s.base}}));
    budgets[key]=tune(proxy).role;
    cuts[key]=budgets[key].matched;
    if(full) cv[key]=folds(proxy).map(f=>({held:f.held,cut:f.cuts.role.matched,val:f.validation.role}));
  }
  return {cuts,cv,budgets};
}
const dual=[];
for(const [i,r] of rows.entries()){
  if(i%3===2 || r.roles?.length!==2) continue;
  const indices=roles.index.flatMap((j,p)=>j===i?[p]:[]);
  assert.equal(indices.length,2);
  const s={...r.s};
  for(const [k,v] of Object.entries(roles.scores)){
    s['direct-'+k]=Math.min(...indices.map(j=>v[j]));
  }
  dual.push({...r,s});
}
assert.equal(dual.length,100);
for(let i=0;i<dual.length;i+=2){
  assert(dual[i].family===dual[i+1].family && !dual[i].multi && dual[i+1].multi);
}
writeFileSync('out/calibration.json',JSON.stringify({source:process.env.GITHUB_SHA,
  run:process.env.GITHUB_RUN_ID,snapshot:manifest.sha256,panels:manifest.panels,weights:digest(weights),
  seeds,steps:900,...calibrate(rows,true),dual:calibrate(dual),dualIds:dual.map(r=>r.id)}));
