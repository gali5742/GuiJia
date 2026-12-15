import assert from 'node:assert/strict';
import os from 'node:os';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {makeEncoder} from '../liuyao-full-question-contrast-v01/data.mjs';
import {probs} from '../liuyao-outcome-supervision-v01/tokens.mjs';

const read=(dir,name)=>JSON.parse(gunzipSync(readFileSync(new URL('../liuyao-'+dir+'-v01/outputs/'+name+'.json.gz',import.meta.url))));
const old=read('structure','decisions');
const prior=read('readout','decisions');
const inputs=old.hist.concat(old.fresh);
const hash=v=>createHash('sha256').update(Buffer.from(v.buffer,v.byteOffset,v.byteLength)).digest('hex');
const models={};
for(const seed of [103,271,811]) {
  const {heads}=read('readout','heads-'+seed);
  const earlier=read('structure','heads-'+seed);
  for(const [k,p] of [['D0','repeat'],['D1','varied']]){
    const original='1792-'+p+'/whole';
    assert.deepEqual(earlier[original],heads[k]);
    models[k+'/'+seed]={head:heads[k],source:original+'/'+seed};
  }
}
const keys=Object.keys(models);
const rows=inputs.map((r,i)=>{
  assert.equal(r.text,prior.hist[i].text);
  const before=keys.map(k=>r.s[models[k].source]);
  const after=keys.map(k=>prior.hist[i].s[k]);
  return {i,text:r.text,before,after,shift:before.some((p,j)=>Math.abs(p-after[j])>=1e-6)};
});
const focus=rows.filter(r=>r.shift),control=rows.filter(r=>!r.shift).filter((_,i)=>i%16===0);
const test=focus.concat(control);
const actual=await makeEncoder();
const dir=process.env.GUIJIA_TRANSFORMERS_PACKAGE_DIR;
const {pipeline}=await import(pathToFileURL(dir+'/dist/transformers.node.mjs').href);
const e=JSON.parse(readFileSync('data/liuyao-semantic-embedding-execution-contract-v0.1.json')).encoder;
const report={source:process.env.GITHUB_SHA,cpu:os.cpus()[0].model,threads:os.cpus().length,node:process.version,
  lane:process.env.LANE,focus:focus.length,control:control.length,keys,runs:{}};
async function run(name,encode) {
  for(const row of test) {
    const v=await encode(row.text);
    row[name]={hash:hash(v),p:keys.map(k=>probs(models[k].head,v)[1])};
  }
  const summary={};
  for(const [group,rs] of Object.entries({focus,control})) {
    summary[group]={};
    for(const ref of ['before','after','default']) {
      const gaps=rs.map(r=>r[name].p.map((p,i)=>Math.abs(p-(ref==='default'?r.default.p:r[ref])[i])));
      summary[group][ref]={within:gaps.filter(ds=>Math.max(...ds)<1e-6).length,max:Math.max(...gaps.flat())};
    }
    summary[group].sameVector=rs.filter(r=>r[name].hash===r.default.hash).length;
  }
  report.runs[name]=summary;
}
await run('default',actual);
await run('repeat',actual);
for(const level of ['all','extended','basic']){
  const ext=await pipeline('feature-extraction',e.modelId,{dtype:e.dtype,revision:e.revision,device:'cpu',
    session_options:{graphOptimizationLevel:level,intraOpNumThreads:1,interOpNumThreads:1}});
  await run(level,async text=>(await ext([text.trim()],{pooling:e.pooling,normalize:e.normalize})).data);
  await ext.dispose();
}
const prefix='out/replay-'+report.lane;
writeFileSync(prefix+'.json',JSON.stringify(report));
writeFileSync(prefix+'-detail.json.gz',gzipSync(JSON.stringify(test)));
