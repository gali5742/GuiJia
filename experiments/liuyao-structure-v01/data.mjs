import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {pools,natural} from '../liuyao-composition-v01/data.mjs';
import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
import * as architecture from '../liuyao-architecture-comparison-v01/data.mjs';
import '../liuyao-diversity-v01/data.mjs';

const take = name => JSON.parse(readFileSync(name+'.json'));
const save = (name,rows) => writeFileSync(name+'.json',JSON.stringify(rows));
const input = name => readFileSync(new URL('./'+name+'.txt',import.meta.url),'utf8').trim();
const old=take('pool');
const history=[...take('hist'),...take('fresh').map(r=>({...r,panel:'diversity160'}))];
const controls=take('treatments');
const topics = '自己 出行 感情 外部 学业 子女 失物 钱财 工作 同辈'.split(' ');
const targets = {repeat:[1,1,1,1],ref:[0,1,1,0],out:[1,0,1,0],event:[1,1,0,0]};
const roles = {同:'repeat',人:'ref',果:'out',事:'event',单:'single'};

function parse(line,meta) {
  const rel=roles[line[0]];
  assert(rel);
  const parts=line.slice(2).split(/(\[[^\]]+\]|\{[^}]+\})/u);
  let text='', order='';
  const marks=[];
  for (const part of parts) {
    if (!part.startsWith('[') && !part.startsWith('{')) {
      text+=part;
      continue;
    }
    order+=part.startsWith('[')?'o':'r';
    marks.push([text.length,text.length+part.length-2]);
    text+=part.slice(1,-1);
  }
  const r={...meta,rel,text,multi:['ref','out','event'].includes(rel)};
  assert(!/[[\]{}]/.test(text));
  if (rel==='single') {
    assert(!marks.length);
    return r;
  }
  assert(order==='oror'||(order==='oro'&&rel==='ref')||(order==='orr'&&rel!=='ref'),line);
  const [a,b,c,d]=marks;
  const spans=[a,b,order==='orr'?a:c,d??(order==='oro'?b:c)];
  return {...r,spans,labels:targets[rel]};
}

const changes=new Map();
const replacements=input('context').split('\n').map((line,i)=>{
  const [header,rel,text]=line.split('|');
  const family=header.replace(' ','-');
  const index=controls['160-100-0'][4*i+1];
  const previous=old[index];
  assert.equal(previous.family,family);
  assert.equal(previous.rel,'repeat');
  assert(!previous.multi && text);
  changes.set(index,old.length+i);
  return {text,rel,family,topic:previous.topic,id:'varied/'+family,panel:'rewritten',multi:false};
});
for (const topic of topics) {
  const types=replacements.filter(r=>r.topic===topic).map(r=>r.rel);
  assert.deepEqual(types.sort(),['条件','共同','背景','排除'].sort());
}
const treatments={};
for (const size of [160,1792]) {
  const ids=controls[size+'-100-0'];
  treatments[size+'-repeat']=ids;
  treatments[size+'-varied']=ids.map(i=>changes.get(i)??i);
  assert.equal(ids.filter(i=>changes.has(i)).length,40);
}
const contrasts=input('contrasts').split('\n\n').flatMap((block,i)=>{
  const [header,...lines]=block.split('\n');
  const [topic,family]=header.split(' ');
  assert.equal(lines.length,4);
  return lines.map((s,j)=>{
    const meta={panel:i<10?'paired':'hard',topic,family,id:'structure/'+family+'/'+j};
    if (j!==1) return parse(s,meta);
    const [rel,text]=s.split(' ');
    assert(['条件','共同','背景','排除'].includes(rel) && text);
    return {...meta,text,rel,multi:false};
  });
});
const free=input('free').split('\n').flatMap(line=>{
  const [topic,family,...texts]=line.split('|');
  assert.equal(texts.length,2);
  return texts.map((text,i)=>({id:'free/'+family+'/'+i,text,topic,family,panel:'free',
    rel:i?'multiple':'single',multi:!!i}));
});
const fresh=[...contrasts,...free];
const norm=s=>s.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
const grams=s=>new Set([...s].slice(2).map((_,i)=>s.slice(i,i+3)));
const pool=pools();
const prior=[...old,...take('dev'),...history,...take('cal'),...pool.old,...pool.controlled,...pool.free,
  ...panel('calibration'),...architecture.panel('calibration'),...natural('calibration')];
const families=new Set(prior.map(r=>r.family));
const seen=new Set(prior.map(r=>norm(r.text)));
const bank=prior.map(r=>({g:grams(norm(r.text)),family:r.family}));
for (const r of [...replacements,...fresh]) {
  if (r.panel!=='rewritten') assert(!families.has(r.family),r.family);
  const key=norm(r.text);
  assert(!seen.has(key),r.text);
  seen.add(key);
  const g=grams(key);
  for (const other of bank) {
    if (other.family===r.family) continue;
    let hits=0;
    for (const token of g) if (other.g.has(token)) hits++;
    assert(hits/(other.g.size+g.size-hits)<.82,r.text);
  }
  bank.push({g,family:r.family});
}
assert.equal(fresh.length,160);
assert.equal(new Set(fresh.map(r=>r.family)).size,60);
for (const t of topics) {
  for (const multi of [true,false]) assert.equal(fresh.filter(r=>r.topic===t&&r.multi===multi).length,8);
}
assert.equal(history.length,2660);
assert.equal(fresh.filter(r=>r.spans).length,60);
assert.equal(new Set(fresh.map(r=>r.id)).size,160);
const all=[...old,...replacements];
const excluded=new Set([...history,...fresh,...take('cal'),...take('dev')].map(r=>norm(r.text)));
assert(all.every(r=>!excluded.has(norm(r.text))));
save('pool',all);
save('treatments',treatments);
save('fresh',fresh);
save('hist',history);
console.log('Replacement pairs, test cases and regression cases:',changes.size,fresh.length,history.length);
