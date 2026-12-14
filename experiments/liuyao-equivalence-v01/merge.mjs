import assert from 'node:assert/strict';
import {anchors, represent} from '../liuyao-binding-reliability-v01/binding.mjs';

const endpoints = edge => edge.split('/').map(Number);
function differences(tokens, left, right) {
  const a = endpoints(left);
  const b = endpoints(right);
  const d = new Float64Array(1024);
  for (let i=0; i<2; i++) {
    const x = tokens[a[i]], y = tokens[b[i]];
    for (let j=0; j<512; j++) d[i*512+j] = Math.abs(x[j]-y[j]);
  }
  return d;
}

// Use the same labelled training rows as the count heads. Old count-only rows
// supply no identity targets. No string, position or count rule at inference.
export async function prototypes(rows, enc) {
  const sums = {same:Array(1024).fill(0), different:Array(1024).fill(0)};
  const n = {same:0,different:0};
  for (const row of rows) {
    if (row.links?.length !== 2 || !row.marks) continue;
    const edges = anchors(row,enc).edges;
    assert.equal(edges.length,2);
    const ids = row.links.map(([o,g]) => row.marks[o].key + ':' + row.marks[g].key);
    const key = ids[0] === ids[1] ? 'same' : 'different';
    assert.equal(row.multi, key === 'different');
    const d = differences(await enc.tokens(row.text), ...edges);
    n[key]++;
    for (let j=0; j<d.length; j++) sums[key][j] += d[j];
  }
  assert(n.same && n.different);
  return {n, same:sums.same.map(s => s/n.same), different:sums.different.map(s => s/n.different)};
}

function margin(model,tokens,left,right) {
  const d = differences(tokens,left,right);
  let score = 0;
  for (let j=0; j<d.length; j++) {
    score += (d[j]-model.different[j])**2 - (d[j]-model.same[j])**2;
  }
  return score;
}

export function automatic(selector,model,tokens) {
  const {binding,pred,role} = represent(selector,tokens);
  const raw = binding.slice(-4);
  const kept = [], slots = [0,0,0,0];
  const sum = new Float64Array(512);
  for (const [i,edge] of pred.entries()) {
    if (kept.some(other => margin(model,tokens,edge,other) > 0)) continue;
    kept.push(edge);
    slots[i] = raw[i];
    const [a,b] = endpoints(edge);
    for (let j=0; j<512; j++) sum[j] += raw[i]*(tokens[a][j]-tokens[b][j]);
  }
  const norm = Math.hypot(...sum) || 1;
  const semantic = [...role,...sum.map(x => x/norm)];
  const features = {
    binding,
    vectorOnly:[...semantic,...raw],
    maskOnly:[...binding.slice(0,-4),...slots],
    merged:[...semantic,...slots]
  };
  if (kept.length === pred.length) assert.deepEqual(features.merged,binding);
  return {features,pred,kept};
}

// Called only after automatic inference. Gold edges never alter the count inputs.
export function diagnostic(row,enc,tokens,model,pred,kept) {
  if (row.links?.length !== 2 || !row.marks) return null;
  const edges = anchors(row,enc).edges;
  assert.equal(edges.length,2);
  const score = margin(model,tokens,...edges);
  const [a,b] = edges.map(endpoints);
  return {edges, shared:a[0] === b[0] || a[1] === b[1], score,
    both:edges.every(e => pred.includes(e)), survivors:edges.filter(e => kept.includes(e)).length};
}
