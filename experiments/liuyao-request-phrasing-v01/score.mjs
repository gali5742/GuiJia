import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {manifest,wholeVectors as previous,file,digest,seeds,logit,sigmoid} from '../liuyao-full-objectives-v01/shared.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';

import {makeEncoder,split} from '../liuyao-full-question-contrast-v01/data.mjs';
import {cpus} from 'node:os';
import {serialize} from 'node:v8';


const write=(name,data)=>writeFileSync('out/'+name,JSON.stringify(data));
const heads={};
const first=JSON.parse(file('train-103.json'));
const trainingSource=first.source;
for(const seed of seeds) {
  const info=JSON.parse(file('train-'+seed+'.json'));
  assert.equal(info.snapshot,manifest.sha256);
  assert.equal(info.panels,manifest.panels);
  assert.equal(info.source,trainingSource);
  assert.equal(info.run,first.run);
  assert.deepEqual(info.configs,first.configs);
  const bytes=file('heads-'+seed+'.json.gz');
  assert.equal(info.heads,digest(bytes));
  const saved=JSON.parse(gunzipSync(bytes));
  for(const arm of first.arms) heads[arm+'/'+seed]=saved[arm];
}
const keys=Object.keys(heads);
const wholeVectors=new Map();
const base=countHead();
async function encode(text) {
  assert(wholeVectors.has(text),text);
  return wholeVectors.get(text);
}
const router=lockedRouting(encode);
const downstream={locate:router.locate,route:async(t,v)=>router.expanded(await encode(t),v)};

function predict(vector) {
  const s={base:probabilities(base,vector)[1]};
  for(const k of keys) s[k]=sigmoid(logit(heads[k],vector));
  assert(Object.values(s).every(Number.isFinite));
  return s;
}

const {cuts,trainingSource:source}=JSON.parse(file('calibration.json'));
assert.equal(source,trainingSource);
const payload=gunzipSync(readFileSync('out/grid.json.gz'));
const {rows}=JSON.parse(payload);
const encoder=await makeEncoder();
for(const row of rows) {
  for(const part of [row.text,...split(row.text)]) {
    if(!wholeVectors.has(part)) wholeVectors.set(part,await encoder(part));
  }
}
const bytes=gzipSync(serialize(wholeVectors));
writeFileSync('out/vectors.bin.gz',bytes);
const replay=[];
const records=[];
for(const {text,index,original} of rows) {
  const v=await encode(text);
  const s=predict(v);
  assert.deepEqual(s,predict(v));
  const modelKeys=['base',...keys];
  const actions=new Set(modelKeys.flatMap(k=>[s[k]>=.5,s[k]>=(cuts[k]?.t??.5)]));
  const gates={};
  for(const stop of actions) gates[stop]=await gate(stop,text,v,downstream);
  records.push({index,s,gates});
  if(original) {
    const last=previous.get(text);
    const prior=predict(last);
    replay.push({original,index,vectorGap:Math.max(...v.map((x,i)=>Math.abs(x-last[i]))),
      maxScoreGap:Math.max(...modelKeys.map(k=>Math.abs(s[k]-prior[k]))),
      changed:modelKeys.filter(k=>(prior[k]>=(cuts[k]?.t??.5))!==(s[k]>=(cuts[k]?.t??.5)))});
  }
}
assert.equal(replay.length,160);
const scores=gzipSync(JSON.stringify(records));
writeFileSync('out/scores.json.gz',scores);
write('snapshot.json',{source:process.env.GITHUB_SHA,trainingSource,run:process.env.GITHUB_RUN_ID,
  node:process.version,cpu:cpus()[0].model,encoder:manifest.encoder,prior:manifest.sha256,
  vectors:wholeVectors.size,questions:records.length,grid:digest(payload),weightsRun:first.run,
  calibration:digest(file('calibration.json')),sha256:digest(bytes),scores:digest(scores),replay});
