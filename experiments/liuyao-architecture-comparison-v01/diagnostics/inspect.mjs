import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const dir='experiments/liuyao-architecture-comparison-v01/outputs/';
const {fresh}=JSON.parse(gunzipSync(readFileSync(dir+'predictions.json.gz')));
const slots=JSON.parse(readFileSync('experiments/liuyao-architecture-comparison-v01/result-slots.json'));
for(const r of fresh)assert(r.goals.every(k=>slots.evaluation[r.family][k]),r.id);
const rs=fresh.filter(r=>r.rel&&r.rel!=='context'&&r.n===2);
const conditional=rs.filter(r=>r.rel===r.predRel.conditional);
const suppressed=conditional.filter(r=>r.multi&&r.predRel.fixed==='context');
const switched=rs.filter(r=>r.predRel.conditional!==r.predRel.fixed);
const examples=suppressed.slice(0,3).map(r=>({id:r.id,text:r.text,rel:r.rel,q:r.relationScores,requestProduct:r.requestProduct,reason:r.predRel.fixed}));
const families=[...new Set(fresh.map(r=>r.family))];let seed=2941;
function boot(a,b){
 const group=families.map(f=>{const g=fresh.filter(r=>r.family===f);return [true,false].map(m=>g.filter(r=>r.multi===m).reduce((s,r)=>s+Number(!r.results[a].stop)-Number(!r.results[b].stop),0));});
 const miss=[],release=[];
 for(let t=0;t<5000;t++){let dm=0,dr=0;for(let i=0;i<families.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=Math.floor(seed/4294967296*families.length);dm+=group[j][0];dr+=group[j][1];}miss.push(dm/40);release.push(dr/60);}
 const ci=arr=>{arr.sort((a,b)=>a-b);return [arr[124],arr[4874]];};return {a,b,miss:ci(miss),release:ci(release)};
}
const pairs=[['reason','base'],['sumMatched','reason'],['rawHeadMatched','reason'],['mlpMatched','identityMatched'],['tokensMatched','mlpMatched'],['auxMatched','tokensMatched']];
const interval=pairs.map(([a,b])=>boot(a,b));
const simplePairs=Object.fromEntries(pairs.map(([a,b])=>[a+'/'+b,fresh.filter(r=>r.results[a].stop!==r.results[b].stop).length]));
const out={n:rs.length,conditionalCorrect:conditional.length,suppressed: suppressed.length,shiftedToContext:switched.filter(r=>r.predRel.fixed==='context').length,examples,interval,simplePairs};
writeFileSync('probe-results/decision-diagnostic.json',JSON.stringify(out,null,2));
console.log(JSON.stringify(out));