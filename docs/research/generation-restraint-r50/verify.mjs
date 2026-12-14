import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { pairedGraph } from '../paired-path-evidence-r49/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { competitionGraph, comparisons, readings, seen } from './graph.mjs';

// R32 loads its definitions in a separate VM. Compare the actual serialized exports.
const graph = structuredClone(competitionGraph()), prior = structuredClone(pairedGraph());
const rows = comparisons(graph);
assert.equal(seen.length, 87);
assert.equal(new Set(seen.map(r => r.四柱)).size, 87);
assert.equal(seen.filter(r => r.检索 === '命中').length, 85);
assert.deepEqual(seen.filter(r => r.检索 === '前造').map(r => +r.评语行), [2382,8421]);
assert.equal(readings.length, 12);
assert.equal(rows.length, 17);
for (const domain of ['charts','statements']) {
    for (const [key, original] of Object.entries(prior[domain])) {
        for (const [id, node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id], node);
    }
    for (const [key, nodes] of Object.entries(graph[domain])) {
        for (const edge of links(nodes)) assert.ok(nodes[edge.to], key + ' → ' + edge.to);
        for (const n of Object.values(nodes)) {
            if (n.kind === 'evidence' && n.study === 'R50') {
                assert.equal(n.independentEligible, false);
                assert.equal(n.group, '既见');
                assert.equal(n.route, '证据优先');
            }
            if (domain === 'charts' && n.kind === 'intervention') assert.ok(prior.charts[key]?.[n.id]);
        }
    }
}
const numbers = predicate => rows.filter(predicate).map(r => +r.id.slice(4)).sort((a,b) => a-b);
assert.deepEqual(numbers(r => r.intervention), [2402,12567]);
assert.deepEqual(numbers(r => r.context), [2402,4648,11637,12567,12935]);
assert.deepEqual(numbers(r => r.generation.state === '已行' && r.restraint.state === '已行'),
    [2200,6947,10009,12889,12935]);
assert.deepEqual(numbers(r => r.generation.state === '已行' && r.restraint.state === '未行'),
    [2402,4648,8185,8305,12567]);
assert.deepEqual(numbers(r => r.generation.state === '未行'), [8661]);
const byLine = line => rows.find(r => r.id === 'R50-' + line);
for (const row of rows) {
    const listed = seen.find(r => +r.评语行 === +row.id.slice(4));
    assert.equal(listed.四柱, row.chart);
    const nodes = graph.charts[row.chart], refs = nodes[row.id].refs;
    const a = nodes[nodes[refs.generation].refs.path], b = nodes[nodes[refs.restraint].refs.path];
    assert.equal(a.refs.from, b.refs.from);
    assert.notEqual(a.refs.to, b.refs.to);
    assert.equal(a.predicate, '生');
    if (refs.intervention) {
        const cause = nodes[refs.intervention].refs;
        assert.deepEqual([cause.cause, cause.affectedPath, cause.evidence], [a.id, b.id, refs.evidence]);
    }
}
for (const r of readings) {
    const row = byLine(r.line);
    assert.deepEqual([row.chart,row.scope,row.category], [r.chart,r.scope,r.category]);
    for (const side of ['generation','restraint']) {
        const leg = row[side];
        assert.deepEqual([leg.predicate,leg.to,leg.state],r[side]);
        assert.deepEqual([leg.from,leg.quote,leg.basis,leg.locator],[r.from,r.quote,r.basis,r.chapter+'@'+r.line]);
    }
}
function source(line) {
    const row = byLine(line), nodes = graph.charts[row.chart];
    const reading = nodes[nodes[row.id].refs.generation];
    return nodes[nodes[reading.refs.path].refs.from];
}
assert.deepEqual(source(12935).refs.members, ['s0','s1']);
assert.deepEqual(source(10427).refs.members, ['s0','b3']);
assert.deepEqual(source(5618).refs.members, ['b0','b2']);
assert.equal(source(6947).id, 'R45-metal');
assert.equal(source(12889).scope, '运干');
assert.deepEqual([byLine(12889).generation.to,byLine(12889).restraint.to],['时甲','年丁']);
assert.deepEqual([2200,10009].map(n => [source(n).id,byLine(n).restraint.predicate]),[['b2','夺'],['b3','坏']]);
assert.deepEqual([9023,10427,5618,7567,2220,11637].map(n => byLine(n).restraint.state),
    ['能','不能','不能','不能','不足','不敌']);
assert.equal(byLine(11637).generation.state,'能');
assert.equal(byLine(2402).restraint.to,'火');
assert.ok(!byLine(8445));
const example = graph.statements['R50-7573'];
assert.equal(example['贪生'].refs.affectedPath, example['不克木'].refs.path);
assert.equal(example['贪生'].refs.cause, example['生水'].refs.path);
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    const cue = /(?:[生助养滋扶][金木水火土杀煞官印财身劫食伤刃枭甲乙丙丁戊己庚辛壬癸].{0,5}[克制伤损破坏敌去伐卫护夺]|[克制伤损破坏敌去伐卫护夺][金木水火土杀煞官印财身劫食伤刃枭甲乙丙丁戊己庚辛壬癸].{0,5}[生助养滋扶]|贪生|忘克)/;
    const selected = blocks.filter(b => cue.test(b.passage));
    assert.deepEqual(selected.map(r => [r.number,r.chapter,r.chart]),
        seen.filter(r => r.检索 === '命中').map(r => [+r.评语行,r.篇目,r.四柱]));
    for (const r of seen) {
        const b = blocks.find(b => b.number === +r.评语行);
        assert.deepEqual([b.chart,b.chapter],[r.四柱,r.篇目]);
        const row = byLine(b.number);
        if (row?.context) assert.ok(b.passage.includes(row.context.quote), row.id);
        if (row) for (const leg of [row.generation,row.restraint]) assert.ok(b.passage.includes(leg.quote), row.id);
    }
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    assert.deepEqual(lines.flatMap((s,i) => /贪生|忘克/.test(s) ? [i+1] : []), [2402,7573,8445,12567]);
    assert.ok(lines[7572].includes(example['R50-7573'].quote));
    assert.ok(lines[8444].includes('午虽火，遇丑土而贪生'));
}
console.log('R50: 87 seen, 17 chart comparisons, 1 separate illustration, 2 explicit chart interventions.');
