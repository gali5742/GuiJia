import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {serialize} from 'node:v8';
import {cpus} from 'node:os';
import {createHash} from 'node:crypto';
import {makeEncoder,split} from '../liuyao-full-question-contrast-v01/data.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const payload=gunzipSync(readFileSync('out/panels.json.gz'));
const panels=JSON.parse(payload);
const encoder=await makeEncoder();
const vectors=new Map();
for(const [name,rows] of Object.entries(panels)){
  for(const {text} of rows){
    const parts=['test','control','written','hist','phrasing'].includes(name)?[text,...split(text)]:[text];
    for(const part of parts) if(!vectors.has(part)) vectors.set(part,await encoder(part));
  }
  console.log(name,vectors.size);
}
const repeat=await makeEncoder();
for(const {text} of panels.test.filter((_,i)=>i%20===0)) assert.deepEqual(await repeat(text),vectors.get(text));
const bytes=gzipSync(serialize(vectors));
writeFileSync('out/whole.bin.gz',bytes);
writeFileSync('out/snapshot.json',JSON.stringify({
  run:process.env.GITHUB_RUN_ID,source:process.env.GITHUB_SHA,node:process.version,cpu:cpus()[0].model,
  vectors:vectors.size,repeat:24,sha256:hash(bytes),bytes:bytes.length,panels:hash(payload),
  encoder:JSON.parse(readFileSync('data/liuyao-semantic-embedding-execution-contract-v0.1.json')).encoder
}));
