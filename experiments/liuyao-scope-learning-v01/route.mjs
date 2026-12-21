import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {deserialize} from 'node:v8';
import {gzipSync,gunzipSync} from 'node:zlib';
import {wholeVectors,digest,file,previous,sigmoid,logit,seeds} from '../liuyao-role-joint-v01/shared.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';

const load=f=>readFileSync(new URL('./outputs/'+f,import.meta.url));
const snap=JSON.parse(load('snapshot.json'));
const lock=JSON.parse(load('lock.json'));
const panels=JSON.parse(gunzipSync(load('panels.json.gz')));
const cal=JSON.parse(file('calibration.json'));
const raw=readFileSync('cache/out/whole.bin.gz');
assert.equal(digest(raw),snap.sha256);
const vectors=deserialize(gunzipSync(raw));
const encode=async t=>{const v=vectors.get(t)??wholeVectors.get(t);assert(v,t);return v};
const router=lockedRouting(encode);
const downstream={locate:router.locate,route:async(t,v)=>router.expanded(await encode(t),v)};
const baseline=countHead();
const scores=JSON.parse(gunzipSync(readFileSync('proof/scores.json.gz')));
const history=JSON.parse(gunzipSync(file('decisions.json.gz')));
const report={};
const cut={base:.5};
for(const seed of seeds){
  cut['T0/'+seed]=cal.cuts['T0/'+seed].t;
  cut['original/'+seed]=cal.cuts['TokenRole/'+seed].t;
}
for(const [k,v] of Object.entries(lock.cuts))cut[k]=v.count;
let checks=0,flips=0,maxGap=0;
for(const name of ['test','hist','control','written','legacy','regression']){
  const values=scores[name],ref={base:[]},routes=[];
  let stops=0,afterStop=0,passes=0;
  for(const seed of seeds){
    ref['T0/'+seed]=[];
    ref['original/'+seed]=values['old/'+seed][0];
  }
  for(const [i,row] of panels[name].entries()){
    const v=await encode(row.text);
    ref.base.push(probabilities(baseline,v)[1]);
    for(const seed of seeds)ref['T0/'+seed].push(sigmoid(logit(previous['T0/'+seed],v)));
    if(['hist','control','written','legacy'].includes(name)){
      const prev=history[name==='legacy'?'fresh':name][i];
      assert.equal(row.text,prev.text);
      for(const [k,arr] of Object.entries(ref)){
        const q=prev.s[k.replace('original','TokenRole')];
        assert(Number.isFinite(q));
        maxGap=Math.max(maxGap,Math.abs(arr[i]-q));
        checks++;
        flips+=Number((arr[i]>=cut[k])!==(q>=cut[k]));
      }
    }
    // The old scope panel has no clause vectors in this snapshot. Score it without routing.
    if(name==='regression')continue;
    const actions=new Set(Object.keys(cut).map(k=>(ref[k]??values[k][0])[i]>=cut[k]));
    let selected=null;
    for(const action of actions){
      const g=await gate(action,row.text,v,downstream);
      if(action){stops++;afterStop+=g.locateCalls+g.routeCalls;assert.equal(g.route,null)}
      else {passes++;selected=Number(g.route!=null)}
    }
    routes.push(selected);
  }
  assert.equal(afterStop,0);
  report[name]={ref,routes,stops,passes,afterStop};
  console.log(name,stops,passes,afterStop);
}
assert(checks===6830*7&&report.test.stops>0);
console.log({checks,flips,maxGap});
writeFileSync('proof/routing.json.gz',gzipSync(JSON.stringify({cut,report,checks,flips,maxGap})));
