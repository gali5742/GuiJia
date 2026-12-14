import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
import {authored} from '../liuyao-equivalence-v01/data.mjs';
import {automatic} from '../liuyao-equivalence-v01/merge.mjs';
import {tokenEncoder} from '../liuyao-outcome-supervision-v01/tokens.mjs';

const read = path => JSON.parse(gunzipSync(readFileSync(new URL(path,import.meta.url))));
const {selector} = read('../liuyao-binding-reliability-v01/outputs/weights.json.gz');
const {metric} = read('../liuyao-equivalence-v01/outputs/weights.json.gz');
const archive = read('../liuyao-equivalence-v01/outputs/predictions.json.gz');
const enc = await tokenEncoder();
const oral = JSON.parse(readFileSync(new URL('../liuyao-composition-v01/diagnostics/revealed-oral.json',import.meta.url)));
const binding = panel('evaluation').map(r => r.marks ? r : oral.find(x => x.id === r.id));
const latest = authored('evaluation').filter(r => r.marks);
assert.equal(binding.length,900);
assert.equal(latest.length,90);

function top(tokens,w) {
  return tokens.map((v,i) => ({i,s:v.reduce((s,x,j)=>s+x*w[j],0)}))
    .sort((a,b)=>b.s-a.s).slice(0,4).map(x=>x.i);
}

// One prediction may cover at most one gold mention or semantic identity.
function match(predictions,targets) {
  const assigned = new Map();
  function visit(i,seen) {
    for (const [j,accept] of targets.entries()) {
      if (seen.has(j) || !accept(predictions[i])) continue;
      seen.add(j);
      if (!assigned.has(j) || visit(assigned.get(j),seen)) {
        assigned.set(j,i);
        return true;
      }
    }
    return false;
  }
  predictions.forEach((_,i)=>visit(i,new Set()));
  return {hits:assigned.size,pred:predictions.length,gold:targets.length,full:assigned.size===targets.length};
}

function measure(row,masks,{objects,results,all,first,kept},strict) {
  const includes = (i,t) => strict ? masks[i].lastIndexOf(1)===t : masks[i][t]===1;
  const spans = k => row.marks.flatMap((m,i)=>m.k===k ? [t=>includes(i,t)] : []);
  const ends = axis => [...new Set(row.links.map(pair=>pair[axis]))].map(i=>t=>includes(i,t));
  const edges = row.links.map(([a,b])=> ([x,y])=>includes(a,x) && includes(b,y));
  const ids = Map.groupBy(row.links,([a,b])=>row.marks[a].key+':'+row.marks[b].key);
  const goals = [...ids.values()].map(group=>([x,y])=>group.some(([i,j])=>includes(i,x)&&includes(j,y)));
  return {object:match(objects,spans('object')),result:match(results,spans('result')),
    requestedObject:match(objects,ends(0)),requestedResult:match(results,ends(1)),
    all:match(all,edges),first:match(first,edges),kept:match(kept,edges),
    uniqueBefore:match(first,goals),uniqueAfter:match(kept,goals)};
}
function summarize(rows,mode) {
  const stats = {};
  for (const name of Object.keys(rows[0][mode])) {
    const total = k=>rows.reduce((s,r)=>s+Number(r[mode][name][k]),0);
    const hits=total('hits'), gold=total('gold'), pred=total('pred');
    stats[name]={hits,gold,pred,full:total('full'),precision:hits/pred,recall:hits/gold,f1:2*hits/(pred+gold)};
  }
  const losses={missingObject:0,missingResult:0,missingBoth:0,pair:0,rank:0,complete:0,wrongMerge:0};
  for (const row of rows) {
    const x=row[mode];
    if (!x.requestedObject.full && !x.requestedResult.full) losses.missingBoth++;
    else if (!x.requestedObject.full) losses.missingObject++;
    else if (!x.requestedResult.full) losses.missingResult++;
    else if (!x.all.full) losses.pair++;
    else if (!x.first.full) losses.rank++;
    else losses.complete++;
    if (x.uniqueBefore.full && !x.uniqueAfter.full) losses.wrongMerge++;
  }
  return {n:rows.length,stats,losses};
}
const results = {source:process.env.GITHUB_SHA}, details=[];
for (const [key,rows] of Object.entries({latest,binding})) {
  const scores=[];
  for (const row of rows) {
    const tokens=await enc.tokens(row.text);
    const masks=row.marks.map(m=>enc.mask({text:row.text,marks:[[m.start,m.end]]}));
    const objects=top(tokens,selector.object),results=top(tokens,selector.result);
    const all=objects.flatMap(i=>results.filter(j=>i!==j).map(j=>[i,j]));
    const {pred,kept}=automatic(selector,metric,tokens);
    const saved=(key==='latest'?archive.fresh:archive.hist).find(r=>r.id===row.id && r.text===row.text);
    const pair=e=>e.split('/').map(Number);
    const candidates={objects,results,all,first:pred.map(pair),kept:kept.map(pair)};
    assert(pred.every(e=>all.some(a=>a.join('/')===e)));
    const data={id:row.id,rel:row.rel,multi:row.multi,exactReplay:JSON.stringify([pred,kept])===JSON.stringify([saved.pred,saved.kept])};
    for (const mode of ['strict','span']) data[mode]=measure(row,masks,candidates,mode==='strict');
    scores.push(data);
    details.push({...data,candidates});
  }
  results[key]={replayed:scores.filter(r=>r.exactReplay).length,strict:summarize(scores,'strict'),span:summarize(scores,'span'),
    relations:Object.fromEntries([...Map.groupBy(scores,r=>r.rel)].map(([k,rs])=>[k,summarize(rs,'span')]))};
}
writeFileSync('out/audit.json',JSON.stringify(results));
writeFileSync('out/candidates.json.gz',gzipSync(JSON.stringify(details)));
