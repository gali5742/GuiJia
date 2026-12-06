import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildGraph, links, pathReadings, reviewedPaths, table, trace } from './graph.mjs';

// Test the representation a reader actually receives, after crossing the JSON boundary.
const { charts } = JSON.parse(JSON.stringify(buildGraph()));
const byKind = (nodes, kind) => Object.values(nodes).filter(n => n.kind === kind);
const direction = (nodes, path) => [nodes[path.refs.from].index, path.predicate, nodes[path.refs.to].index];
const transcript = process.argv[2] && readFileSync(process.argv[2]);
if (transcript) assert.equal(createHash('sha256').update(transcript).digest('hex'),
    'a8258ed233e441f5d7c24c9b4721284229ccea79112a89669c4e682b8e8d6fca');
const lines = transcript?.toString('utf8').split(/\r?\n/);
const tally = {};
for (const [key, nodes] of Object.entries(charts)) {
    for (const n of Object.values(nodes)) {
        tally[n.kind] = (tally[n.kind] || 0) + 1;
        if (n.kind === 'participant') assert.equal(key.split('|')[n.index][n.scope === 'surface-branch' ? 1 : 0], n.symbol);
        if (n.kind === 'intervention') assert.equal(nodes[n.refs.affectedPath].kind, 'path');
        if (n.kind === 'product') assert.equal(n.element, '金');
        if (n.kind === 'evidence') {
            assert.ok(n.quote && n.file && n.locator && n.route && n.group);
            if (lines) {
                if (n.group === '已见材料') {
                    const i = Number(n.locator.split('@')[1]) - 1;
                    assert.ok(lines[i]?.includes(n.quote), key + ' ' + n.locator);
                } else if (n.study === 'R32') {
                    assert.ok(n.passage.includes(n.quote));
                    assert.ok(lines.some(l => l.includes(n.passage)), n.locator);
                } else if (n.group === '原例再引') {
                    const start = Number(n.locator.split('@')[1]);
                    assert.ok(lines.slice(start - 1, start + 50).some(l => l.includes(n.quote)), key);
                }
            }
        }
    }
    for (const e of links(nodes)) {
        assert.ok(nodes[e.to], key + '/' + e.to);
        assert.ok(trace(nodes, e.to).links.some(back => back.from === e.from && back.role === e.role && back.to === e.to));
        if (nodes[e.to].kind === 'hypothesis-prediction') assert.fail('Prediction became an input to another node');
    }
}

const r45 = table('../yi-geng-r45/adjudication.tsv');
for (const row of r45) {
    const nodes = charts[row.四柱], review = nodes['R45-reading'];
    const evidence = nodes[review.refs.evidence], subject = nodes[review.refs.subject];
    assert.equal(review.verdict, row.原文判读);
    assert.equal(evidence.quote, row.核对短引);
    assert.equal(evidence.basis, row.判读理由);
    if (subject.kind === 'formal-pair') {
        const actors = subject.refs.members.map(id => nodes[id]);
        const recovered = ['乙', '庚'].map(stem => '年月日时'[actors.find(a => a.symbol === stem).index] + stem);
        assert.equal(recovered.join('、'), row.指认对象);
    } else {
        assert.equal(subject.kind, 'candidate-set');
        assert.equal(subject.binding, row.指认对象);
        assert.equal(nodes['R45-transform'], undefined);
    }
}
const frozen45 = table('../yi-geng-r45/blind.tsv');
for (const row of frozen45) {
    const n = charts[row.四柱];
    assert.equal(n['R45-H1'].prediction, row.预测);
    assert.equal(n['R45-e'].locator, row.篇目及底稿行号);
    assert.equal(n['R45-e'].group, row.分组);
}

const r46 = table('../stem-combination-functions-r46/adjudication.tsv');
for (const row of r46) {
    const nodes = charts[row.四柱];
    const review = nodes['R46-' + row.施者柱 + row.合伴柱 + row.受者柱];
    const path = nodes[review.refs.path], evidence = nodes[review.refs.evidence];
    const combo = nodes[review.refs.combination], pair = nodes[combo.refs.subject];
    assert.deepEqual(direction(nodes, path), [+row.施者柱, row.原功能, +row.受者柱]);
    assert.deepEqual(pair.refs.members.map(id => nodes[id].index).sort(), [+row.施者柱, +row.合伴柱].sort());
    assert.deepEqual([combo.state, review.state, review.attribution, evidence.group, evidence.quote, evidence.basis],
        [row.相合证据, row.原功能判读, row.归因于合, row.复核分组, row.原文定位短引, row.判读理由]);
    const intervention = nodes[review.id + '-intervention'];
    assert.equal(Boolean(intervention), row.归因于合 === '明言因合');
    if (intervention) assert.deepEqual(intervention.refs, { cause: combo.id, affectedPath: path.id, evidence: evidence.id });
}
for (const row of table('../stem-combination-functions-r46/blind.tsv')) {
    const nodes = charts[row.四柱], id = 'R46-' + row.施者柱 + row.合伴柱 + row.受者柱;
    if (!nodes?.[id]) continue;
    assert.equal(nodes[id + '-H2'].prediction, row.预测);
    assert.equal(nodes[id + '-H2'].frozenGroup, row.分组);
    assert.equal(nodes[id + '-e'].locator, row.篇目 + '@' + row.命例起行);
}

let r32Count = 0;
for (const record of reviewedPaths()) {
    const nodes = charts[record.chartKey];
    for (const p of record.paths) {
        r32Count++;
        const reading = nodes[p.id], path = nodes[reading.refs.path], evidence = nodes[reading.refs.evidence];
        for (const [role, expected] of [['from', p.source], ['to', p.target]]) {
            const a = nodes[path.refs[role]];
            assert.deepEqual([a.index, a.symbol, a.scope], [expected.pillarIndex, expected.gan || expected.zhi, expected.scope]);
        }
        assert.equal(reading.state, p.realized ? '已行' : '未行');
        assert.equal(reading.sourceFunction, p.functionType);
        assert.deepEqual(reading.attribution, JSON.parse(JSON.stringify(p.attribution)));
        assert.equal(evidence.quote, p.span);
        assert.equal(evidence.antecedent, p.antecedentSpan);
        assert.equal(evidence.basis, p.basis);
    }
}

// Human-reviewed counterexamples catch the loss of scope even if a serializer is self-consistent.
const xie = charts['己亥|甲戌|戊寅|丙辰'];
assert.deepEqual(pathReadings(xie).map(p => [p.路径, p.功能, p.判读, p.干预记录.length]),
    [['月甲 → 日戊', '克', '未行', 1], ['月甲 → 时丙', '生', '未断', 0]]);
assert.equal(xie['R46-102'].state, '未行');
assert.equal(xie['R46-103'].state, '未断');
assert.equal(trace(xie, 's1-生-s3').neighbours.some(n => n.kind === 'intervention'), false);
const zao = charts['丁未|壬子|庚戌|丙戌'];
assert.equal(zao['CF-SRPR-01-P01-intervention'].refs.cause, 'CF-SRPR-01-P01-context');
assert.equal(zao['CF-SRPR-01-P02-intervention'].refs.affectedPath, 's1-克-s3');
assert.deepEqual(zao['CF-SRPR-01-P02-combined'].refs.subject, 's0+s1');
assert.equal(zao['CF-SRPR-01-P01'].refs.path, 'b1-助-s1');
const married = charts['癸卯|乙丑|庚申|丁丑'];
assert.equal(married['R45-reading'].verdict, '仅相合');
assert.equal(married['R46-development'].refs.combination, married['R45-combined'].id);
assert.equal(married['R46-development'].refs.path, 's1-生-火');
assert.equal(married['R46-fire-binding'].refs.participant, 's3');
assert.equal(byKind(married, 'intervention').length, 0);
assert.equal(byKind(married, 'product').length, 0);
for (const [key, count] of [['乙亥|庚辰|丙子|庚寅', 2], ['庚申|乙酉|庚戌|庚辰', 3]]) {
    const nodes = charts[key];
    assert.equal(nodes['乙庚候选'].refs.alternatives.length, count);
    assert.equal(nodes['R45-unbound'].refs.candidates, '乙庚候选');
    assert.equal(byKind(nodes, 'transformation').length, 0);
}
assert.equal(charts['庚申|乙酉|庚戌|庚辰']['R45-pattern'].scope, '全造');
const metal = charts['乙亥|庚辰|丙申|壬辰'];
assert.deepEqual(metal['R45-transform'].refs.products, ['R45-metal']);
assert.equal(metal['R45-outcome'].refs.transformation, 'R45-transform');
assert.equal(byKind(metal, 'chart-pattern-reading').length, 0);
const turbidity = charts['乙亥|庚辰|戊戌|丁巳'];
assert.deepEqual(turbidity['R46-joint-context'].refs.cause, ['R45-combined', 'R46-distance']);
assert.equal(turbidity['R46-joint-context'].refs.affectedPath, 's1-生-财');
assert.equal(turbidity['财'].kind, 'source-target');
const unchanged = charts['乙未|庚辰|戊辰|丙辰'];
assert.equal(unchanged['R45-combined'].state, '明断合');
assert.deepEqual(unchanged['R45-transform'].refs.products, []);
assert.equal(charts['庚辰|乙酉|丁丑|乙巳']['R45-transform'].refs.subject, 's0+s1');
assert.equal(charts['癸亥|戊午|壬午|己酉']['R46-102-e'].group, '补记既见');
assert.deepEqual([r45.length, r46.length, r32Count], [45, 36, 5]);
console.log('R47 verified', { charts: Object.keys(charts).length, r45: r45.length, r46: r46.length, r32: r32Count,
    transcriptChecked: Boolean(transcript), nodes: tally });
