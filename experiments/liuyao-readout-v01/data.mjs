import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {pools,natural} from '../liuyao-composition-v01/data.mjs';
import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
import * as architecture from '../liuyao-architecture-comparison-v01/data.mjs';
import '../liuyao-structure-v01/data.mjs';

const take = name => JSON.parse(readFileSync(name+'.json'));
const save = (name,rows) => writeFileSync(name+'.json',JSON.stringify(rows));
const input = name => readFileSync(new URL('./'+name+'.txt',import.meta.url),'utf8').trim();
const old=take('pool');
const history=[...take('hist'),...take('fresh').map(r=>({...r,panel:'structure160'}))];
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


const plans={D0:controls['1792-repeat'],D1:controls['1792-varied']};
const extras=[];

const indexById=new Map(plans.D1.map((i,j)=>[old[i].id,j]));
const scenarios=input('../liuyao-encoder-study-v01/scenarios').split('\n\n');
function add(family,slot,row,ids) {
  const index=indexById.get(family+'/'+slot);
  assert(Number.isInteger(index) && ids[index]===plans.D1[index],family+'/'+slot);
  assert.equal(old[ids[index]].multi,row.multi);
  ids[index]=old.length+extras.length;
  extras.push({...row,id:family+'/'+slot,family});
}
function mark(line,meta,role) {
  const row=parse(line,meta);
  row.request=[1,1];
  if (role) {
    row.request=[0,1];
    row.rel=role;
    row.labels=role==='condition'?[1,0,1,null]:[0,1,null,null];
    row.multi=false;
  }
  return row;
}
for (const plan of ['D2','D3']) {
  const ids=plans[plan]=plans.D1.slice();
  const balanced=plan==='D3';
  for (const [t,block] of scenarios.entries()) {
    const [header,...lines]=block.split('\n');
    const [topic,a,b]=header.split(' ');
    for (let i=4;i<12;i++) {
      const [p,q,r]=lines[i].split(' ');
      const family=topic+'-'+p;
      const meta={topic,panel:'coverage'};
      const A='['+a+']',B='['+b+']',P='{'+p+'}',Q='{'+q+'}',R='{'+r+'}';
      for (let j=0;j<2;j++) {
        const n=2*(i-4)+j+t;
        const role=j===0?'condition':n%4<2?'background':'exclude';
        const first=j===0?A+P:B+P;
        const second=A+'能'+(j===0?R:Q);
        const pre=['这件事等了好一阵了我想知道','前两天聊到这个一直没弄明白','事情已经拖到现在了我想弄清楚','这回情况跟之前有点不同想问问'][n%4];
        const qword=['吗','么','不','吗'][Math.floor(n/2)%4];
        const lead=role==='condition'?'假如':role==='background'?'听说':'略过';
        const link=['再看','还想知道','还有','另外'][Math.floor(n/3)%4];
        const sep=['','，','。','；'][Math.floor(n/2)%4];
        const question=(multi)=>{
          const intro=multi?'想问':lead;
          const firstPart=multi?first.slice(0,first.indexOf('{'))+'能否'+first.slice(first.indexOf('{')):
            first.slice(0,first.indexOf('{'))+(role==='exclude'?'能否':'已经')+first.slice(first.indexOf('{'));
          if (balanced) return pre+intro+firstPart+sep+link+second+qword;
          return multi?pre+firstPart+'？'+link+second+'吗？':pre+'，'+lead+firstPart+'，只问'+second+'么';
        };
        const single=mark('同 '+question(false),meta,role);
        const multi=mark((j===0?'果 ':'人 ')+question(true),meta);
        if (balanced) assert.equal(single.text.length,multi.text.length);
        add(family,2+j,single,ids);
        add(family,j===0?8:6,multi,ids);
      }
    }
  }
  for (const [i,line] of input('authored').split('\n').entries()) {
    const [topic,goal,single,multiple]=line.split('|');
    const family=topic+'-'+goal;
    add(family,4,{topic,text:single,rel:'single',multi:false,panel:'authored'},ids);
    if (i%2===0) {
      const text=input('joint').split('\n')[i/2];
      add(family,5,{topic,text,rel:'joint',multi:false,panel:'authored'},ids);
      add(family,8+(indexById.has(family+'/8')?0:1),{topic,text:input('individual').split('\n')[i/2],rel:'ref',multi:true,panel:'authored'},ids);
    }
    const slot=indexById.has(family+'/11')?11:10;
    add(family,slot,{topic,text:multiple,rel:'multiple',multi:true,panel:'authored'},ids);
  }
  assert.equal(ids.filter((v,i)=>v!==plans.D1[i]).length,380);
}
const controlled=input('controlled').split('\n').flatMap((line,i)=>{
  const [header,single,multiple]=line.split('|');
  const [topic,family]=header.split(' ');
  assert.equal(single.length,multiple.length-2);
  return ['','，'].flatMap((sep,j)=>['同 '+single,multiple].map((s,k)=>
    mark(s.replace('~',sep),{topic,family,panel:'controlled',variant:j,id:'matched/'+i+'/'+j+'/'+k})));
});
const free=input('free').split('\n').flatMap((line,i)=>{
  const [topic,family,single,multiple]=line.split('|');
  return [single,multiple].map((text,j)=>({topic,family,text,panel:'free',id:'free/'+i+'/'+j,
    rel:j?'multiple':['repeat','context','joint','exclude'][i%4],multi:!!j}));
});
const probe=input('probe').split('\n').map((line,i)=>{
  const [family,body]=line.split('|');
  const role={背景:'background',条件:'condition',排除:'exclude'}[body.slice(0,2)];
  return mark('同 '+body.slice(3),{family,id:'probe/'+i,topic:topics[i],panel:'probe'},role);
});
save('probe',probe);
const fresh=[...controlled,...free];
const all=[...old,...extras];
const pool=pools();
const prior=[...old,...take('dev'),...history,...take('cal'),...pool.old,...pool.controlled,...pool.free,
  ...panel('calibration'),...architecture.panel('calibration'),...natural('calibration')];
const norm=s=>s.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
const grams=s=>new Set([...s].slice(2).map((_,i)=>s.slice(i,i+3)));
const families=new Set(prior.map(r=>r.family));
const bank=prior.map(r=>({g:grams(norm(r.text)),family:r.family}));
const seen=new Set(prior.map(r=>norm(r.text)));
for (const r of [...extras,...fresh,...probe]) {
  if (!extras.includes(r)) assert(!families.has(r.family),r.family);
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
for (const ids of Object.values(plans)) {
  const rows=ids.map(i=>all[i]);
  assert.equal(rows.length,1792);
  assert.equal(rows.filter(r=>r.multi).length,896);
  assert.equal(new Set(rows.map(r=>r.text)).size,1792);
  assert(rows.every(r=>!excluded.has(norm(r.text))));
}
assert.equal(new Set(fresh.map(r=>r.text)).size,160);
assert.equal(new Set(fresh.map(r=>r.family)).size,60);
assert.equal(history.length,2820);
for(const t of topics) for(const y of [true,false]) assert.equal(fresh.filter(r=>r.topic===t&&r.multi===y).length,8);
save('pool',all);
save('treatments',plans);
save('fresh',fresh);
save('hist',history);
