import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const file=k=>readFileSync(new URL('outputs/'+k,import.meta.url));
const read=k=>JSON.parse(k.endsWith('.gz')?gunzipSync(file(k)):file(k));
const digest=b=>createHash('sha256').update(b).digest('hex');
const manifest=read('manifest.json'),snap=read('snapshot.json'),lock=read('lock.json');
for(const [k,v] of Object.entries(manifest.hashes))assert.equal(digest(file(k)),v);
assert.equal(lock.sha,digest(file('probes.json.gz')));
assert.equal(lock.raw,snap.raw);
assert.equal(lock.code,digest(readFileSync(new URL('probe.py',import.meta.url))));
assert.equal(snap.panels,digest(gunzipSync(file('panels.json.gz'))));
const panels=read('panels.json.gz'), summary=read('summary.json');
const prior=JSON.parse(readFileSync(new URL('../liuyao-scope-learning-v01/outputs/lock.json',import.meta.url)));
const {probes:p,heads,ids}=read('scores.json.gz');
const {base,passes,stops}=read('route.json.gz');
const s=x=>x>=0?1:-1;
const check=(x,y)=>assert(Math.abs(x-y)<1e-6,JSON.stringify([x,y]));
assert.equal(prior.weights,lock.old);
assert.equal(panels.train.length,1600);
assert.equal(panels.test.length,6000);
assert.equal(new Set([...panels.train,...panels.test].map(r=>r.text.replace(/[\p{P}\s]/gu,''))).size,7600);
assert.equal(read('form.json').results.length,14);
const groups={};
let decisions=0;
for(let i=0;i<ids.length;i+=5){
  const row=panels.test[i];
  const key=row.mode+'/'+row.group;
  const out={index:0,op:0,pos:0,exact:0,composed:0,opposite:0,correct:0,dual:0,release:0};
  for(let j=i;j<i+5;j++){
    const r=panels.test[j];
    assert.equal(r.id,ids[j]);
    const acts=[base[j]>=.5,p.cue_multi[j]>=0,p.whole_multi[j]>=0];
    for(const [k,v] of Object.entries(heads))acts.push(v[j][2]>=prior.cuts[k].count);
    decisions+=acts.length;
    assert.equal(stops[j],acts.includes(true));
    assert.equal(passes[j]!==null,acts.includes(false));
    if(r.multi){assert.equal(j,i+4);out.dual=Number(p.cue_multi[j]>=0);continue}
    const sign=s(p.cue[j][0]),keep=s(p.cue[j][1]);
    const pointer=sign>0?0:1;
    const target=keep>0?pointer:1-pointer;
    const pos=p.pos_event[j].map(x=>Number(x<0));
    const right=pos.every((v,n)=>(v===target)===(r.target===n));
    out.index+=Number(pointer===r.idx);
    out.op+=Number(keep===r.act);
    out.pos+=Number(pos[0]===0&&pos[1]===1);
    out.exact+=Number(right);
    out.composed+=Number(target===r.target);
    out.opposite+=Number(pointer!==r.idx&&keep!==r.act);
    out.correct+=Number(pointer===r.idx&&keep===r.act);
    out.release+=Number(p.cue_multi[j]<0);
  }
  (groups[key]??=[]).push(out);
}
for(const [k,rows] of Object.entries(groups)){
  const m=summary[k].metrics,mean=fn=>rows.reduce((a,x)=>a+Number(fn(x)),0)/rows.length;
  check(mean(x=>x.index/4),m['cue.index']);
  check(mean(x=>x.op/4),m['cue.operator']);
  check(mean(x=>x.pos/4),m['event.posPair']);
  check(mean(x=>x.composed/4),m['cue.composed']);
  check(mean(x=>(x.correct+x.opposite)/4),m['cue.composed']);
  check(mean(x=>x.exact/4),m['factor.exact']);
  check(mean(x=>x.exact===4),m['factor.four']);
  check(mean(x=>x.dual===1&&x.exact===4&&x.release===4),m['factor.five']);
}
console.log({decisions,groups:Object.keys(groups).length,quintets:ids.length/5});

assert.equal(ids.length,6000);
assert.equal(decisions,54000);
assert.equal(digest(file('alignment.json.gz')),snap.alignment);
const swap={},seen=new Map(),examples={};
const hit=(z,cut)=>z.map(v=>v>=cut);
const unique=x=>x[0]!==x[1]?Number(x[1]):-1;
function pick(i){
  const cue=s(p.cue[i][0])*s(p.cue[i][1]);
  const out={factor:unique(p.pos_event[i].map(v=>s(v)===cue)),add:unique(hit(p.add[i],0))};
  for(const [k,v] of Object.entries(heads))out[k]=unique(hit(v[i].slice(0,2),prior.cuts[k].role));
  return out;
}
for(const [i,r] of panels.test.entries()){
  if(r.multi) continue;
  const key=[r.family,r.mode,r.kind,r.idx,r.act].join('/');
  if(!r.order){assert(!seen.has(key));seen.set(key,i);continue}
  const j=seen.get(key);
  seen.delete(key);
  const a=panels.test[j];
  assert.equal(r.target,a.target);
  const span=(e,n)=>e.text.slice(...e.roles[n].slice(0,2));
  for(const n of [0,1])assert.equal(span(a,n),span(r,1-n));
  if(r.mode!=='distinct')continue;
  const left=pick(j),right=pick(i);
  const t=swap[r.group]??={};
  for(const [k,x] of Object.entries(left)){
    const y=right[k],u=t[k.split('/')[0]]??=[0,0,0,0,0];
    u[0]++;
    if(x===-1||y===-1)u[1]++;
    else if(x!==y)u[2]++;
    else if(x===r.target)u[3]++;
    else u[4]++;
  }
  if(left.factor!==r.target && !examples[r.kind])
    examples[r.kind]=[a.text,a.target,left.factor,p.cue[j].slice(0,2).map(s),p.pos_event[j].map(s)];
}
assert.equal(seen.size,0);
console.log('SWAP '+JSON.stringify(swap));
console.log('EXAMPLES '+JSON.stringify(examples));
