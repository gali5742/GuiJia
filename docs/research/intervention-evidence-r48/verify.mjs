import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links, buildGraph, trace, table } from '../relation-evidence-r47/graph.mjs';
import { evidenceGraph, inspectPath, register } from './graph.mjs';

const { charts, statements } = JSON.parse(JSON.stringify(evidenceGraph()));
const seen = table('../intervention-evidence-r48/seen.tsv');
const cases = register.cases;
assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
assert.equal(new Set(cases.map(c => c.chart)).size, cases.length);
const transcript = process.argv[2] && readFileSync(process.argv[2],'utf8').split(/\r?\n/);
const prior = JSON.parse(JSON.stringify(buildGraph())).charts;
for (const [chart, nodes] of Object.entries(prior))
    for (const [id, node] of Object.entries(nodes)) assert.deepEqual(charts[chart][id], node);

for (const c of [...cases, ...register.statements]) {
    const nodes = c.chart ? charts[c.chart] : statements[c.id];
    const e = Object.values(nodes).find(n => n.study === 'R48');
    assert.deepEqual([e.locator, e.quote, e.basis, e.voice, e.group, e.route, e.independentEligible],
        [c.locator, c.quote, c.basis, register.books[c.book].voice, '既见', '证据优先', false]);
    assert.ok(e.url.startsWith('https://') && e.edition && e.work);
    for (const edge of links(nodes)) assert.ok(Object.hasOwn(nodes, edge.to), edge.to);
    if (!c.chart) {
        assert.equal(charts[c.id], undefined);
        assert.equal(inspectPath(nodes,c.from,c.predicate,c.to).readings[0].state,c.state);
        continue;
    }
    assert.ok(seen.some(r => r.四柱 === c.chart && r.用途 === '既见，排除未来独立评分'));
    if (transcript && c.book === 'ren') {
        const line = Number(c.locator.split('@')[1]) - 1;
        assert.ok(transcript[line].includes(c.quote), c.id);
        for (const span of c.anchors ?? []) assert.ok(transcript[line].includes(span), c.id);
        const block = transcript.slice(line - 24,line).filter(Boolean);
        const chartIndex = block.indexOf(c.chart.split('|')[0]);
        assert.ok(chartIndex >= 0);
        assert.deepEqual(block.slice(chartIndex,chartIndex + 4).map(s=>s.slice(0,2)),c.chart.split('|'));
    }
    const combo = nodes['R48-' + c.id + '-pair'];
    assert.equal(combo.state,c.combination);
    const name = n => n.kind === 'participant' ? '年月日时'[n.index] + n.symbol : n.wording;
    assert.deepEqual(nodes[combo.refs.subject].refs.members.map(id=>name(nodes[id])).sort(), [...c.pair].sort());
    const projected = Object.values(nodes).filter(n => n.kind === 'function-reading' && n.refs.evidence === e.id);
    assert.equal(projected.length,c.paths.length);
    for (const p of c.paths) {
        const n = projected.find(n => {
            const path = nodes[n.refs.path];
            return name(nodes[path.refs.from]) === p.from && name(nodes[path.refs.to]) === p.to && path.predicate === p.predicate;
        });
        assert.deepEqual([n.state,n.attribution,n.refs.combination],[p.state,p.attribution,combo.id]);
        const causes = trace(nodes,n.refs.path).neighbours.filter(x => x.kind === 'intervention' && x.refs.evidence === e.id);
        assert.equal(causes.length,p.cause ? 1 : 0);
        if (p.cause === '因合') assert.equal(causes[0].refs.cause,combo.id);
        if (p.cause === '戊居中') assert.equal(nodes[causes[0].refs.cause].kind,'context-relation');
    }
}
const at = (chart,from,p,to) => inspectPath(charts[chart],from,p,to);
const zhang = '乙酉|甲申|丁巳|庚戌';
assert.equal(at(zhang,'s3','克','s1').readings[0].state,'取用肯定');
assert.equal(at(zhang,'s0','生','s2').readings[0].state,'未断');
assert.deepEqual(at(zhang,'s3','生','s2'),{presence:'图中未收录',readings:[]});
assert.equal(at('丙午|辛卯|戊寅|甲寅','s1','克','s3').readings[0].state,'未行');
const twoUses = charts['丙午|辛卯|戊寅|甲寅'];
assert.equal(twoUses['R48-BX-use'].refs.actor,'s0');
assert.equal(twoUses['R48-BX-use'].wording,'化甲');
assert.equal(twoUses['R48-BX-transform'].state,'不化');
assert.deepEqual(twoUses['R48-BX-transform'].refs.products,[]);
const long = charts['丁卯|丙午|丙子|壬辰'];
assert.equal(long['R48-LJ-distance'].refs.subject,'s0+s3');
assert.equal(long['R48-LJ-s3-制-R48-LJ-blade-intervention'].refs.cause,'R48-LJ-distance');
assert.equal(at('甲辰|丁卯|壬辰|辛亥','s1','克','s3').readings[0].state,'能力肯定');
const san = '庚申|甲申|甲子|乙亥';
for (const id of ['s1','s2']) assert.equal(at(san,'s0','克',id).presence,'图中未收录');
assert.equal(charts[san]['R48-SM-targets'].refs.alternatives.length,2);
assert.equal(register.statements.length,2);
assert.equal(cases.length,10);
console.log('R48 reviewed:', cases.length,'charts,',register.statements.length,'textual examples,',
    cases.reduce((n,c)=>n+c.paths.length,0),'case path readings;',seen.length,'prior-exposure entries.');
