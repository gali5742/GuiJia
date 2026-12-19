import assert from 'node:assert/strict';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../period-transitions-r55/graph.mjs';
import { screen } from './screen.mjs';
import { build, review, interventions, validateLink, seen, readings } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const group = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R56-' + id];
const claim = (id,i) => group(id)['R56-' + id + '-c' + i];

assert.equal(Object.keys(graph.charts).length,197);
assert.equal(rows.length,31);
assert.equal(cases.length,23);
assert.equal(new Set(cases.map(r => r.chart)).size,19);
assert.equal(rows.flatMap(r => r.claims).length,87);
assert.equal(rows.flatMap(r => r.links).length,44);
assert.equal(seen.length,98);
assert.equal(new Set(seen.map(r => r.四柱)).size,87);
const ren = seen.filter(r => r.来源 === 'ren');
assert.equal(ren.length,55);
for (const domain of ['charts','statements']) {
    for (const [key,nodes] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(nodes)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,nodes] of Object.entries(graph[domain]))
        for (const ref of links(nodes)) assert.ok(nodes[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const nodes = group(r.id), refs = nodes['R56-' + r.id].refs, e = nodes[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.quote && e.locator);
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.处置.split(',').includes(r.id)));
    else assert.ok(!Object.values(nodes).some(n => n.kind === 'participant'));
    for (const k of [...refs.claims,...refs.links]) assert.equal(nodes[k].refs.evidence,e.id);
    for (const key of refs.links) {
        const link = nodes[key];
        validateLink(nodes[link.refs.first],link.role,nodes[link.refs.second]);
    }
}
for (const s of seen.filter(s => s.处置 !== '外筛'))
    for (const id of s.处置.split(',')) assert.equal(get(id).chart,s.四柱);

const matches = interventions(graph);
assert.equal(matches.length,19);
const restraint = matches.filter(m => m.role === '制干预者');
assert.equal(restraint.length,14);
assert.equal(restraint.filter(m => m.scope === '命例').length,9);
assert.deepEqual(restraint.filter(m => m.response[4] === '不能').map(m => m.id).sort(),
    ['R11155','R3848','R9445']);
assert.deepEqual(matches.filter(m => m.id === 'R11155').map(m => m.role),['制干预者','助干预者']);
assert.equal(get('R11703').result,'原路后态未明');
assert.equal(claim('R11703',0).refs.from,'b2');
assert.equal(group('R11703')[claim('R11703',0).refs.to].wording,'木');
assert.equal(claim('R11703',3).refs.to,'b1');
assert.deepEqual(get('R11703').claims.filter(c => c[2] === '生').map(c => c[4]),['不能']);
assert.equal(claim('R6236',0).refs.to,'s0');
assert.equal(claim('R6236',2).refs.to,'s3');
assert.throws(() => validateLink(claim('R6236',2),'同路对读',claim('R6236',0)),/Mismatched/);
assert.throws(() => validateLink(claim('R11703',1),'制干预者',claim('R11703',3)),/Mismatched/);
assert.throws(() => validateLink(claim('ZX',1),'制干预者',claim('ZS',0)),/Mixed/);
assert.deepEqual(cases.filter(r => r.chart === get('ZS').chart).map(r => r.id).sort(),['ZL','ZS','ZX','ZX2']);
assert.equal(get('S25').scope,'论法');
assert.equal(get('Y88').scope,'转引');
assert.equal(get('W51').result,'评价转回');
assert.deepEqual(rows.filter(r => r.links.some(l => l[1] === '同路对读')).map(r => r.scope).sort(),
    ['设例','改设'].sort());

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    const filtered = screen(blocks);
    assert.deepEqual(filtered.map(b => [b.number,b.chart]),ren.map(r => [+r.定位,r.四柱]));
    for (const r of cases.filter(r => r.book === 'ren')) {
        const block = filtered.find(b => b.chapter + '@' + b.number === r.locator);
        assert.equal(block.chart,r.chart);
        for (const c of r.claims) assert.ok(block.passage.includes(c[5]),r.id + ': ' + c[5]);
    }
}
console.log('R56: 19 charts, 31 readings, 87 claims, 44 comparisons, 19 annotated responses.');
