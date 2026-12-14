import assert from 'node:assert/strict';
import { links, table } from '../relation-evidence-r47/graph.mjs';
import { evidenceGraph, inspectPath } from '../intervention-evidence-r48/graph.mjs';
import { candidates, scan } from './screen.mjs';
import { pairedGraph, pairedReadings, readings } from './graph.mjs';

const screened = table('../paired-path-evidence-r49/screen.tsv');
const extra = table('../paired-path-evidence-r49/additional-seen.tsv');
const seen = new Set([...screened, ...extra].map(r => r.四柱));
const keyed = screened.filter(r => r.定位短引 !== '—');
assert.equal(screened.length,75);
assert.equal(new Set(screened.map(r => r.四柱)).size,74);
assert.equal(new Set(screened.map(r => r.评语行)).size,75);
assert.equal(keyed.length,23);
for (const r of screened) {
    assert.equal(candidates(r.四柱).join('；'),r.结构候选);
    assert.ok(r.排除理由 && r.复核分类);
    assert.equal(r.复核分类 === '未命中检索词', r.定位短引 === '—');
}
assert.equal(screened.flatMap(r => candidates(r.四柱)).length,85);
assert.deepEqual(candidates('己亥|甲戌|戊寅|丙辰'),['月甲合年己候选/克日戊/生时丙']);
assert.equal(candidates('辛酉|辛丑|己酉|丙寅').length,2);
assert.equal(candidates('己巳|壬申|甲寅|戊辰').length,0);
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    const selected = blocks.filter(r => r.shapes.length);
    assert.deepEqual(selected.map(r => [r.number,r.chart,r.chapter,r.cue]),
        screened.map(r => [+r.评语行,r.四柱,r.篇目,r.定位短引 !== '—']));
    for (const row of keyed) assert.ok(selected.find(r => r.number === +row.评语行).passage.includes(row.定位短引));
    for (const r of readings) {
        const block = blocks.find(b => b.number === r.line);
        assert.deepEqual([block.chart,block.chapter],[r.chart,r.chapter]);
        assert.ok(block.passage.includes(r.quote),r.chart);
    }
    for (const r of extra.filter(r => r.出处.includes('@')))
        assert.ok(blocks.some(b => b.chart === r.四柱 && b.chapter + '@' + b.number === r.出处),r.出处);
}

const {charts,statements} = JSON.parse(JSON.stringify(pairedGraph()));
const prior = JSON.parse(JSON.stringify(evidenceGraph()));
assert.deepEqual(statements,prior.statements);
for (const [chart,old] of Object.entries(prior.charts))
    for (const [id,node] of Object.entries(old)) assert.deepEqual(charts[chart][id],node);
for (const r of readings) {
    const nodes = charts[r.chart];
    assert.ok(seen.has(r.chart),r.chart);
    for (const link of links(nodes)) assert.ok(Object.hasOwn(nodes,link.to),link.to);
    const sources = Object.values(nodes).filter(n => n.study === 'R49');
    for (const source of sources) {
        assert.equal(source.independentEligible,false);
        assert.equal(source.group,'既见');
        assert.ok(source.quote && source.voice && source.locator);
    }
    assert.equal(sources.length,r.xuQuote ? 2 : 1);
}
const pairs = pairedReadings(charts);
assert.deepEqual(pairs.map(p => p.retained + ' / ' + p.blocked).sort(),[
    's1-伤-s0 / s1-生-s3',
    'b0-生-s0 / b0-克-b1',
    's1-生-s3 / s1-克-R49-2402-火',
    'R49-8185-财-生-R49-8185-官 / R49-8185-财-伤-R49-8185-印绶',
    'R49-4648-水-生-R49-4648-木 / R49-4648-水-克-R49-4648-火'
].sort());
const si = charts['己巳|壬申|甲寅|戊辰'];
assert.equal(si.b0.scope,'surface-branch');
assert.deepEqual(si['R49-12567-intervention'].refs,
    {cause:'b0-生-s0',affectedPath:'b0-克-b1',evidence:'R49-12567-e'});
const xin = charts['丙辰|辛卯|甲申|庚午'];
assert.equal(xin['R49-12803-intervention'].refs.cause,'R49-12803-pair');
assert.equal(xin['R49-12803-intervention'].refs.affectedPath,'s1-克-b1');
assert.equal(inspectPath(xin,'s1','克','s2').presence,'图中未收录');
const combined = charts['丁未|壬寅|乙卯|己卯'];
assert.equal(combined['R49-8611-e-use'].unfavorable,'化木');
assert.equal(combined['R49-8611-xu-use'].unfavorable,'去火');
assert.equal(combined['R49-8611-xu-pair'].refs.subject,combined['R49-8611-e-pair'].refs.subject);
const xie = charts['己亥|甲戌|戊寅|丙辰'];
assert.equal(inspectPath(xie,'s1','生','s3').readings[0].state,'未断');
for (const chart of ['乙未|庚辰|戊辰|丙辰','癸酉|戊午|丙辰|甲午']) {
    for (const [predicate,target] of [['克','s2'],['生','s3']]) {
        const [entry] = inspectPath(charts[chart],'s0',predicate,target).readings;
        assert.equal(entry.state,'未断');
        assert.equal(entry.evidence.independentEligible,false);
    }
}
// A second judgment in a different passage cannot complete a pair by itself.
const separate = structuredClone(si);
separate.other = {...separate['R49-12567-e'],id:'other',locator:'另段'};
separate['R49-12567-未行'].refs.evidence = 'other';
assert.deepEqual(pairedReadings({separate}),[]);
console.log('R49 screen and source checks passed', {readings:readings.length,paired:pairs.length,
    seen:seen.size,charts:Object.keys(charts).length,transcript:Boolean(process.argv[2])});
