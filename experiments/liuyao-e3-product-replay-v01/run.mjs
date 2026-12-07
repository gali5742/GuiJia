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
const encode=await makeEncoder(),head=countHead(),rows=[];
for(const r of selected){const ps=[],hashes=[];for(let i=0;i<3;i++){const v=await encode(r.text);ps.push(probabilities(head,v)[1]);hashes.push(createHash('sha256').update(Buffer.from(v.buffer,v.byteOffset,v.byteLength)).digest('hex'));}
rows.push({id:r.id,text:r.text,multi:r.multi,archive:r.s.base,ps,hashes,stop:ps[0]>=.5});}
mkdirSync('evidence',{recursive:true});writeFileSync('evidence/'+process.env.LANE+'.json',JSON.stringify({source:process.env.GITHUB_SHA,cpu:os.cpus()[0].model,node:process.version,os:os.arch(),rows}));
console.log(rows[0],os.cpus()[0].model);
