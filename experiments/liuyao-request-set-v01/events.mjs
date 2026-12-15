import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {frozen,fit,marked,proba,pairInput} from './shared.mjs';

const {templated,aliases,fresh}=frozen('panels');
const vectors=frozen('vectors');
function pool(v,[start,end],max=false) {
  const out=new Float64Array(512);
  if(max) out.fill(-Infinity);
  for(let i=start;i<end;i++) for(let j=0;j<512;j++) {
    if(max) out[j]=Math.max(out[j],v[i][j]);
    else out[j]+=v[i][j];
  }
  const length=Math.hypot(...out)||1;
  return out.map(x=>x/length);
}
function ranges(text,n) {
  const boundary=text.search(/[，。；]/u);
  if(boundary>0 && text.length===n) return [[0,boundary],[boundary+1,n]];
  const cut=Math.floor(n/2);
  return [[0,cut],[cut,n]];
}
function sample(r) {
  const {v}=vectors.get(r.text);
  const ends=marked(r);
  const local=v.map((_,i)=>pool(v,[Math.max(0,i-2),Math.min(i+3,v.length)]));
  const vector=spans=>{
    const features=spans.flatMap(span=>[pool(v,span),pool(v,span,true)]);
    return pairInput(features,[0,1],[2,3]);
  };
  const auto=ranges(r.text,v.length);
  const expr=r.events.map(([a,b])=>r.text.slice(a,b));
  const features={endpoint:pairInput(v,...ends),local:pairInput(local,...ends),
    split:vector(auto),request:vector(r.requestsTokens),event:vector(r.eventsTokens)};
  for(const x of Object.values(features)) assert.equal(x.length,1028);
  return {id:r.id,topic:r.topic,family:r.family,multi:!r.labels[2],sameString:expr[0]===expr[1],
    aligned:JSON.stringify(auto)===JSON.stringify(r.requestsTokens),features};
}
const ordered=templated.slice().sort((a,b)=>Number(a.id.split('/').at(-1))-Number(b.id.split('/').at(-1))).map(sample);
const small=ordered.filter((_,i)=>i%8<4);
const sets={old20:small,old40:ordered,mixed40:[...small,...aliases.map(sample)]};
const test=fresh.filter(r=>r.panel==='events').map(sample);
for(const [k,rs] of Object.entries(sets)) {
  assert.equal(rs.length,k==='old20'?40:80);
  assert.equal(new Set(rs.map(r=>r.family)).size,rs.length/2);
  assert.equal(rs.filter(r=>r.multi).length,rs.length/2);
}
const groups=[...Map.groupBy(test,r=>r.family).values()];
const report={},weights={},scores={};
for(const seed of [103,271,811]) for(const [training,rows] of Object.entries(sets)) {
  for(const feature of Object.keys(test[0].features)) {
    const key=training+'/'+feature+'/'+seed;
    const model=fit(rows,feature,seed);
    weights[key]=model;
    const score=r=>proba(model,r.features[feature]);
    scores[key]=test.map(score);
    function stats(pairs) {
      let sameWrong=0,differentWrong=0,rank=0,both=0;
      for(const [a,b] of pairs) {
        assert(!a.multi && b.multi);
        const x=score(a),y=score(b);
        sameWrong+=Number(x>=.5);
        differentWrong+=Number(y<.5);
        rank+=Number(y>x);
        both+=Number(x<.5 && y>=.5);
      }
      return {n:pairs.length,sameWrong,differentWrong,rank,both};
    }
    report[key]={overall:stats(groups),literal:stats(groups.filter(([a])=>a.sameString)),
      aliases:stats(groups.filter(([a])=>!a.sameString)),splitExact:stats(groups.filter(pair=>pair.every(a=>a.aligned))),
      trainingErrors:rows.filter(r=>(score(r)>=.5)!==r.multi).length};
  }
}
writeFileSync('out/events.json',JSON.stringify(report));
writeFileSync('out/event-detail.json.gz',gzipSync(JSON.stringify({weights,scores,rows:test.map(({features,...r})=>r)})));
