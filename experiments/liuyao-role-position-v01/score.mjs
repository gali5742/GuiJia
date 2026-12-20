import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {manifest,panels,wholeVectors,file,digest,attach} from './shared.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';

const write=(name,data)=>writeFileSync('out/'+name,JSON.stringify(data));
const calibration=JSON.parse(file('calibration.json'));
const weights=file('heads.pt');
assert.equal(calibration.weights,digest(weights));
assert.equal(calibration.panels,manifest.panels);
assert.equal(calibration.snapshot,manifest.sha256);

const {budgets,cuts,cv}=calibration;
const trainingSource=calibration.source;
const keys=Object.keys(cuts);
const base=countHead();
async function encode(text) {
  assert(wholeVectors.has(text),text);
  return wholeVectors.get(text);
}
const router=lockedRouting(encode);
const downstream={locate:router.locate,route:async(t,v)=>router.expanded(await encode(t),v)};

function scores(name) {
  return attach(name,readFileSync('out/'+name+'-scores.json.gz'),v=>probabilities(base,v)[1]);
}
const fresh=scores('test'),control=scores('control'),written=scores('written');
const hist=scores('hist'),phrasing=scores('phrasing');
const all=[...fresh,...control,...written];
const cache=new Map();
for(const r of [...all,...hist,...phrasing]) {
  const whole=await encode(r.text);
  const actions=new Set([r.s.base>=.5]);
  for(const k of keys) {
    actions.add(r.s[k]>=.5);
    actions.add(r.s[k]>=calibration.original.cuts[k].t);
    for(const cut of Object.values(budgets[k])) actions.add(r.s[k]>=cut.t);
    if(['test','control','written'].includes(r.panel)) {
      for(const fold of cv[k]) actions.add(r.s[k]>=fold.cut.t);
    }
  }
  if(!cache.has(r.text)) cache.set(r.text,{});
  r.gates=cache.get(r.text);
  for(const stop of actions) if(!r.gates[stop]) r.gates[stop]=await gate(stop,r.text,whole,downstream);
}
function stats(rows,k,t) {
  const pass=r=>r.s[k]<t;
  const multi=rows.filter(r=>r.multi),single=rows.filter(r=>!r.multi);
  let enter=0,selected=0,afterStop=0;
  for (const r of rows) {
    const g=r.gates[!pass(r)];
    if (g.stop) afterStop+=g.locateCalls+g.routeCalls;
    if (r.multi) {
      enter+=g.locateCalls;
      selected+=Number(g.route!=null);
    }
  }
  assert.equal(afterStop,0);
  return {multi:multi.length,single:single.length,miss:multi.filter(pass).length,
          release:single.filter(pass).length,enter,selected,afterStop};
}
function auc(rows,k) {
  const sorted=[...rows].sort((a,b)=>a.s[k]-b.s[k]);
  let neg=0, pos=0, correct=0;
  for (const block of Map.groupBy(sorted,r=>r.s[k]).values()) {
    const n=block.filter(r=>r.multi).length,m=block.length-n;
    correct+=(neg+.5*m)*n;
    pos+=n;
    neg+=m;
  }
  return pos*neg ? correct/(pos*neg) : null;
}
function count(rows) {
  return Object.fromEntries(Object.keys(rows[0].s).map(k=>[k,{
    auc:auc(rows,k),default:stats(rows,k,.5),matched:stats(rows,k,cuts[k]?.t??.5),
    original:stats(rows,k,calibration.original.cuts[k]?.t??.5)
  }]));
}
const group=(rows,fn,metric)=>Object.fromEntries([...Map.groupBy(rows,fn)].map(([name,rs])=>[name,metric(rs)]));

const held={fresh,control,written};
const panelsToCheck={...held,hist,phrasing,old:hist.slice(0,3310),priorTest:hist.slice(3310,3910),
                     priorProse:hist.slice(3910,4010),priorCondition:hist.slice(4010,4490),
                     priorControl:hist.slice(4490,4690),priorWritten:hist.slice(4690,4750),
                     lastCondition:hist.slice(4750,5150),lastControl:hist.slice(5150,5270),lastWritten:hist.slice(5270)};
const measure=t=>Object.fromEntries(Object.entries(held).map(([panel,rs])=>[panel,t(rs)]));
const results={trainingSource,source:process.env.GITHUB_SHA,
  panels:Object.fromEntries(Object.entries(panelsToCheck).map(([name,rs])=>[name,count(rs)])),
  budgets:Object.fromEntries(keys.map(k=>[k,['ten','twenty'].map(op=>measure(rs=>stats(rs,k,budgets[k][op].t)))])),
  transfer:Object.fromEntries(keys.map(k=>[k,cv[k].map(f=>measure(rs=>stats(rs,k,f.cut.t)))]))
};
write('metrics.json',results);
write('sections.json',{
  frame:group(fresh,r=>r.variant.split("-")[0],count),
  position:group(fresh,r=>r.variant.at(-1),count),
  wording:group(all,r=>r.variant,count),topic:group(fresh,r=>r.topic,count),
  writtenTopic:group(written,r=>r.topic,count),
  structure:group(fresh,r=>Math.min(2,r.text.match(/[，。！？、；]+/gu)?.length??0),count),
  regression:group(hist,r=>r.panel??'unknown',count),relation:group(hist,r=>r.rel??'unknown',count),
  phrasing:group(phrasing,r=>r.panel,count)
});
writeFileSync('out/decisions.json.gz',gzipSync(JSON.stringify({...held,hist,phrasing})));
console.log('Verified repeat scores and downstream counts',cache.size);
