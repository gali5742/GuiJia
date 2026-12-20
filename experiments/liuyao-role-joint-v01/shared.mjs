import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {deserialize} from 'node:v8';
import {createHash} from 'node:crypto';

export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const file=name=>readFileSync(new URL('./outputs/'+name,import.meta.url));
export const manifest=JSON.parse(file('snapshot.json'));
const bytes=file('whole.bin.gz');
const payload=gunzipSync(file('panels.json.gz'));
assert.equal(digest(bytes),manifest.sha256);
assert.equal(digest(payload),manifest.panels);
export const wholeVectors=deserialize(gunzipSync(bytes));
export const panels=JSON.parse(payload);
export const seeds=[103,271,811];
export function logit({weights,bias},vector) {
  let z=bias;
  for(let j=0;j<weights.length;j++) z+=weights[j]*vector[j];
  return z;
}
export const sigmoid=x=>1/(1+Math.exp(-x));

export const previous={};
for(const seed of seeds) {
  const bytes=readFileSync(new URL('../liuyao-full-objectives-v01/outputs/heads-'+seed+'.json.gz',import.meta.url));
  previous['T0/'+seed]=JSON.parse(gunzipSync(bytes)).T0;
}
export function attach(panel,encoded,baseline) {
  const {ids,scores}=JSON.parse(gunzipSync(encoded));
  const rows=panels[panel];
  assert.deepEqual(ids,rows.map(r=>r.id));
  assert.equal(Object.keys(scores).length,12);
  for(const [i,r] of rows.entries()){
    const v=wholeVectors.get(r.text);
    r.s={base:baseline(v)};
    for(const [key,head] of Object.entries(previous)) r.s[key]=sigmoid(logit(head,v));
    for(const [key,values] of Object.entries(scores)) r.s[key]=values[i];
    assert(Object.values(r.s).every(Number.isFinite));
  }
  return rows;
}
