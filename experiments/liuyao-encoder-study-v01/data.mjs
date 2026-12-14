import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {training,regression,authored} from '../liuyao-equivalence-v01/data.mjs';
import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
import {pools,natural} from '../liuyao-composition-v01/data.mjs';
import * as architecture from '../liuyao-architecture-comparison-v01/data.mjs';

const topics = '自己 出行 感情 外部 学业 子女 失物 钱财 工作 同辈'.split(' ');
const read = file => readFileSync(new URL(file,import.meta.url),'utf8').trim().split('\n\n');
const roles = {同:'repeat',人:'ref',果:'out',事:'event',单:'single',多:'multiple'};
const targets = {repeat:[1,1,1,1],ref:[0,1,1,0],out:[1,0,1,0],event:[1,1,0,0]};
function mark(line,meta) {
  const rel = roles[line[0]];
  assert(rel);
  let removed = 0;
  const spans = [];
  const text = line.slice(2).replace(/\[([^\]]+)\]|\{([^}]+)\}/gu,(match,object,result,index)=>{
    const word = object ?? result;
    spans.push([index-removed,index-removed+word.length,object?'o':'r']);
    removed += 2;
    return word;
  });
  const row = {...meta,text,rel,multi:!['single','repeat'].includes(rel)};
  if (!targets[rel]) return row;
  const order = spans.map(s=>s[2]).join('');
  assert(['oror','oro','orr'].includes(order),line);
  assert(order!=='oro'||rel==='ref');
  const second = order==='oror'?[2,3]:order==='oro'?[2,1]:[0,2];
  return {...row,labels:targets[rel],spans:[0,1,...second].map(i=>spans[i].slice(0,2))};
}
function prose(split) {
  return read('prose-'+split+'.txt').flatMap((block,i)=>{
    const [header,...lines] = block.split('\n');
    const [topic,family] = header.split(' ');
    assert(topics.includes(topic));
    const panel = split==='eval'?['paired','free','hard'][Math.floor(i/10)]:'prose-'+split;
    return lines.map((s,j)=>mark(s,{family,topic,panel,id:split+'/'+family+'/'+j}));
  });
}
function earlier(row) {
  const {id,text,rel,family,topic,multi,panel}=row;
  const data={id,text,rel,family,topic,multi,panel:panel??'legacy'};
  if (!row.marks || row.links?.length!==2) return data;
  assert(targets[rel]);
  return {...data,labels:targets[rel],spans:row.links.flatMap(link=>link.map(i=>[row.marks[i].start,row.marks[i].end]))};
}
function controlled() {
  const blocks = read('scenarios.txt');
  const rows=[];
  for (let i=1;i<=12;i++) for (const block of blocks) {
    const lines=block.split('\n');
    const [topic,a,b]=lines[0].split(' ');
    const [p,q,r]=lines[i].split(' ');
    const family=topic+'-'+p;
    const A='['+a+']', B='['+b+']', P='{'+p+'}', Q='{'+q+'}', R='{'+r+'}';
    const texts=[
      '同 '+A+'能'+P+'么'+A+'能不能'+Q,
      '同 '+A+'能'+Q+'不，能'+P+'吗',
      '同 这回'+A+'能'+P+'吗，这一次'+A+'能'+Q+'不',
      '同 '+A+'有没有希望'+Q+'？说的就是能否'+P,
      '同 问这次'+A+'能否'+P+'，也就是'+Q+'的可能性',
      '同 第一轮'+A+'有望'+Q+'不？首轮'+A+'能'+P+'吗',
      '人 '+A+'能'+P+'么'+B+'能不能'+Q,
      '人 '+A+'有希望'+Q+'吗，'+B+'呢',
      '果 '+A+'能'+Q+'不，能'+R+'吗',
      '果 这回'+A+'能'+P+'吗，这一次'+A+'能'+R+'不',
      '事 第一轮'+A+'有望'+Q+'不？第二轮'+A+'能'+P+'吗',
      '事 这次'+A+'能'+P+'吗，下次能不能'+Q
    ];
    texts.forEach((s,j)=>rows.push(mark(s,{topic,family,panel:'controlled',id:family+'/'+j})));
  }
  return rows;
}

const older=training().map(earlier);
const train=[...older,...prose('train'),...controlled()];
const dev=[...authored('evaluation').filter(r=>r.marks).map(earlier),...prose('dev')];
const cal=authored('calibration').map(earlier);
const fresh=prose('eval');
const hist=[...regression(),...authored('evaluation').map(r=>({...r,panel:'equivalence120'}))].map(earlier);
const norm=s=>s.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
const grams=s=>new Set([...s].slice(2).map((_,i)=>s.slice(i,i+3)));
const p=pools();
const prior=[...p.old,...p.controlled,...p.free,...older,...hist,...cal,...panel('calibration'),
  ...architecture.panel('calibration'),...natural('calibration')];
const seen=new Set(prior.map(r=>norm(r.text)));
const families=new Set(prior.map(r=>r.family));
const bank=[...seen].map(t=>({grams:grams(t)}));
for (const set of [train.slice(older.length),prose('dev'),fresh]) {
  for (const family of new Set(set.map(r=>r.family))) {
    assert(!families.has(family),family);
    families.add(family);
  }
  for (const row of set) {
    const t=norm(row.text), g=grams(t);
    assert(!seen.has(t),row.text);
    seen.add(t);
    for (const other of bank) {
      if (row.family===other.family) continue;
      let n=0;
      for (const x of g) if (other.grams.has(x)) n++;
      assert(n/(other.grams.size+g.size-n)<.82,row.text);
    }
    bank.push({grams:g,family:row.family});
  }
}
const forbidden=new Set([...hist,...cal,...fresh,...dev].map(r=>norm(r.text)));
assert(train.every(r=>!forbidden.has(norm(r.text))));
assert.deepEqual([train.length,train.filter(r=>r.labels).length,dev.length,cal.length,fresh.length,hist.length],
  [1792,1600,110,120,120,2380]);
for (const [name,rows] of Object.entries({train,dev,cal,fresh,hist})) {
  console.log(name,rows.length,rows.filter(r=>r.multi).length,rows.filter(r=>r.labels).length);
  writeFileSync(name+'.json',JSON.stringify(rows));
}
