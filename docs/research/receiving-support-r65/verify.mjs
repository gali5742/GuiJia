import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../shared-roots-r64/graph.mjs';
import { screen } from './screen.mjs';
import { build, review, compare, panel, panels, subjects, paths, contrasts, readings, seen } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const nodes = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R65-' + id];
const layer = (id,key) => get(id).claims.filter(c => c[5] === key);
const states = (id,key) => layer(id,key).map(c => c[4]);
assert.equal(Object.keys(graph.charts).length,397);
assert.equal(rows.length,102);
assert.equal(cases.length,83);
assert.equal(new Set(cases.map(r => r.chart)).size,72);
assert.equal(rows.filter(r => r.prior).length,15);
assert.equal(rows.flatMap(r => r.claims).length,284);
assert.equal(compare(graph).length,11);
assert.equal(seen.length,220);
assert.equal(new Set(seen.map(s => s.四柱)).size,209);
const ren = seen.filter(s => s.来源 === 'ren');
assert.equal(ren.length,210);
assert.deepEqual(['木日金水支','受纳','扩词','生扶','对读','外筛'].map(t =>
    ren.filter(s => s.入口.split('+').includes(t)).length),[15,12,4,30,17,137]);
assert.deepEqual(new Set(Object.values(panels).flat()),new Set(rows.map(r => r.id)));
for (const domain of ['charts','statements']) {
    for (const [key,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,group] of Object.entries(graph[domain]))
        for (const ref of links(group)) assert.ok(group[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const group = nodes(r.id), refs = group['R65-' + r.id].refs, e = group[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.locator);
    assert.equal(e.quote,r.claims.map(c => c[6]).join('……'));
    if (r.source === 'scan') assert.ok(e.url.endsWith('#page=' + r.locator.match(/\d+/)[0]));
    if (r.source === 'qiong') assert.equal(e.work,'穷通宝鉴');
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.来源 === r.source.split('-')[0] && s.记录.split(',').includes(r.id)));
    else assert.ok(!Object.values(group).some(n => n.kind === 'participant'));
    if (refs.prior) assert.equal(group[refs.prior].kind,'shared-roots-review');
    for (const key of refs.claims) {
        assert.equal(group[key].refs.evidence,e.id);
        assert.ok(group[key].quote && group[key].layer && group[key].state && group[key].action);
    }
}
for (const s of seen.filter(s => s.记录 !== '外筛'))
    for (const id of s.记录.split(',')) assert.equal(get(id).chart,s.四柱);
for (const [key,ids] of Object.entries(panels)) assert.deepEqual(panel(graph,key).map(r => r.id),ids);

const slices = paths(graph);
assert.equal(slices.length,170);
const selected = (id,stage) => slices.find(r => r.id === id && r.stage === stage).slots;
const references = new Set();
for (const row of slices) {
    const group = nodes(row.id);
    for (const [slot,entries] of Object.entries(row.slots)) {
        for (const entry of entries) {
            assert.notEqual(slot,'其他');
            assert.ok(!references.has(entry.node));
            references.add(entry.node);
            const c = group[entry.node];
            assert.equal(c.stage,row.stage);
            assert.equal(c.refs.evidence,'R65-' + row.id + '-e');
            assert.equal(c.layer,slot === '其他' ? entry.layer : slot);
            assert.deepEqual([c.stage,entry.from,entry.action,entry.to,entry.state,entry.layer,entry.quote],
                get(row.id).claims[Number(entry.node.split('-c').at(-1))]);
        }
    }
}
assert.equal(references.size,284);

const reviews = contrasts(graph);
assert.equal(reviews.length,18);
for (const r of reviews) {
    assert.ok(r.gap && r.finding && r.task);
    for (const {node,claim} of r.evidence) {
        assert.equal(nodes(r.id)[node].refs.evidence,'R65-' + r.id + '-e');
        assert.equal(nodes(r.id)[node].quote,claim[6]);
    }
}

const hits = subjects(graph);
assert.deepEqual(hits.map(r => r.id),ren.filter(s => /受纳|扩词/.test(s.入口)).map(s => s.记录));
assert.deepEqual(['日主','他位','未指','无处'].map(k => hits.filter(r => r.subject === k).length),[5,9,1,1]);
for (const h of hits) {
    const n = nodes(h.id)[h.node];
    assert.equal(n.refs.evidence,'R65-' + h.id + '-e');
    assert.deepEqual([n.stage,n.action,n.state,n.layer,n.quote],[h.stage,h.action,h.state,h.layer,h.quote]);
    const actor = nodes(h.id)[n.refs.from];
    if (h.subject === '日主') {
        assert.equal(actor.index,2);
        assert.equal(actor.symbol,h.chart.split('|')[2][0]);
    } else if (h.subject === '他位') {
        assert.equal(actor.kind,'participant');
        assert.notEqual(h.from,'日' + h.chart.split('|')[2][0]);
    } else assert.equal(actor.kind,'source-target');
}
assert.deepEqual(hits.filter(h => h.subject === '日主').map(h => [h.id,h.state]),[
    ['R9625','不受'],['R10141','不能'],['R11819','明受'],['R11839','不受'],['R12375','不能']
]);
assert.equal(hits.find(h => h.id === 'R5154').from,'日寅');
assert.equal(hits.find(h => h.id === 'R10925').from,'时寅');
assert.equal(selected('C','印太旺例').承接[0].state,'不受');
assert.equal(selected('C','远隔例').承接.length,0);
assert.equal(selected('C','印无气例').施生.length,0);
assert.equal(selected('C','相贴例').施生[0].state,'明言');
assert.deepEqual(states('B','承接'),['不能','亦受','见土能受']);
assert.equal(selected('B','有土例').承接[0].from,'木日主');
assert.equal(selected('B','官水印木例').承接[0].from,'木印');
assert.equal(selected('DH','带火之土设式').承接[0].from,'金');
assert.deepEqual(states('T','取舍'),['喜','忌']);
assert.equal(selected('R10141','癸卯甲辰').承接.length,0);
assert.equal(selected('R6346','乙卯甲寅').承接[0].from,'承前未点主语');
assert.equal(selected('R11839','己亥').承接.length,0);
assert.equal(selected('F481','庚子年').介入[0].to,'日午');
assert.equal(selected('R12375','运字待校').介入[0].from,'未定运');
assert.equal(selected('R13035','原局').条件[0].state,'疑字');
assert.equal(selected('F501','原局').条件[0].state,'无根');
assert.equal(selected('R11083','木运设式').施生[0].state,'有情');
assert.deepEqual(states('R6526','来源'),['明言','不能']);
assert.deepEqual(states('R6526','承接'),[]);
assert.deepEqual(states('R8701','施生'),['反不能']);
assert.deepEqual(states('R8701','承接'),[]);
assert.deepEqual(states('R6042','施生'),['表象','不能']);
assert.deepEqual(states('R9023','取舍'),['为仇']);
assert.deepEqual(states('R9023','施生'),['明言']);
assert.deepEqual(layer('R12889','施生').map(c => c[1]),['年亥','癸']);
assert.deepEqual(states('R4688','承接'),[]);
assert.deepEqual(paths(graph,'R3828'),[]);
assert.deepEqual(panel(graph,'木日金水支').filter(r => hits.some(h =>
    h.id === r.id && h.subject === '日主')).map(r => r.id),['R9625','R10141']);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    assert.equal(blocks.length,511);
    assert.deepEqual(screen(blocks),ren.map(s => [+s.定位,s.四柱,s.入口]));
    for (const r of rows.filter(r => ['ren','article','note'].includes(r.source))) {
        const i = +r.locator.split('@')[1];
        if (r.chart) assert.equal(blocks.find(b => b.chapter + '@' + b.number === r.locator).chart,r.chart);
        else assert.ok(lines[i-1].includes(r.source === 'note' ? '原注' : '任氏曰'));
        for (const c of r.claims) assert.ok(lines[i-1].includes(c[6]),r.id + ': ' + c[6]);
    }
}
console.log('R65: 72 charts, 102 readings, 284 claims, 170 source-stage groups, 16 recipient reviews.');
