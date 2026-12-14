import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {makeEncoder} from '../liuyao-full-question-contrast-v01/data.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {tune,folds} from '../liuyao-binding-reliability-v01/reliability.mjs';

const seeds=[103,271,811];
const plans=JSON.parse(readFileSync('treatments.json'));
const read = name => JSON.parse(readFileSync(name));
const write = (file,x) => writeFileSync('out/'+file,JSON.stringify(x));
const evidence = new URL('./outputs/',import.meta.url);
const meta = new Map(seeds.map(seed=>[seed,read(new URL('train-'+seed+'.json',evidence))]));
const trainingSource = meta.get(103).source;
const keys=seeds.flatMap(seed=>Object.keys(plans).flatMap(p=>['frozen','rank8'].map(mode=>p+'/'+mode+'/'+seed)));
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
    r.identity={};
  }
  for (const seed of seeds) {
    const info=meta.get(seed);
    const bytes=readFileSync(new URL(split+'-'+seed+'.json.gz',evidence));
    assert.equal(info.source,trainingSource);
    assert.equal(info[split],createHash('sha256').update(bytes).digest('hex'));
    const values=JSON.parse(gunzipSync(bytes));
    for (const plan of Object.keys(plans)) for (const mode of ['frozen','rank8']) {
      const prefix=plan+'/'+mode, k=prefix+'/'+seed;
      const count=values['count/'+prefix], identities=values['identity/'+prefix];
      assert.equal(count.length,rows.length);
      for (const [i,row] of rows.entries()) {
        row.s[k]=count[i];
        assert(Number.isFinite(row.s[k]));
        if (row.labels) {
          assert(identities[i].length===4 && identities[i].every(Number.isFinite));
          row.identity[k]=identities[i];
        }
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
for (const r of [...fresh,...hist]) {
  const whole=await encode(r.text);
  r.s.base=probabilities(base,whole)[1];
  const actions=new Set(Object.entries(r.s).flatMap(([k,p])=>[p>=.5,p>=(cuts[k]?.t??.5)]));
  // A held-out calibration fold may need an action absent at both main thresholds.
  if (['paired','free','hard'].includes(r.panel)) {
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
function identity(rows) {
  return Object.fromEntries(Object.keys(rows[0].identity).map(k=>{
    const results=[];
    for (let j=0;j<5;j++) {
      let tp=0,tn=0,fp=0,fn=0;
      const action=[0,0,0,0];
      for (const r of rows) {
        const pred=j===4?r.identity[k].slice(0,3).every(p=>p>=.5):r.identity[k][j]>=.5;
        const label=!!r.labels[Math.min(3,j)];
        if (pred && label) tp++;
        if (!pred && !label) tn++;
        if (pred && !label) fp++;
        if (!pred && label) fn++;
        action[2*Number(pred!==label)+Number((r.s[k]>=.5)!==r.multi)]++;
      }
      const bacc=(tp+fn)*(tn+fp)?(tp/(tp+fn)+tn/(tn+fp))/2:null;
      results.push({tp,tn,fp,fn,bacc,correct:tp+tn,action});
    }
    return [k,results];
  }));
}
function pairing(rows,k,t) {
  const o={};
  for (const family of Map.groupBy(rows,r=>r.family).values()) {
    const anchor=family.find(r=>r.rel==='repeat');
    if (!anchor) continue;
    for (const r of family.filter(r=>['ref','out','event'].includes(r.rel))) {
      const pair=o[r.rel]??={total:0,correct:0};
      pair.total++;
      pair.correct+=Number(anchor.s[k]<t && r.s[k]>=t);
    }
  }
  return o;
}
const labeled=fresh.filter(r=>r.labels);
const mode=r=>{
  const [a,b,c,d]=r.spans.map(v=>v.join('/'));
  if (a===c || b===d) return 'shared';
  return r.text.slice(...r.spans[0])===r.text.slice(...r.spans[2])?'repeated':'different';
};
const result={
  source:process.env.GITHUB_SHA,trainingSource,fresh:count(fresh),hist:count(hist),
  panel:group(fresh,r=>r.panel,count),
  pairs:Object.fromEntries(['base',...keys].map(k=>[k,[pairing(fresh,k,.5),pairing(fresh,k,cuts[k]?.t??.5)]])),
  identity:identity(labeled),
  transfer:Object.fromEntries(keys.map(k=>[k,cv[k].map(f=>({t:f.cut.t,...stats(fresh,k,f.cut.t)}))]))
};
write('metrics.json',result);
const details={
  topic:group(fresh,r=>r.topic,count),relation:group(fresh,r=>r.rel,count),
  history:group(hist,r=>r.panel,count),
  structure:group(fresh,r=>Math.min(2,r.text.replace(/[？。！]+$/u,'').match(/[，。！？、；]+/gu)?.length??0),count),
  identityRel:group(labeled,r=>r.rel,identity),sharing:group(labeled,mode,identity),
  fresh,hist,cal,plans
};
writeFileSync('out/decisions.json.gz',gzipSync(JSON.stringify(details)));
console.log('All stops verified',fresh.length,hist.length);
