import assert from 'node:assert/strict';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { paths, predictBatch, filter, source, table, file, tsv } from './design.mjs';
import { external, windowOf, development, scores, compare, seen } from './audit.mjs';

const frame = table('frame.tsv'), review = table('review.tsv');
assert.equal(frame.length,117);
assert.deepEqual(filter(frame),frame);
assert.deepEqual(frame.filter(r=>r.reason!=='-').map(r=>r.id),
    [2,10,13,20,22,23,55,60,70,76,77,78,79,80,81,100,101,104,105,113,116]);
const batch = predictBatch(frame);
for (const [k,rows] of Object.entries(batch)) assert.equal(tsv(rows),file(k+'.tsv'));
const all = [...batch.A,...batch.W];
assert.deepEqual(review.map(t=>t.id),[...new Set(all.map(r=>r.id))].sort((a,b)=>a-b));
for (const t of review) {
    assert.equal(t.未断路径,all.filter(r=>r.id===t.id).map(r=>r.edge).join('/'));
    assert.equal(t.处理,t.id<=50?'保留':t.id>=107?'尾段':'隔离');
}
const sets = external();
assert.deepEqual(Object.values(sets).map(v=>v.length),[15,8,9,86,30,40]);
assert.equal(new Set(sets.A前段.map(t=>t.id)).size,20);
assert.equal(scores(sets.W前段).相对.D,0);
assert.equal(scores(sets.W前段).去生源.D,6);
assert.deepEqual(['多处','本柱重根位','时支木'].map(k=>sets.W前段.filter(t=>t.predictions[k]!==t.predictions.本柱).length),[1,0,4]);
assert.equal(sets.A前段.filter(t=>t.predictions.相邻!==t.predictions.施有).length,15);
for (const rows of Object.values(sets)) for (const s of Object.values(scores(rows))) {
    assert.deepEqual([s.L,s.d,s.c],[0,0,0]);
    assert.equal(s.buckets.flat().length,0);
}
assert.equal(compare(sets.A前段,'相邻','邻且有').net,null);
const idx = seen();
assert.equal(idx.size,766);
for (const t of [...frame,...table('additional.tsv')]) assert.ok(idx.get(t.chart??t.四柱).has('R68/'+t.id));

const records = table('development.tsv'), controls = table('controls.tsv');
assert.deepEqual([records.length,controls.length],[80,21]);
for (const t of records) {
    assert.equal(windowOf(t.四柱),t.结构);
    for (const v of [t.前段,t.后段]) assert.ok(['+','-','宽能','宽否','?'].includes(v));
}
const {edges,pairs} = development(), wide = development(true);
assert.equal(edges.length,125);
assert.deepEqual(pairs.filter(t=>t.second.action==='制伤' && t.second.verdict!==null)
    .map(t=>[t.first.id,t.first.verdict,t.second.verdict]),[
    [2606,null,true],[2790,null,true],[2898,null,true],[3848,null,false],[8661,null,true],[11155,null,false]
]);
assert.deepEqual(pairs.filter(t=>t.first.verdict!==null && t.second.verdict!==null).map(t=>t.first.id),[7693]);
assert.deepEqual(wide.pairs.filter(t=>t.first.verdict!==null && t.second.verdict!==null).map(t=>t.first.id),[2952,7693,1890]);
const narrow = scores(edges), broad = scores(wide.edges);
assert.deepEqual(Object.values(narrow).map(t=>t.c),[5,5,8,8,8,4,8,10]);
assert.deepEqual([narrow.邻且有.L,narrow.邻且有.families,narrow.邻且有.allRight],[10,9,9]);
assert.deepEqual([broad.邻且有.L,broad.邻且有.c,broad.邻且有.allRight],[19,15,13]);
assert.deepEqual(compare(edges,'相邻','邻且有').bins[3],['9665/月辛→日癸','9685/时辛→日壬']);
assert.deepEqual(compare(edges,'施有','邻且有').bins[3],['6526/时庚→年癸','12647/时庚→年癸']);
assert.deepEqual(compare(wide.edges,'施有','邻且有').bins[1],['7567/时癸→月甲','8791/时丁→月戊']);
assert.equal(compare(wide.edges,'施有','邻且有').net,0);
assert.deepEqual(edges.filter(t=>t.id===12667 && t.edge==='年壬→月甲').map(t=>[t.predictions.邻且有,t.verdict]),[[true,true]]);
const negative = controls.find(t=>t.id===8761 && t.状态==='否');
assert.equal(paths(negative.四柱).find(t=>t.edge===negative.施者+'→'+negative.受者).邻且有,true);
assert.equal(controls.filter(t=>t.id===8661 && t.状态==='否').length,2);
assert.equal(paths(controls.find(t=>t.id===6184).四柱).some(t=>t.edge.startsWith('年丙')),false);
assert.equal(controls.find(t=>t.id===6526).状态,'可用');
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    const selected = blocks.filter(r=>windowOf(r.chart));
    assert.deepEqual(selected.map(t=>t.number).sort((a,b)=>a-b),records.map(t=>t.id).sort((a,b)=>a-b));
    for (const t of [...records,...controls]) {
        const r = blocks.find(r=>r.number===t.id);
        assert.equal(r.chart,t.四柱);
        if (t.篇) assert.equal(r.chapter,t.篇);
        assert.ok(r.passage.includes(t.原文锚点??t.锚点),String(t.id));
    }
}
if (process.argv[3]) {
    const book = source(process.argv[3]);
    assert.deepEqual(filter(book.entries),frame);
    for (const t of review) assert.ok(book.comment(t.id).includes(t.核对锚点),String(t.id));
    for (const t of table('additional.tsv')) assert.ok(book.comment(t.id).includes(t.四柱.replaceAll('|','、')));
}
console.log('R68: 117 entries, 101 frozen questions, 0 strict external labels, 125 development paths.');
