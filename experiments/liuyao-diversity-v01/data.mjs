import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {pools,natural} from '../liuyao-composition-v01/data.mjs';
import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
import * as architecture from '../liuyao-architecture-comparison-v01/data.mjs';
// Materialize the previous locked splits under their original audit.
import '../liuyao-encoder-study-v01/data.mjs';

const take = name => JSON.parse(readFileSync(name+'.json'));
const save = (name,rows) => writeFileSync(name+'.json',JSON.stringify(rows));
const input = name => readFileSync(new URL('./'+name+'.txt',import.meta.url),'utf8').trim();
const old = take('train');
const history = [...take('hist'),...take('fresh').map(r=>({...r,panel:'encoder120'}))];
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

const replacements=[];
const mapping=[];
const used=new Set();
for (const [idx,block] of input('rewrites').split('\n\n').entries()) {
  const [header,...lines]=block.split('\n');
  const [topic,goal]=header.split(' ');
  const family=topic+'-'+goal;
  assert.equal(topics.indexOf(topic),Math.floor(idx/4));
  const order=(topics.indexOf(topic)+idx)%4;
  assert.equal(lines.length,4);
  for (const [j,line] of lines.entries()) {
    const r=parse(line,{family,topic,panel:'rewritten',id:'rewrite/'+family+'/'+j});
    const literal=r.spans;
    const shared=literal[0]===literal[2] || literal[1]===literal[3];
    const variant=[0,1,shared?7:6,r.rel==='event'?(shared?11:10):(shared?8:9)][j];
    const index=old.findIndex(t=>t.panel==='controlled' && t.id===family+'/'+variant);
    assert(index>=0 && !used.has(index),header);
    used.add(index);
    assert.deepEqual(old[index].labels,r.labels);
    replacements.push(r);
    mapping.push({index,order,variant});
  }
}
assert.equal(used.size,160);
const contrasts=input('contrasts').split('\n\n').flatMap((block,i)=>{
  const [header,...lines]=block.split('\n');
  const [topic,family]=header.split(' ');
  return lines.map((s,j)=>parse(s,{panel:i<10?'paired':'hard',topic,family,id:'pair/'+family+'/'+j}));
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
const treatments={};
for (const size of [160,1792]) {
  for (const pct of size===160?[0,25,50,75,100]:[0,50,100]) {
    for (const phase of pct===0 || pct===100?[0]:[0,2]) {
      const ids=size===160?mapping.map(m=>m.index):old.map((_,i)=>i);
      const selected=[];
      for (const [j,m] of mapping.entries()) {
        if ((m.order+phase)%4>=pct/25) continue;
        selected.push(replacements[j]);
        ids[size===160?j:m.index]=old.length+j;
      }
      for (const t of topics) assert.equal(selected.filter(r=>r.topic===t).length,pct*16/100);
      assert.equal(selected.filter(r=>r.rel==='event').length,pct*20/100);
      treatments[[size,pct,phase].join('-')]=ids;
    }
  }
}
assert.equal(fresh.length,160);
assert.equal(new Set(fresh.map(r=>r.family)).size,60);
for (const t of topics) {
  for (const multi of [true,false]) assert.equal(fresh.filter(r=>r.topic===t&&r.multi===multi).length,8);
}
assert.equal(history.length,2500);
const all=[...old,...replacements];
const excluded=new Set([...history,...fresh,...take('cal'),...take('dev')].map(r=>norm(r.text)));
assert(all.every(r=>!excluded.has(norm(r.text))));
save('pool',all);
save('treatments',treatments);
save('fresh',fresh);
save('hist',history);
console.log('Replacement pairs, test cases and regression cases:',mapping.length,fresh.length,history.length);
