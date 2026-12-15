import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {makeEncoder} from '../liuyao-full-question-contrast-v01/data.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import * as architecture from '../liuyao-architecture-comparison-v01/data.mjs';
import {tune,folds} from '../liuyao-binding-reliability-v01/reliability.mjs';

const seeds=[103,271,811];
const plans={quantity:'D3',replacements:JSON.parse(readFileSync('replacements.json'))};
const read = name => JSON.parse(readFileSync(name));
const write = (file,x) => writeFileSync('out/'+file,JSON.stringify(x));
const evidence = new URL('./outputs/',import.meta.url);
const meta = new Map(seeds.map(seed=>[seed,read(new URL('train-'+seed+'.json',evidence))]));
const trainingSource = meta.get(103).source;
const arms=meta.get(103).arms;
const keys=seeds.flatMap(seed=>arms.map(a=>a+'/'+seed));
const base = countHead(), raw = await makeEncoder(), cache = new Map();
async function encode(text) {
  if (!cache.has(text)) cache.set(text,await raw(text));
  return cache.get(text);
}
const router=lockedRouting(encode);
const downstream={locate:router.locate,route:async(t,v)=>router.expanded(await encode(t),v)};

function scores(split) {
  const rows=read(split+'.json');
  for (const r of rows) {
    r.s={};
    r.diagnostics={};
  }
  for (const seed of seeds) {
    const info=meta.get(seed);
    const bytes=readFileSync(new URL(split+'-'+seed+'.json.gz',evidence));
    assert.equal(info.source,trainingSource);
    assert.equal(info[split],createHash('sha256').update(bytes).digest('hex'));
    const records=JSON.parse(gunzipSync(bytes));
    assert.equal(records.length,rows.length);
    for (const [i,{text,values,diag}] of records.entries()) {
      const r=rows[i];
      assert.equal(r.text,text);
      if (diag) r.diagnostics[seed]=diag;
      for (const arm of arms) {
        assert(Number.isFinite(values[arm]));
        r.s[arm+'/'+seed]=values[arm];
      }
    }
  }
  return rows;
}
const cal=scores('cal'), cuts={}, cv={};
for (const r of cal) r.s.base=probabilities(base,await encode(r.text))[1];
for (const k of keys) {
  const proxy=cal.map(r=>({family:r.family,multi:r.multi,n:2,reasons:{},
    s:{base:r.s.base,role:r.s[k],binding:r.s[k],reason:r.s.base,rawHead:r.s.base}}));
  cuts[k]=tune(proxy).role.matched;
  cv[k]=folds(proxy).map(f=>({held:f.held,cut:f.cuts.role.matched,val:f.validation.role}));
}
write('calibration.json',{cuts,cv});
const fresh=scores('fresh'), hist=scores('hist');
// Supplement the locked history at analysis time only, before reading any scores for grouping.
const manual=readFileSync(new URL('./history-tags.txt',import.meta.url),'utf8').trim().split('\n');
const extra=new Map(manual.map(line=>{
  const [rel,multi,text]=line.split('|');
  return [text,{rel,multi:multi==='1',source:'review'}];
}));
for(const r of architecture.regression()) {
  if(['background','excluded'].includes(r.variant)) {
    extra.set(r.text,{multi:false,rel:r.variant==='excluded'?'exclude':'background',source:'variant'});
  }
}
let restored=0;
for(const r of hist) if(!r.rel) {
  const tag=extra.get(r.text);
  assert(tag,r.text);
  assert.equal(tag.multi,r.multi,r.text);
  r.rel=tag.rel;
  r.annotation=tag.source;
  restored++;
}
assert.equal(restored,366);
for (const r of [...fresh,...hist]) {
  const whole=await encode(r.text);
  r.s.base=probabilities(base,whole)[1];
  const actions=new Set(Object.entries(r.s).flatMap(([k,p])=>[p>=.5,p>=(cuts[k]?.t??.5)]));
  // A held-out calibration fold may need an action absent at both main thresholds.
  if (['controlled','free'].includes(r.panel)) {
    for (const k of keys) for (const fold of cv[k]) actions.add(r.s[k]>=fold.cut.t);
  }
  r.gates={};
  for (const stop of actions) r.gates[stop]=await gate(stop,r.text,whole,downstream);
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
    auc:auc(rows,k),default:stats(rows,k,.5),matched:stats(rows,k,cuts[k]?.t??.5)
  }]));
}
const group=(rows,fn,metric)=>Object.fromEntries([...Map.groupBy(rows,fn)].map(([name,rs])=>[name,metric(rs)]));
function pairing(rows,k,t) {
  const o={};
  for (const family of Map.groupBy(rows,r=>r.family).values()) {
    for (const anchor of family.filter(r=>!r.multi)) {
      for (const r of family.filter(r=>r.multi)) {
        if (r.variant!==anchor.variant) continue;
        const pair=o[anchor.rel+'-'+r.rel]??={total:0,correct:0};
        pair.total++;
        pair.correct+=Number(anchor.s[k]<t && r.s[k]>=t);
      }
    }
  }
  return o;
}
const result={
  source:process.env.GITHUB_SHA,trainingSource,fresh:count(fresh),hist:count(hist),
  panel:group(fresh,r=>r.panel,count),
  pairs:Object.fromEntries(['base',...keys].map(k=>[k,[pairing(fresh,k,.5),pairing(fresh,k,cuts[k]?.t??.5)]])),

  transfer:Object.fromEntries(keys.map(k=>[k,cv[k].map(f=>({t:f.cut.t,...stats(fresh,k,f.cut.t)}))]))
};
write('metrics.json',result);
const details={probe:scores('probe'),
  topic:group(fresh,r=>r.topic,count),relation:group(fresh,r=>r.rel,count),
  history:group(hist,r=>r.panel,count),
  historyRelation:group(hist,r=>r.rel??'unknown',count),
  structure:group(fresh,r=>Math.min(2,r.text.replace(/[？。！]+$/u,'').match(/[，。！？、；]+/gu)?.length??0),count),
  fresh,hist,cal,plans
};
const focus=['base',...keys];
const summary={};
for (const slice of ['topic','relation','structure','history','historyRelation']) {
  summary[slice]={};
  for (const [label,values] of Object.entries(details[slice])) {
    summary[slice][label]=Object.fromEntries(focus.map(k=>[k,values[k]]));
  }
}
write('groups.json',summary);
writeFileSync('out/decisions.json.gz',gzipSync(JSON.stringify(details)));
console.log('All stops verified',fresh.length,hist.length);
