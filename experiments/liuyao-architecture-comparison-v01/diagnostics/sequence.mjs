import assert from 'node:assert/strict';
import os from 'node:os';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {extractor,countHead} from '../features.mjs';
import {makeEncoder} from '../../liuyao-full-question-contrast-v01/data.mjs';
import {probabilities} from '../../liuyao-question-routing-v01/model.mjs';
import {panel,regression} from '../data.mjs';
const mode=process.argv[2],out='sequence-results',h=b=>createHash('sha256').update(b).digest('hex');
const saved=JSON.parse(gunzipSync(readFileSync('experiments/liuyao-architecture-comparison-v01/outputs/predictions.json.gz')));
const archive=[...saved.fresh,...saved.old],cases=[...panel('evaluation'),...regression()];
const index=cases.findIndex(r=>r.id.endsWith('/E3-3'));assert(index>0);const q=cases[index],old=archive[index];assert.equal(old.id,q.id);assert.equal(old.text,q.text);
const judge=(p,v)=>({p,stop:p>=0.5,fingerprint:h(Buffer.from(Float32Array.from(v).buffer))});
let replay,after,comparisons=[];
if(mode==='isolated'){const enc=await makeEncoder(),head=countHead(),v=await enc(q.text);replay=judge(probabilities(head,v)[1],v);}
else{
 const ex=await extractor();
 if(mode==='sequence')for(let i=0;i<index;i++){assert.equal(cases[i].text,archive[i].text);const f=await ex.features(cases[i].text);comparisons.push({id:cases[i].id,p:f.base,original:archive[i].s.base});}
 else assert.equal(mode,'dual-cold');
 const f=await ex.features(q.text);replay=judge(f.base,f.whole);
 const enc=await makeEncoder(),v=await enc(q.text);after=judge(probabilities(countHead(),v)[1],v);
}
const cpuinfo=readFileSync('/proc/cpuinfo','utf8');const flags=cpuinfo.split('\n').find(s=>/^(flags|Features)\s*:/.test(s));
mkdirSync(out,{recursive:true});
const evidence={mode,lane:process.env.LANE,arch:os.arch(),cpu:os.cpus()[0].model,flags,kernel:os.release(),node:process.version,image:process.env.ImageVersion,
 id:q.id,text:q.text,priorCases:index,priorDigest:h(JSON.stringify(cases.slice(0,index).map(r=>r.text))),archive:{source:saved.source,p:old.s.base,state:old.results.base},replay,after,
 comparisons:comparisons.length,identical:comparisons.filter(r=>r.p===r.original).length,flips:comparisons.filter(r=>(r.p>=0.5)!==(r.original>=0.5)),source:process.env.GITHUB_SHA};
writeFileSync(out+'/'+process.env.LANE+'-'+mode+'.json',JSON.stringify(evidence));console.log(JSON.stringify(evidence));