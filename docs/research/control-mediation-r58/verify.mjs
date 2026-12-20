import assert from 'node:assert/strict';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../food-control-r57/graph.mjs';
import { inventory } from '../food-control-r57/screen.mjs';
import { screen, triple } from './screen.mjs';
import { build, review, compare, visible, seen, readings } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const nodes = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R58-' + id];
const find = (id,verb) => get(id).claims.filter(c => c[2] === verb).map(c => c.slice(0,5));
const states = (id,verb) => find(id,verb).map(c => c[4]);
assert.equal(Object.keys(graph.charts).length,248);
assert.equal(rows.length,52);
assert.equal(cases.length,45);
assert.equal(new Set(cases.map(r => r.chart)).size,39);
assert.equal(rows.flatMap(r => r.claims).length,161);
assert.equal(compare(graph).length,6);
assert.equal(seen.length,115);
assert.equal(new Set(seen.map(r => r.四柱)).size,103);
const ren = seen.filter(r => r.来源 === 'ren');
assert.deepEqual(['三透','词','承载对照','同造回查'].map(tag => ren.filter(r => r.入口.includes(tag)).length),[9,56,2,2]);
assert.equal(ren.length,65);
for (const domain of ['charts','statements']) {
    for (const [key,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,group] of Object.entries(graph[domain]))
        for (const ref of links(group)) assert.ok(group[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const group = nodes(r.id), refs = group['R58-' + r.id].refs, e = group[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.quote && e.locator);
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.来源 === r.source.split('-')[0] && s.记录 === r.id));
    else assert.ok(!Object.values(group).some(n => n.kind === 'participant'));
    if (refs.prior) assert.equal(group[refs.prior].kind,'control-review');
    for (const key of refs.claims) {
        assert.equal(group[key].refs.evidence,e.id);
        assert.ok(group[key].quote && group[key].state && group[key].action);
    }
}
for (const s of seen.filter(s => s.记录 !== '外筛')) assert.equal(get(s.记录).chart,s.四柱);
for (const s of ren) assert.equal(triple(s.四柱),s.入口.includes('三透'));
const surface = visible(graph);
assert.deepEqual(surface.map(t => t.id).sort(),ren.filter(s => s.入口.includes('三透')).map(s => s.记录).sort());
assert.equal(surface.filter(t => t.control.length === 0).length,6);
assert.equal(surface.flatMap(t => t.capacity).length,0);
assert.deepEqual(states('R2898','制煞'),['紧制','无力']);
assert.deepEqual(states('R4054','制煞'),['初说','不宜']);
assert.deepEqual(states('R12743','制煞'),['不能']);
assert.deepEqual(find('R6112','制化'),[['壬午运','运','制化','年庚','明言']]);
assert.equal(inventory(get('R6112').chart)['年庚'],'偏印');

// A negative, a recommendation, an absent judgment and an alternative stage must remain distinct.
assert.deepEqual(states('R2180','制煞'),['有功']);
assert.equal(find('R2180','引通')[0][0],'子运');
assert.deepEqual(states('R2810','化印'),['半化']);
assert.equal(nodes('R2810')['R58-R2810-c0'].refs.to,'R58-R2810-原局-煞');
assert.deepEqual(states('R2878','化'),['文脉']);
assert.deepEqual(states('R8257','化煞'),[]);
assert.deepEqual(states('R3106','化印'),[]);
assert.deepEqual(states('R4688','化煞'),['可通']);
assert.deepEqual(states('R6164','制煞'),['假设','未能']);
assert.deepEqual(states('R9625','受生'),['不受']);
assert.deepEqual(find('R8721','制').map(c => c[3]),['月辰','时戊']);
assert.deepEqual(states('S','承当'),['不能']);
assert.equal(cases.flatMap(r => find(r.id,'承当')).length,0);
assert.deepEqual(cases.flatMap(r => find(r.id,'胜任')).map(c => c[3]),['财官','财官','财官']);
assert.deepEqual(states('XB','身势'),['弱']);
assert.deepEqual(states('XB','制煞'),['太过']);
assert.deepEqual(states('R5298','身势'),[]);
assert.deepEqual(states('TS','化煞'),[]);
assert.equal(nodes('TX')['R58-TX-c1'].refs.to,'s3');
assert.equal(nodes('TX')['R58-TX-c2'].refs.to,'s0');
assert.deepEqual(states('HF','出现'),['缺']);
assert.deepEqual(states('HX','破印'),['不破','假设']);
assert.deepEqual(states('I','化煞'),[]);
assert.deepEqual(states('CF','夺食'),['不能用']);
assert.deepEqual(states('CK','夺食'),[]);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    assert.equal(blocks.filter(r => triple(r.chart,true)).length,211);
    const filtered = screen(blocks);
    assert.deepEqual(filtered.map(b => [b.number,b.chart,b.tags]),
        ren.filter(s => s.入口 !== '同造回查').map(s => [+s.定位,s.四柱,s.入口]));
    for (const r of cases.filter(r => r.source === 'ren')) {
        const block = blocks.find(b => b.chapter + '@' + b.number === r.locator);
        assert.equal(block.chart,r.chart);
        for (const c of r.claims) assert.ok(block.passage.includes(c[5]),r.id + ': ' + c[5]);
    }
}
console.log('R58: 39 charts, 52 readings, 161 claims, 6 same-chart comparisons, 9 visible triples.');
