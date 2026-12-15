import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pools,natural} from '../liuyao-composition-v01/data.mjs';
import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
import * as architecture from '../liuyao-architecture-comparison-v01/data.mjs';
import '../liuyao-invariance-v01/data.mjs';

const read=name=>JSON.parse(readFileSync(name+'.json'));
const lines=name=>readFileSync(new URL(name+'.txt',import.meta.url),'utf8').trim().split('\n');
const previous=JSON.parse(gunzipSync(readFileSync(new URL('../liuyao-invariance-v01/outputs/decisions.json.gz',import.meta.url))));
const history=[...previous.hist,...previous.fresh.map(r=>({...r,panel:'invariance200'}))].map(({diagnostics,s,gates,...row})=>row);
assert.equal(history.length,3180);
const raw=[...read('hist'),...read('fresh')];
history.forEach((r,i)=>{
  assert.equal(r.text,raw[i].text);
  assert.equal(r.multi,raw[i].multi);
  r.originalRelation=raw[i].restored?null:raw[i].rel??null;
});
const topics='自己 出行 感情 外部 学业 子女 失物 钱财 工作 同辈'.split(' ');

function parse(body,meta,groups) {
  let text='';
  const requests=[],events=[],spans=[];
  let object;
  for(const part of body.split('~')) {
    const start=text.length;
    let result;
    for(const piece of part.split(/(\[[^\]]+\]|\{[^}]+\}|<[^>]+>)/u)) {
      if(!['[','{','<'].includes(piece[0])) {
        text+=piece;
        continue;
      }
      const range=[text.length,text.length+piece.length-2];
      if(piece[0]==='[') object=range;
      if(piece[0]==='{') result=range;
      if(piece[0]==='<') events.push(range);
      text+=piece.slice(1,-1);
    }
    assert(object && result,body);
    spans.push(object,result);
    requests.push([start,text.length-Number(/[，。；]$/u.test(text))]);
  }
  assert.equal(groups.length,requests.length);
  const count=new Set(groups).size;
  return {...meta,text,count,multi:count>1,groups,requests,events,spans};
}
function events(name) {
  return lines(name).flatMap((line,i)=>{
    const [topic,family,body]=line.split('|');
    return [0,1].map(j=>{
      const s=body.replace(/<([^/>]+)\/([^>]+)>/,(_,a,b)=>'<'+(j?b:a)+'>');
      const r=parse(s,{topic,family,panel:name,rel:j?'event':'repeat',id:name+'/'+i+'/'+j},[1,1+j]);
      assert.equal(r.events.length,2);
      assert.equal(r.multi,!!j);
      r.labels=[1,1,1-j,1-j];
      return r;
    });
  });
}
const testEvents=events('events');
const aliases=events('aliases');
const triplets=lines('triple').flatMap((line,i)=>{
  const [topic,family,...items]=line.split('|');
  const two=[[1,1,2],[1,2,1],[1,2,2]][i%3];
  return items.map((s,j)=>parse(s,{id:'three/'+i+'/'+j,topic,family,panel:'three',
    rel:['repeat3','twoOfThree','three'][j]},[[1,1,1],two,[1,2,3]][j]));
});
const free=lines('free').flatMap((line,i)=>{
  const [topic,family,rel,...items]=line.split('|');
  return items.map((text,j)=>({topic,family,text,panel:'free',rel:j?'multiple':rel,
    id:'free/'+i+'/'+j,multi:!!j,count:j+1}));
});
const fresh=[...testEvents,...free,...triplets];
const train=read('train'),aux=read('auxiliary'),cal=read('cal'),probe=read('probe');
const templated=aux.filter(r=>r.panel==='minimal' && Number(r.id.split('/').at(-1))%6<2).map(r=>{
  const markers=[...r.text.matchAll(/周一|周三|本月|下月|周末|周中|今年|明年|五月|六月|这回|下回|四月|八月|春季|秋季/gu)];
  assert.equal(markers.length,2,r.text);
  const events=markers.map(m=>[m.index,m.index+m[0].length]);
  const cut=events[1][0];
  assert.equal(r.labels[2],Number(markers[0][0]===markers[1][0]));
  return {...r,events,requests:[[0,cut-Number(/[，。；]$/u.test(r.text.slice(0,cut)))],[cut,r.text.length]]};
});
assert.equal(templated.length,80);
const pool=pools();
const prior=[...read('pool'),...train,...aux,...probe,...read('dev'),...history,...cal,...pool.old,...pool.controlled,...pool.free,
  ...panel('calibration'),...architecture.panel('calibration'),...natural('calibration')];
const norm=s=>s.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
const grams=s=>new Set([...s].slice(2).map((_,i)=>s.slice(i,i+3)));
const families=new Set(prior.map(r=>r.family));
assert.deepEqual([...new Set(fresh.map(r=>r.family))].filter(f=>families.has(f)),[]);
const bank=prior.map(r=>({g:grams(norm(r.text)),family:r.family}));
const seen=new Set(prior.map(r=>norm(r.text)));
for (const r of [...aliases,...fresh]) {
  assert(!families.has(r.family),r.family);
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


assert.equal(new Set([...aliases,...fresh].map(r=>r.family)).size,80);
for(const topic of topics) {
  assert.equal(fresh.filter(r=>r.topic===topic).length,13);
  assert.equal(aliases.filter(r=>r.topic===topic).length,4);
}
const excluded=new Set(history.map(h=>norm(h.text)));
for(const r of [...train,...aux]) assert(!excluded.has(norm(r.text)));
writeFileSync('panels.json',JSON.stringify({train,aux,cal,probe,history,fresh,templated,aliases}));
