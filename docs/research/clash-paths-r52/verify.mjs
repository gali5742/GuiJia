import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { mediationGraph } from '../mediation-evidence-r51/graph.mjs';
import { clashGraph, oppositions, reviews, readings, seen, statements } from './graph.mjs';

const graph = structuredClone(clashGraph()), prior = structuredClone(mediationGraph());
const rows = reviews(graph), get = id => rows.find(r => r.id === 'R52-' + id);
assert.equal(rows.length,30);
assert.equal(new Set(rows.map(r => r.chart)).size,25);
assert.equal(new Set(rows.map(r => r.id)).size,readings.length);
assert.equal(seen.length,171);
assert.equal(new Set(seen.map(r => r.四柱)).size,171);
assert.equal(seen.filter(s => s.字面命中.includes('冲')).length,119);
assert.equal(seen.filter(s => s.字面命中.includes('刑')).length,74);
assert.equal(seen.filter(s => oppositions(s.四柱).length).length,95);
assert.deepEqual(oppositions('甲寅|戊辰|丙寅|丙申'),[['年寅','时申'],['日寅','时申']]);
assert.deepEqual(oppositions('甲子|乙丑|丙寅|丁卯'),[]);
for (const domain of ['charts','statements']) {
    for (const [key,old] of Object.entries(prior[domain]))
        for (const [id,n] of Object.entries(old)) assert.deepEqual(graph[domain][key][id],n);
    for (const [key,nodes] of Object.entries(graph[domain])) {
        for (const e of links(nodes)) assert.ok(nodes[e.to],key + ': ' + e.to);
        for (const n of Object.values(nodes).filter(n => n.study === 'R52')) {
            assert.equal(n.group,'既见');
            assert.equal(n.route,'证据优先');
            assert.equal(n.independentEligible,false);
            assert.ok(n.voice && n.quote && n.locator && n.url);
        }
    }
}
for (const s of seen) assert.equal(s.处置 === '专题对照',rows.some(r => r.chart === s.四柱));
for (const r of readings) {
    const row = get(r.id), nodes = graph.charts[r.chart], refs = nodes[row.id].refs;
    const listed = seen.find(s => +s.评语行 === r.line);
    assert.deepEqual([listed.四柱,listed.篇目],[r.chart,r.chapter]);
    assert.deepEqual([row.chart,row.locator,row.quote,row.basis,row.scope,row.stage,row.path,row.relation],
        [r.chart,r.chapter+'@'+r.line,r.quotes.join('……'),r.basis,r.scope,r.stage,r.path,r.relation]);
    if (r.path) assert.equal(nodes[refs.reading].refs.evidence,refs.evidence);
    if (r.relation) assert.equal(nodes[refs.relation].refs.evidence,refs.evidence);
    if (refs.intervention) assert.deepEqual(nodes[refs.intervention].refs,{
        cause: refs.relation,affectedPath: nodes[refs.reading].refs.path,evidence: refs.evidence });
}
assert.deepEqual(rows.filter(r => r.intervention).map(r => r.id).sort(),['R52-1656','R52-8353-luck','R52-9135']);
assert.equal(get(4648).parallel,'R51-4648-xu');
assert.ok(get(4782).form);
assert.equal(get(4782).relation[3],'未行');
assert.equal(get(2652).form,null);
assert.equal(get(2652).relation[3],'无力');
assert.equal(get(7803).relation[0],'刑');
assert.equal(get(7803).form,null);
assert.equal(get('7803-chong').relation[0],'冲');
assert.equal(get(5174).path,null);
assert.equal(get(6376).intervention,null);
assert.deepEqual(get(9135).path,['月申','克','木','已行','明指']);
assert.equal(get(6927).path[3],'已行');
assert.equal(get(10357).relation[3],'已行');
assert.equal(get(10357).path[3],'未行');
assert.equal(get('10357-luck').relation,null);
assert.equal(get('8353-luck').form,null);
assert.equal(get(4616).path[3],'未断');
const stages = Object.values(graph.charts).flatMap(nodes => Object.values(nodes)
    .filter(n => n.kind === 'stage-comparison').map(n => [nodes[n.refs.earlier],nodes[n.refs.later]]));
assert.equal(stages.length,4);
const pair = key => stages.find(([,after]) => after.id === 'R52-' + key)
    .map(n => rows.find(r => r.id === n.id));
assert.deepEqual(pair('8353-luck').map(r => r.path.slice(0,4)),
    [['时午','破','日酉','已行'],['时午','伤','日酉','未行']]);
assert.deepEqual(pair('10357-luck').map(r => r.path[2]),['月巳','印']);
assert.deepEqual(pair('4616').map(r => r.path[3]),['不能','未断']);
assert.deepEqual(pair('2652-luck').map(r => r.relation[3]),['无力','已行']);
for (const [before,after] of stages) {
    assert.notEqual(before.stage,after.stage);
    const nodes = graph.charts[rows.find(r => r.id === before.id).chart];
    const a = nodes[before.refs.reading], b = nodes[after.refs.reading];
    if (!a || !b) continue;
    const samePath = a.refs.path === b.refs.path;
    assert.ok(!(samePath && ['未行','不能'].includes(a.state) && b.state === '已行'));
}
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    assert.deepEqual(blocks.filter(b => /冲|刑/.test(b.passage)).map(b =>
        [b.number,b.chart,b.chapter,[...'冲刑'].filter(c => b.passage.includes(c)).join('')]),
        seen.map(s => [+s.评语行,s.四柱,s.篇目,s.字面命中]));
    for (const r of readings) {
        const b = blocks.find(b => b.number === r.line);
        for (const q of r.quotes) assert.ok(b.passage.includes(q),r.id + ': ' + q);
    }
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    for (const [line,,quote] of statements) if (/^\d+$/.test(line))
        assert.ok(lines[+line-1].includes(quote),line);
}
console.log('R52: 171 seen, 25 charts, 30 readings, 4 stage comparisons, 3 explicit local interventions.');
