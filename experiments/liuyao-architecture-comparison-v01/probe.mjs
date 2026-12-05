import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {regression} from './data.mjs';
import {countHead} from './features.mjs';
import {makeEncoder} from '../liuyao-full-question-contrast-v01/data.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
const matches=regression().filter(r=>r.id.endsWith('/E3-3'));assert.equal(matches.length,1);
const {text,id}=matches[0],sha=b=>createHash('sha256').update(b).digest('hex');
const mode=process.argv[2],encode=await makeEncoder(),count=countHead(),rt=lockedRouting(encode);
if(mode==='primed')for(const s of ['明天这班船会开吗','工钱能结清吗，雨伞还能找回来吗'])await encode(s);
const observations=[];let first;
for(let i=0;i<4;i++){const v=await encode(text),p=probabilities(count,v)[1];first??=v;
 const state=await gate(p>=0.5,text,v,{locate:rt.locate,route:async(t,w)=>rt.expanded(await encode(t),w)});
 observations.push({p,margin:p-0.5,maxAbsFromFirst:Math.max(...v.map((x,j)=>Math.abs(x-first[j]))),embedding:sha(Buffer.from(Float32Array.from(v).buffer)),...state});}
const pkg=process.env.GUIJIA_TRANSFORMERS_PACKAGE_DIR,req=createRequire(path.join(pkg,'package.json')),deps={};
for(const k of ['onnxruntime-node','onnxruntime-common','onnxruntime-web'])try{deps[k]=req(k+'/package.json').version;}catch{try{deps[k]=req(k).env?.versions??null;}catch{deps[k]=null;}}
const root=process.env.GUIJIA_ENCODER_CACHE_DIR,assets={};
function scan(dir){for(const x of readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,x.name);if(x.isDirectory())scan(p);else if(x.isFile())assets[path.relative(root,p)]=sha(readFileSync(p));}}scan(root);
mkdirSync('probe-results',{recursive:true});
writeFileSync('probe-results/e3-'+process.env.LANE+'-'+mode+'.json',JSON.stringify({source:process.env.GITHUB_SHA,id,text,mode,lane:process.env.LANE,node:process.version,cpu:os.cpus()[0].model,arch:os.arch(),threads:os.cpus().length,kernel:os.release(),image:process.env.ImageVersion,transformers:JSON.parse(readFileSync(path.join(pkg,'package.json'))).version,deps,contract:JSON.parse(readFileSync('data/liuyao-semantic-embedding-execution-contract-v0.1.json')).encoder,assets,countHash:sha(JSON.stringify(count)),vector:Array.from(first),observations}));