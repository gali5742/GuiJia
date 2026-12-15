import assert from 'node:assert/strict';

const pairKey=(a,b)=>Math.min(a,b)+'/'+Math.max(a,b);
const confidence=e=>Math.min(e.role,e.s);
const nearby=(a,b)=>a.edge.every((x,i)=>Math.abs(x-b.edge[i])<=1);

// A proximity rule only proposes mention duplicates. Keep its mistakes measurable.
export function mentions(edges) {
  const kept=[];
  for (const item of [...edges].sort((a,b)=>confidence(b)-confidence(a)||a.i-b.i)) {
    if (!kept.some(e=>nearby(e,item))) kept.push(item);
  }
  return kept;
}
export function readSet(g,collapse=true) {
  const edges=collapse?mentions(g.edges):g.edges;
  const eq=new Map(g.pairs.map(({a,b,ids})=>[pairKey(a.i,b.i),ids[3]]));
  const same=(i,j)=>i===j || eq.get(pairKey(i,j))>.5;
  const valid=edges.filter(e=>confidence(e)>=.5).map(e=>e.i);
  // A split under complete linkage exists iff some active pair disagrees.
  let score=0;
  for(const [i,a] of edges.entries()) for(const b of edges.slice(i+1)) {
    score=Math.max(score,Math.min(confidence(a),confidence(b),1-eq.get(pairKey(a.i,b.i))));
  }
  const complete=[],connected=[];
  let conflicts=0;
  for(const i of valid) {
    const group=complete.find(bucket=>bucket.every(j=>same(i,j)));
    if(group) group.push(i);
    else complete.push([i]);
    const joined=[i];
    for(let j=connected.length-1;j>=0;j--) {
      if(connected[j].some(x=>same(i,x))) joined.push(...connected.splice(j,1)[0]);
    }
    connected.push(joined);
  }
  for(const [i,a] of valid.entries()) for(let j=i+1;j<valid.length;j++) {
    const b=valid[j];
    for(const c of valid.slice(j+1)) {
      if([same(a,b),same(b,c),same(a,c)].filter(Boolean).length===2) conflicts++;
    }
  }
  assert(Number.isFinite(score));
  assert.equal(score>=.5,complete.length>1);
  return {score,mentions:edges.map(e=>e.i),valid,complete,connected,conflicts};
}
function check() {
  const edges=[0,1,2,3].map(i=>({i,edge:[i*3,i*3+1],role:i===3?.1:1,s:1}));
  const pairs=[];
  for(const a of edges) for(const b of edges.slice(a.i+1)) {
    pairs.push({a,b,ids:[1,1,1,b.i-a.i===1?.95:.05]});
  }
  const conflict=readSet({edges,pairs});
  assert.deepEqual(conflict.valid,[0,1,2]);
  assert.deepEqual([conflict.conflicts,conflict.connected.length,conflict.complete.length],[1,1,2]);
  for(const p of pairs) p.ids[3]=1;
  assert.equal(readSet({edges,pairs}).complete.length,1);
  for(const p of pairs) p.ids[3]=0;
  assert.equal(readSet({edges,pairs}).complete.length,3);
  edges[1].edge=[1,2];
  assert.equal(readSet({edges,pairs}).complete.length,2);
  for(const e of edges) e.role=0;
  assert.equal(readSet({edges,pairs}).complete.length,0);
}
check();
