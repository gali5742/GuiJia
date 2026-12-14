import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {authored} from '../data.mjs';

const dir = new URL('../outputs/',import.meta.url);
const saved = JSON.parse(gunzipSync(readFileSync(new URL('predictions.json.gz',dir))));
const cal = JSON.parse(readFileSync(new URL('calibration.json',dir)));
assert.equal(saved.source,cal.source);
const cases = [];
for (const row of authored('evaluation').filter(r => r.links)) {
  const prediction = saved.fresh.find(r => r.id === row.id);
  assert.equal(row.text,prediction.text);
  // These marked rows consist exclusively of individual Han characters and punctuation.
  // Verify all span ends against the actual token indices cached by the encoder.
  assert.match(row.text,/^[\p{Script=Han}\p{P}]+$/u);
  assert.equal([...row.text].length,row.text.length);
  const spans = row.links.map(link => link.map(i => row.marks[i]));
  const ends = spans.map(pair => pair.map(m => m.end-1).join('/'));
  assert.deepEqual(ends,prediction.gold.edges);
  const inside = (m,x) => m.start <= x && x < m.end;
  function check(edges) {
    const candidates = edges.map(e => e.split('/').map(Number));
    const objects = spans.every(([o]) => candidates.some(([a]) => inside(o,a)));
    const results = spans.every(([,r]) => candidates.some(([,b]) => inside(r,b)));
    const hits = spans.map(([o,r]) => candidates.filter(([a,b]) => inside(o,a) && inside(r,b)));
    const both = hits[0].some(e => hits[1].some(f => e !== f));
    return {objects,results,available:objects && results,any:hits.some(h => h.length>0),both};
  }
  const raw = check(prediction.pred), after = check(prediction.kept);
  if (prediction.gold.both) assert(raw.both);
  cases.push({id:row.id,rel:row.rel,raw,after});
}
assert.equal(cases.length,90);
function coverage(rows) {
  const totals = {n:rows.length};
  for (const stage of ['raw','after']) {
    totals[stage] = {};
    for (const k of Object.keys(rows[0][stage])) totals[stage][k] = rows.filter(r => r[stage][k]).length;
  }
  return totals;
}
const spans = {all:coverage(cases)};
for (const [rel,rows] of Map.groupBy(cases,r => r.rel)) spans[rel] = coverage(rows);

function auc(rows,k) {
  const single = rows.filter(r => !r.multi), multi = rows.filter(r => r.multi);
  let wins = 0;
  for (const s of single) for (const m of multi) {
    if (m.s[k] > s.s[k]) wins++;
    else if (m.s[k] === s.s[k]) wins += .5;
  }
  return wins / (single.length*multi.length);
}
const sets = {fresh:saved.fresh,early:saved.hist.filter(r => !['binding900','composition120'].includes(r.panel)),
  binding900:saved.hist.filter(r => r.panel === 'binding900'),
  composition120:saved.hist.filter(r => r.panel === 'composition120')};
const ranking = {};
for (const [name,rows] of Object.entries(sets)) {
  ranking[name] = Object.fromEntries(Object.keys(rows[0].s).map(k => [k,auc(rows,k)]));
}

// Resample whole scenarios, preserving the common questions and all fixed seeds.
// Interval describes sampling of families only, with trained parameters and cuts fixed.
const families = [...Map.groupBy(saved.fresh,r => r.family).values()];
const seeds = [103,271,811];
function bootstrap(operation,multi) {
  const threshold = k => operation === 'default' ? .5 : cal.cuts[k].t;
  const deltas = families.map(rows => {
    let diff = 0;
    for (const row of rows.filter(r => r.multi === multi)) {
      for (const seed of seeds) {
        const pass = arm => Number(row.s[arm+'/'+seed] < threshold(arm+'/'+seed));
        diff += pass('merged') - pass('whole');
      }
    }
    return diff / (2*seeds.length);
  });
  let state = 613;
  const samples = [];
  for (let i=0; i<10000; i++) {
    let sum = 0;
    for (let j=0; j<families.length; j++) {
      state = (Math.imul(1664525,state)+1013904223) >>> 0;
      sum += deltas[Math.floor(state/4294967296*families.length)];
    }
    samples.push(sum/families.length);
  }
  samples.sort((a,b) => a-b);
  return {diff:deltas.reduce((a,b) => a+b,0)/families.length,low:samples[249],high:samples[9749]};
}
const intervals = {};
for (const op of ['default','matched']) intervals[op] = {miss:bootstrap(op,true),release:bootstrap(op,false)};
console.log({spans:spans.all, intervals});
writeFileSync(new URL('revealed.json',dir),JSON.stringify({source:saved.source,spans,ranking,intervals,cases},null,2)+'\n');
