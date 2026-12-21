import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {deserialize} from 'node:v8';
import {gzipSync,gunzipSync} from 'node:zlib';
import {file,previous,sigmoid,logit,seeds} from '../liuyao-role-joint-v01/shared.mjs';
import {lockedRouting,gate} from '../liuyao-full-question-contrast-v01/baseline.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';

const rows=JSON.parse(readFileSync('out/intermediate.json'));
const cal=JSON.parse(file('calibration.json'));
const whole=deserialize(gunzipSync(readFileSync('cache/out/whole.bin.gz')));
const encode=async t=>{assert(whole.has(t));return whole.get(t);};
const router=lockedRouting(encode);
const downstream={locate:router.locate,route:async(t,v)=>router.expanded(await encode(t),v)};
const old=JSON.parse(gunzipSync(file('decisions.json.gz'))).fresh;
const base=countHead();
let gap=0,flips=0,n=0,stops=0,afterStop=0;
const thresholds={};
for(const seed of seeds){
  const key='TokenRole/'+seed;
  thresholds[seed]={base:.5,T0:cal.cuts['T0/'+seed].t,count:cal.cuts[key].t,
    matched:cal.dual.cuts[key].t,direct:cal.dual.cuts['direct-'+key].t};
}
for(const [i,r] of rows.entries()){
  const v=await encode(r.text);
  const actions=new Set();
  r.stop={};
  for(const seed of seeds){
    const s=r.scores[seed],t=thresholds[seed];
    s.base=probabilities(base,v)[1];
    s.T0=sigmoid(logit(previous['T0/'+seed],v));
    s.matched=s.count;
    r.stop[seed]={};
    for(const [k,p] of Object.entries(s)){
      assert(Number.isFinite(p)&&p>=0&&p<=1);
      const cut=t[k]??t.direct;
      const stop=p>=cut;
      if(r.group==='test'&&['base','T0','count'].includes(k)){
        assert.equal(r.text,old[i].text);
        const prior=old[i].s[k==='base'?k:(k==='count'?'TokenRole':k)+'/'+seed];
        assert(Number.isFinite(prior));
        gap=Math.max(gap,Math.abs(p-prior));
        flips+=Number(stop!==(prior>=cut));
        n++;
      }
      r.stop[seed][k]=Number(stop);
      actions.add(stop);
    }
  }
  r.routes={};
  for(const stop of actions){
    const g=await gate(stop,r.text,v,downstream);
    if(stop){stops++;afterStop+=g.locateCalls+g.routeCalls;assert.equal(g.route,null);}
    r.routes[Number(stop)]=Number(g.route!=null);
  }
  // Omit raw text, including all source turns, from the exported diagnostic.
  delete r.text;
  delete r.slots;
}
assert(n===640*9&&gap<2e-5&&flips===0&&stops>0&&afterStop===0);
const check={source:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,n,gap,flips,stops,afterStop,thresholds};
console.log(check);
writeFileSync('proof/replay.json',JSON.stringify(check));
writeFileSync('proof/transfer.json.gz',gzipSync(JSON.stringify(rows)));
