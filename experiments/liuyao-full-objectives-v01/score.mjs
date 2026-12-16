import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {manifest,panels,wholeVectors,file,digest,seeds,logit,sigmoid} from './shared.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';

import {tune,folds} from '../liuyao-binding-reliability-v01/reliability.mjs';


const write=(name,data)=>writeFileSync('out/'+name,JSON.stringify(data));
const heads={};
const first=JSON.parse(file('train-103.json'));
const trainingSource=first.source;
for(const seed of seeds) {
  const info=JSON.parse(file('train-'+seed+'.json'));
  assert.equal(info.snapshot,manifest.sha256);
  assert.equal(info.panels,manifest.panels);
  assert.equal(info.source,trainingSource);
  assert.equal(info.run,first.run);
  assert.deepEqual(info.configs,first.configs);
  const bytes=file('heads-'+seed+'.json.gz');
  assert.equal(info.heads,digest(bytes));
  const saved=JSON.parse(gunzipSync(bytes));
  for(const arm of first.arms) heads[arm+'/'+seed]=saved[arm];
}
const keys=Object.keys(heads);
const base=countHead();
async function encode(text) {
  assert(wholeVectors.has(text),text);
  return wholeVectors.get(text);
}
const router=lockedRouting(encode);
const downstream={locate:router.locate,route:async(t,v)=>router.expanded(await encode(t),v)};

function predict(vector) {
  const s={base:probabilities(base,vector)[1]};
  for(const k of keys) s[k]=sigmoid(logit(heads[k],vector));
  assert(Object.values(s).every(Number.isFinite));
  return s;
}
function scores(split) {
  for(const r of panels[split]) {
    const v=wholeVectors.get(r.text);
    r.s=predict(v);
    assert.deepEqual(r.s,predict(v));
  }
  return panels[split];
}
const cal=scores('cal'), cuts={}, cv={}, budgets={};
for (const k of keys) {
  const proxy=cal.map(r=>({family:r.family,multi:r.multi,n:2,reasons:{},
    s:{base:r.s.base,role:r.s[k],binding:r.s[k],reason:r.s.base,rawHead:r.s.base}}));
  budgets[k]=tune(proxy).role;
  cuts[k]=budgets[k].matched;
  cv[k]=folds(proxy).map(f=>({held:f.held,cut:f.cuts.role.matched,val:f.validation.role}));
}
write('calibration.json',{cuts,cv,budgets,trainingSource});
const fresh=scores('test'),prose=scores('prose'),hist=scores('hist'),dev=scores('dev');
const all=[...fresh,...prose];
for(const r of [...all,...hist]) {
  const whole=await encode(r.text);
  const actions=new Set([r.s.base>=.5]);
  for(const k of keys) {
    actions.add(r.s[k]>=.5);
    for(const cut of Object.values(budgets[k])) actions.add(r.s[k]>=cut.t);
    if(r.panel==='test'||r.panel==='prose') for(const fold of cv[k]) actions.add(r.s[k]>=fold.cut.t);
  }
  r.gates={};
  for(const stop of actions) r.gates[stop]=await gate(stop,r.text,whole,downstream);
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
        const pair=o[anchor.rel+'-'+r.rel]??={total:0,correct:0,ordered:0};
        pair.total++;
        pair.ordered+=Number(anchor.s[k]<r.s[k]);
        pair.correct+=Number(anchor.s[k]<t && r.s[k]>=t);
      }
    }
  }
  return o;
}
const result={
  source:process.env.GITHUB_SHA,trainingSource,
  devAuc:Object.fromEntries(['base',...keys].map(k=>[k,auc(dev,k)])),
  research:Object.fromEntries(keys.map(k=>[k,['ten','twenty'].map(name=>{
    const t=budgets[k][name].t;
    return {t,fresh:stats(fresh,k,t),prose:stats(prose,k,t),hist:stats(hist,k,t),pairs:pairing(fresh,k,t)};
  })])),
  fresh:count(fresh),hist:count(hist),
  panel:group(all,r=>r.panel,count),
  pairs:Object.fromEntries(['base',...keys].map(k=>[k,[pairing(fresh,k,.5),pairing(fresh,k,cuts[k]?.t??.5)]])),

  transfer:Object.fromEntries(keys.map(k=>[k,cv[k].map(f=>({t:f.cut.t,...stats(fresh,k,f.cut.t),prose:stats(prose,k,f.cut.t)}))]))
};
write('metrics.json',result);
const groups={
  topic:group(fresh,r=>r.topic,count),relation:group(fresh,r=>r.rel,count),
  proseTopic:group(prose,r=>r.topic,count),proseRelation:group(prose,r=>r.rel,count),
  history:group(hist,r=>r.panel,count),historyRelation:group(hist,r=>r.rel??'unknown',count),
  structure:group(fresh,r=>Math.min(2,r.text.match(/[，。！？、；]+/gu)?.length??0),count),
  length:group(fresh,r=>[12,20,30].filter(l=>r.text.length>l).length,count)
};
write('groups.json',groups);
writeFileSync('out/decisions.json.gz',gzipSync(JSON.stringify({dev,cal,fresh,prose,hist})));
console.log('Repeated scores and gate assertions passed',fresh.length,prose.length,hist.length);
