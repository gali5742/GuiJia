import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {pools,natural} from '../liuyao-composition-v01/data.mjs';
import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
import * as architecture from '../liuyao-architecture-comparison-v01/data.mjs';
import {panels} from '../liuyao-full-question-contrast-v01/data.mjs';
import '../liuyao-readout-v01/data.mjs';

const take = name => JSON.parse(readFileSync(name+'.json'));
const save = (name,rows) => writeFileSync(name+'.json',JSON.stringify(rows));
const input = name => readFileSync(new URL('./'+name+'.txt',import.meta.url),'utf8').trim();
const old=take('pool');
const history=[...take('hist'),...take('fresh').map(r=>({...r,panel:'readout160'}))];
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



const train=controls.D3.map(i=>old[i]);
const auxiliary=train.slice();
const extras=[];
const replacements=[];
const dates=[['周一','周三'],['本月','下月'],['周末','周中'],['今年','明年'],
  ['五月','六月'],['这回','下回'],['四月','八月'],['春季','秋季']];
for (const [i,line] of input('identity').split('\n').entries()) {
  const [topic,a,b,p,q,r]=line.split(' ');
  const A='['+a+']', B='['+b+']', P='{'+p+'}', Q='{'+q+'}', R='{'+r+'}';
  const times=dates[i%dates.length];
  const first=times[Math.floor(i/dates.length)%2];
  const next=times.find(s=>s!==first);
  const family='binding-'+topic+'-'+p;
  const sep=['，','','；','。'][(i+Math.floor(i/4))%4];
  const left=i%2 ? A+first+'能否'+P : first+A+'能'+P+'吗';
  const right=(time,who,what)=>i%2 ? time+who+'有望'+what+'吗' : who+time+'能不能'+what;
  for(const [rel,time,who,what] of [
    ['同',first,'',Q],['事',next,'',Q],['同',first,A,Q],['人',first,B,Q],
    ['同',first,'',P],['果',first,'',R]
  ]) {
    const row=parse(rel+' '+left+sep+right(time,who,what),{family,topic,panel:'minimal',id:family+'/'+extras.length});
    const index=auxiliary.findIndex(x=>x.topic===topic && x.rel===row.rel && x.spans &&
      x.id?.startsWith(topic+'-') && x.panel!=='coverage' && x.panel!=='minimal' && x.labels?.every(y=>y!=null));
    assert(index>=0,topic+' '+row.rel);
    assert.deepEqual(row.labels,auxiliary[index].labels);
    replacements.push([index,auxiliary[index].id,row.id]);
    auxiliary[index]=row;
    extras.push(row);
  }
}
assert.equal(extras.length,240);
save('replacements',replacements);
save('train',train);
save('auxiliary',auxiliary);
const controlled=input('controlled').split('\n').flatMap((line,i)=>{
  const [header,single,multiple]=line.split('|');
  const [topic,family]=header.split(' ');
  assert.equal(single.length,multiple.length-2);
  return ['','，'].flatMap((sep,j)=>['同 '+single,multiple].map((s,k)=>
    parse(s.replace('~',sep),{topic,family,panel:'controlled',variant:j,id:'matched/'+i+'/'+j+'/'+k})));
});
const free=input('free').split('\n').flatMap((line,i)=>{
  const [topic,family,tag,single,multiple]=line.split('|');
  return [single,multiple].map((text,j)=>({topic,family,text,panel:'free',id:'free/'+i+'/'+j,
    rel:j?'multiple':tag,multi:!!j}));
});

const probe=take('probe');
const fresh=[...controlled,...free];
const pool=pools();
const prior=[...old,...probe,...take('dev'),...history,...take('cal'),...pool.old,...pool.controlled,...pool.free,
  ...panel('calibration'),...architecture.panel('calibration'),...natural('calibration')];
const norm=s=>s.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
const grams=s=>new Set([...s].slice(2).map((_,i)=>s.slice(i,i+3)));
const families=new Set(prior.map(r=>r.family));
assert.deepEqual([...new Set(fresh.map(r=>r.family))].filter(f=>families.has(f)),[]);
const bank=prior.map(r=>({g:grams(norm(r.text)),family:r.family}));
const seen=new Set(prior.map(r=>norm(r.text)));
for (const r of [...extras,...fresh]) {
  assert(!families.has(r.family),r.family);
  const key=norm(r.text);
  assert(!seen.has(key),r.text);
  const g=grams(key);
  for (const other of bank) {
    if (other.family===r.family) continue;
    let hits=0;
    for (const token of g) if (other.g.has(token)) hits++;
    assert(hits/(other.g.size+g.size-hits)<.82,r.text);
  }
  bank.push({g,family:r.family});
}

const excluded=new Set([...history,...fresh,...probe,...take('cal'),...take('dev')].map(r=>norm(r.text)));
for (const rows of [train,auxiliary]) {
  assert.equal(rows.length,1792);
  assert.equal(rows.filter(r=>r.multi).length,896);
  assert.equal(new Set(rows.map(r=>r.text)).size,1792);
  assert(rows.every(r=>!excluded.has(norm(r.text))));
}
assert.equal(new Set(fresh.map(r=>r.text)).size,200);
assert.equal(new Set(fresh.map(r=>r.family)).size,60);
assert.equal(history.length,2980);
for(const t of topics) for(const y of [true,false]) assert.equal(fresh.filter(r=>r.topic===t&&r.multi===y).length,10);
// Only restore explicit labels with an exact text match and an unambiguous source.
const mapped={same:'repeat',repeat:'repeat',ref:'ref',outcome:'out',alias:'alias',cross:'cross',minimal:'minimal',
  fact:'background',exclude:'exclude',ellipsisSame:'repeat',ellipsisOutcome:'out'};
const source=new Map();
for(const r of [...Object.values(panels()).flat(),...architecture.regression()]) {
  const tag=mapped[r.variant]??mapped[r.rel];
  if(!tag || !r.text) continue;
  if(!source.has(r.text)) source.set(r.text,new Set());
  source.get(r.text).add(tag);
}
const recovered={};
for(const row of history) {
  if(row.rel) continue;
  const tags=source.get(row.text);
  if(tags?.size===1) {
    const [label]=tags;
    assert.equal(row.multi,['ref','out','cross','minimal'].includes(label),row.text);
    row.rel=label;
    row.restored=true;
    recovered[label]=(recovered[label]??0)+1;
  }
}
save('hist',history);
save('fresh',fresh);
save('out/coverage',{restored:recovered,missing:history.filter(r=>!r.rel).length,
  byPanel:Object.fromEntries([...Map.groupBy(history,r=>r.panel)].map(([k,a])=>[k,[a.length,a.filter(r=>!r.rel).length]]))});
