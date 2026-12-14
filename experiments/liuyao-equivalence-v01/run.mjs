import assert from 'node:assert/strict';
import os from 'node:os';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {balancedFit} from '../liuyao-full-question-contrast-v01/model.mjs';
import {makeEncoder} from '../liuyao-full-question-contrast-v01/data.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {tokenEncoder,probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';
import {tune,folds} from '../liuyao-binding-reliability-v01/reliability.mjs';
import {seeds} from '../liuyao-composition-v01/data.mjs';
import {audit,training,authored,regression} from './data.mjs';
import {automatic,diagnostic,prototypes} from './merge.mjs';
import {report} from './metrics.mjs';

const dir = 'equivalence-results/';
const phase = process.argv[2], source = process.env.GITHUB_SHA;
if (phase === 'audit') {
  audit();
  process.exit(0);
}
mkdirSync(dir,{recursive:true});
function save(name, data) {
  const json = JSON.stringify(data);
  writeFileSync(dir+name,name.endsWith('.gz') ? gzipSync(json) : json);
}
function locked(name,sha) {
  const data = readFileSync(dir+name);
  assert.equal(createHash('sha256').update(data).digest('hex'),sha);
  const value = JSON.parse(name.endsWith('.gz') ? gunzipSync(data) : data);
  assert.equal(value.source,source);
  return value;
}

const frozen = new URL('../liuyao-binding-reliability-v01/outputs/weights.json.gz',import.meta.url);
const {selector} = JSON.parse(gunzipSync(readFileSync(frozen)));
const enc = await tokenEncoder(), raw = await makeEncoder(), original = countHead();
const cache = new Map();
async function encode(text) {
  if (!cache.has(text)) cache.set(text,await raw(text));
  return cache.get(text);
}
async function extract(text,model) {
  const tokens = await enc.tokens(text);
  const x = automatic(selector,model,tokens);
  x.features.whole = await encode(text);
  return {...x,tokens};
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

if (phase === 'train') {
  const rows = training();
  assert.equal(rows.length,280);
  assert.equal(rows.filter(r => r.multi).length,140);
  const metric = await prototypes(rows,enc);
  console.log('Identity supervision',metric.n);
  for (const row of rows) row.features = (await extract(row.text,metric)).features;
  const heads = {};
  for (const seed of seeds) {
    for (const key of Object.keys(rows[0].features)) heads[key+'/'+seed] = fit(rows,key,seed);
  }
  save('weights.json.gz',{source,metric,heads});
  save('training-members.json.gz',rows.map(({text,source,multi,links}) => ({text,source,multi,pair:links?.length === 2})));
  process.exit(0);
}

const {metric,heads} = locked('weights.json.gz',process.env.WEIGHT_LOCK);
const keys = Object.keys(heads);
const routing = lockedRouting(encode);
const down = {locate:routing.locate, route:async(t,v) => routing.expanded(await encode(t),v)};
async function score(input,cuts) {
  const rows = [];
  for (const r of input) {
    const {features,pred,kept,tokens} = await extract(r.text,metric);
    const s = {base:probabilities(original,features.whole)[1]};
    for (const key of keys) s[key] = probs(heads[key],features[key.split('/')[0]])[1];
    assert(Object.values(s).every(Number.isFinite));
    const {id,family,topic,text,rel,multi,panel,shape,kind} = r;
    const row = {id,family,topic,text,rel,multi,panel,shape,kind,s,pred,kept};
    if (cuts) {
      // Identical actions on identical text share the same instrumented replay.
      const thresholds = Object.keys(s).flatMap(k => [s[k] >= .5, s[k] >= (cuts[k]?.t ?? .5)]);
      if (thresholds.includes(true)) row.stopped = await gate(true,text,features.whole,down);
      if (thresholds.includes(false)) row.released = await gate(false,text,features.whole,down);
      row.gold = diagnostic(r,enc,tokens,metric,pred,kept);
    }
    rows.push(row);
  }
  return rows;
}

if (phase === 'calibrate') {
  const rows = await score(authored('calibration'));
  const cuts = {}, cv = {};
  for (const key of keys) {
    // Supply the frozen calibration implementation with one arm at a time.
    const proxy = rows.map(r => ({
      family:r.family,multi:r.multi,n:2,reasons:{},
      s:{base:r.s.base,role:r.s[key],binding:r.s[key],reason:r.s.base,rawHead:r.s.base}
    }));
    cuts[key] = tune(proxy).role.matched;
    cv[key] = folds(proxy).map(f => ({held:f.held,cut:f.cuts.role.matched,val:f.validation.role}));
  }
  save('calibration.json',{source,cuts,cv,rows});
  process.exit(0);
}
assert.equal(phase,'evaluate');
const cal = locked('calibration.json',process.env.CAL_LOCK);
const fresh = await score(authored('evaluation'),cal.cuts);
const hist = await score(regression(),cal.cuts);
save('predictions.json.gz',{source,fresh,hist});
save('metrics.json',{source,host:os.cpus()[0].model,supervision:metric.n,...report(fresh,hist,cal)});
