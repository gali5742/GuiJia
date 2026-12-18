import assert from 'node:assert/strict';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as priorBuild } from '../combinations-clashes-r53/graph.mjs';
import { shapes, screen } from './screen.mjs';
import { build, candidates, readings, review, seen } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(priorBuild());
const rows = review(graph);
const byId = id => rows.find(r => r.id === id);
assert.equal(Object.keys(graph.charts).length,167);
assert.equal(rows.length,35);
assert.equal(rows.filter(r => r.chart).length,30);
assert.equal(rows.flatMap(r => r.claims).length,60);
for (const domain of ['charts','statements']) {
    for (const [key,nodes] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(nodes)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,nodes] of Object.entries(graph[domain]))
        for (const link of links(nodes)) assert.ok(nodes[link.to],key + '/' + link.to);
}
for (const r of readings) {
    assert.deepEqual(byId(r.id),r);
    const id = 'R54-' + r.id;
    const nodes = r.chart ? graph.charts[r.chart] : graph.statements[id];
    const refs = nodes[id].refs, e = nodes[refs.evidence];
    assert.equal(e.independentEligible,false);
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.ok(e.voice && e.url && e.edition && e.quote && e.locator);
    for (const key of refs.claims) assert.equal(nodes[key].refs.evidence,e.id);
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.处置 === r.id));
    else assert.ok(!Object.values(nodes).some(n => n.kind === 'participant'));
}

assert.equal(seen.length,106);
assert.equal(new Set(seen.map(s => s.四柱)).size,102);
for (const s of seen.filter(s => s.处置 !== '外筛')) assert.equal(byId(s.处置).chart,s.四柱);
const ren = seen.filter(s => s.来源 === '任');
assert.equal(ren.length,60);
assert.equal(ren.filter(s => s.词筛 === '是').length,33);
const multi = ren.filter(s => +s.多组冲对数 > 0);
assert.equal(multi.length,27);
assert.equal(new Set(multi.map(s => s.四柱)).size,26);
assert.equal(multi.reduce((n,s) => n + Number(s.多组冲对数),0),33);
for (const s of ren) assert.equal(shapes(s.四柱).filter(x => x.groups.length >= 2).length,+s.多组冲对数);
assert.deepEqual(shapes('甲申|丙子|戊辰|庚午')[0].groups,[['三合全形','年申','月子','日辰']]);

const pairs = candidates(graph);
assert.equal(pairs.length,12);
assert.equal(new Set(pairs.map(p => p.chart)).size,8);
assert.equal(multi.filter(s => pairs.some(p => p.chart === s.四柱)).length,4);
assert.equal(pairs.flatMap(p => p.groups).length,24);
const attested = g => candidates(g).flatMap(p => p.groups.flatMap(t =>
    t.claims.map(word => [p.id,p.pair.join(''),t.members.join(''),word].join('/')))).sort();
assert.deepEqual(attested(graph),[
    'R53-R7849/月酉时卯/月酉日辰/解',
    'R53-X85/年子月午/日戌月午/可解',
    'R53-X87/年丑月未/月未日午/可解'
]);
// Removing the sole applicable claim cannot activate another group.
const partial = structuredClone(graph);
partial.charts['乙丑|癸未|甲午|甲子']['R53-X87'].refs.links.shift();
assert.deepEqual(attested(partial),attested(graph).filter(s => !s.includes('X87')));
assert.equal(candidates(partial).length,pairs.length);
assert.deepEqual(rows.filter(r => r.topic === '同向并列').map(r => r.id).sort(),['R2878','R5720','X16']);
assert.deepEqual(byId('X19').claims.map(c => c[0]),['甲年 癸酉 甲辰 丁卯','易以己年']);
assert.equal(byId('J167').topic,'择一设例');
assert.equal(byId('R5174').topic,'原用持续');
assert.equal(byId('F33').outcome,'他位仍行');
assert.deepEqual(byId('F29').claims[0].slice(3),['年辛']);
assert.deepEqual(byId('R8137').claims.slice(1).map(c => c.slice(3)),[['月戊','时戊'],['年戊']]);
assert.equal(byId('F30').outcome,'两说并存');

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    assert.deepEqual(screen(blocks).map(b => [b.number,b.chart,b.count,b.words]),
        ren.map(s => [+s.定位,s.四柱,+s.多组冲对数,s.词筛 === '是']));
    for (const r of rows.filter(r => r.source === 'ren')) {
        const block = blocks.find(b => r.locator === b.chapter + '@' + b.number);
        assert.equal(block.chart,r.chart);
        for (const quote of r.quotes) assert.ok(block.passage.includes(quote),r.id + ': ' + quote);
    }
}
console.log('R54: 35 reviews, 60 claims, 12 R53 multi-candidate pairs, 2 potential and 1 actual relief links.');
