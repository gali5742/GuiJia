import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {makeEncoder} from '../liuyao-full-question-contrast-v01/data.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
const saved=JSON.parse(gunzipSync(readFileSync('experiments/liuyao-architecture-comparison-v01/outputs/predictions.json.gz')));
const all=[...saved.fresh,...saved.old],target=all.find(r=>r.id.endsWith('/E3-3'));
const close=all.filter(r=>r!==target).sort((a,b)=>Math.abs(a.s.base-.5)-Math.abs(b.s.base-.5));
const selected=[target,...[false,true].flatMap(y=>close.filter(r=>r.multi===y).slice(0,4))];
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const contract = JSON.parse(readFileSync('data/liuyao-semantic-embedding-execution-contract-v0.1.json')).encoder;
const root = process.env.GUIJIA_TRANSFORMERS_PACKAGE_DIR;
const {pipeline} = await import(pathToFileURL(path.join(root,'dist/transformers.node.mjs')).href);
const encode = await makeEncoder(), head = countHead();
const digest = array => createHash('sha256').update(Buffer.from(array.buffer,array.byteOffset,array.byteLength)).digest('hex');
const score = vector => probabilities(head,vector)[1];
const rows = [];
for (const r of selected) {
  const v = await encode(r.text);
  rows.push({id:r.id,text:r.text,multi:r.multi,archive:r.s.base,reference:score(v),hash:digest(v),levels:{}});
}
// Probe the same Q8 file with explicit native ORT graph levels. Optimized graph
// output is a local diagnostic only. Record its hash, never publish the graph.
for (const level of ['disabled','basic','extended','all']) {
  const graph = path.join(process.env.RUNNER_TEMP,level+'.onnx');
  const extractor = await pipeline('feature-extraction',contract.modelId,{
    dtype:contract.dtype,revision:contract.revision,device:'cpu',
    session_options:{graphOptimizationLevel:level,intraOpNumThreads:1,optimizedModelFilePath:graph}
  });
  const graphHash = digest(readFileSync(graph));
  for (const r of rows) {
    const text = r.text.trim();
    const ids = extractor.tokenizer(text).input_ids.data;
    const hidden = await extractor([text],{pooling:'none',normalize:false});
    const pooled = await extractor([text],{pooling:contract.pooling,normalize:contract.normalize});
    const p = score(pooled.data);
    assert(Number.isFinite(p));
    r.levels[level] = {graphHash,ids:digest(ids),hidden:digest(hidden.data),hash:digest(pooled.data),p,stop:p>=.5};
  }
  await extractor.dispose();
}
mkdirSync('evidence',{recursive:true});
const runtime = JSON.parse(readFileSync(path.join(root,'../../onnxruntime-node/package.json'))).version;
const result = {source:process.env.GITHUB_SHA,cpu:os.cpus()[0].model,arch:os.arch(),runtime,node:process.version,rows};
writeFileSync('evidence/'+process.env.LANE+'.json',JSON.stringify(result));
console.log(result.cpu,rows[0]);
