import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {deserialize} from 'node:v8';
import {gzipSync,gunzipSync} from 'node:zlib';
import {digest,seeds} from '../liuyao-role-joint-v01/shared.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';

const load=f=>readFileSync(new URL('./outputs/'+f,import.meta.url));
const snap=JSON.parse(load('snapshot.json'));
const lock=JSON.parse(readFileSync(new URL('../liuyao-scope-learning-v01/outputs/lock.json',import.meta.url)));
const rows=JSON.parse(gunzipSync(load('panels.json.gz'))).test;
const raw=readFileSync('cache/out/whole.bin.gz');
assert.equal(digest(raw),snap.sha256);
const vectors=deserialize(gunzipSync(raw));
const encode=async t=>{const v=vectors.get(t);assert(v,t);return v};
const router=lockedRouting(encode);
const downstream={locate:router.locate,route:async(t,v)=>router.expanded(await encode(t),v)};
const baseline=countHead();
const scores=JSON.parse(gunzipSync(readFileSync('proof/scores.json.gz')));
const base=[],passes=[],stops=[];
for(const [i,row] of rows.entries()){
  assert.equal(row.id,scores.ids[i]);
  const v=await encode(row.text);
  const p=probabilities(baseline,v)[1];
  base.push(p);
  const actions=new Set([p>=.5,scores.probes.cue_multi[i]>=0,scores.probes.whole_multi[i]>=0]);
  for(const [k,values] of Object.entries(scores.heads))actions.add(values[i][2]>=lock.cuts[k].count);
  let selected=null,halt=false;
  for(const stop of actions){
    const g=await gate(stop,row.text,v,downstream);
    if(stop){halt=true;assert.equal(g.locateCalls+g.routeCalls,0);assert.equal(g.route,null)}
    else selected=Number(g.route!=null);
  }
  passes.push(selected);stops.push(halt);
}
console.log('Stopped actions without downstream calls',stops.filter(Boolean).length);
writeFileSync('proof/route.json.gz',gzipSync(JSON.stringify({base,passes,stops})));
