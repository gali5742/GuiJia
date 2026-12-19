import assert from 'node:assert/strict';
import {openSync,writeFileSync,closeSync,readFileSync,writeSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {serialize} from 'node:v8';
import {cpus} from 'node:os';
import {createHash} from 'node:crypto';
import {makeEncoder,split} from '../liuyao-full-question-contrast-v01/data.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const payload=gunzipSync(readFileSync('out/panels.json.gz'));
const panels=JSON.parse(payload);
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {endianness} from 'node:os';

assert.equal(endianness(),'LE');
const encoder=await makeEncoder();
const dir=process.env.GUIJIA_TRANSFORMERS_PACKAGE_DIR;
const e=JSON.parse(readFileSync('data/liuyao-semantic-embedding-execution-contract-v0.1.json')).encoder;
assert.equal(JSON.parse(readFileSync(path.join(dir,'package.json'))).version,e.transformersJsVersion);
const {pipeline,env}=await import(pathToFileURL(path.join(dir,'dist/transformers.node.mjs')).href);
env.allowLocalModels=false;env.useBrowserCache=false;env.cacheDir=process.env.GUIJIA_ENCODER_CACHE_DIR;
const extract=await pipeline('feature-extraction',e.modelId,{revision:e.revision,dtype:e.dtype,device:'cpu'});

const ids=text=>text?Array.from(extract.tokenizer(text,{add_special_tokens:false}).input_ids.data,Number):[];
const vectors=new Map();
const entries=new Map();
const index=[];
const stream=openSync('cache/tokens.bin','w');
const rawHash=createHash('sha256');
let cursor=0,maxMeanError=0;
for(const [name,rows] of Object.entries(panels)){
  for(const row of rows){
    const {text}=row;
    if(!entries.has(text)){
      const wrapped=Array.from(extract.tokenizer(text.trim()).input_ids.data,Number);
      const raw=await extract([text.trim()],{pooling:'none',normalize:false});
      assert.deepEqual(raw.dims,[1,wrapped.length,512]);
      assert(raw.data instanceof Float32Array);
      const bytes=Buffer.from(raw.data.buffer,raw.data.byteOffset,raw.data.byteLength);
      assert.equal(writeSync(stream,bytes),bytes.length);
      rawHash.update(bytes);
      const whole=await encoder(text);
      vectors.set(text,whole);
      const mean=new Float32Array(512);
      for(let j=0;j<512;j++){
        let sum=0;
        for(let pos=0;pos<wrapped.length;pos++) sum+=raw.data[512*pos+j];
        mean[j]=sum/wrapped.length;
      }
      const norm=Math.hypot(...mean);
      for(let j=0;j<512;j++) maxMeanError=Math.max(maxMeanError,Math.abs(mean[j]/norm-whole[j]));
      assert(maxMeanError<2e-6,text);
      entries.set(text,[cursor,wrapped.length]);
      cursor+=wrapped.length;
    }
    const [offset,length]=entries.get(text);
    const roles=[];
    if(row.roles){
      const plain=ids(text);
      assert.equal(plain.length+2,length);
      for(const [a,b,label,focus] of row.roles){
        const [start,end]=[a,b].map(i=>{
          const prefix=ids(text.slice(0,i));
          assert.deepEqual(prefix,plain.slice(0,prefix.length),text);
          return prefix.length+1;
        });
        assert(start<end && end<length);
        roles.push([start,end,label,focus]);
      }
    }
    index.push([name,row.id,offset,length,roles]);
    if(['test','control','written','hist','phrasing'].includes(name)){
      for(const part of split(text)) if(!vectors.has(part)) vectors.set(part,await encoder(part));
    }
  }
  console.log(name,entries.size,cursor,maxMeanError);
}
closeSync(stream);
const repeat=await makeEncoder();
for(const {text} of panels.test.filter((_,i)=>i%20===0)) assert.deepEqual(await repeat(text),vectors.get(text));
const bytes=gzipSync(serialize(vectors));
const alignment=gzipSync(JSON.stringify(index));
writeFileSync('out/whole.bin.gz',bytes);
writeFileSync('out/alignment.json.gz',alignment);
writeFileSync('out/snapshot.json',JSON.stringify({
  run:process.env.GITHUB_RUN_ID,source:process.env.GITHUB_SHA,node:process.version,cpu:cpus()[0].model,
  vectors:vectors.size,repeat:20,sha256:hash(bytes),bytes:bytes.length,panels:hash(payload),
  tokens:cursor,raw:rawHash.digest('hex'),alignment:hash(alignment),maxMeanError,encoder:e
}));
