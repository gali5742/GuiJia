import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../seal-reception-r59/graph.mjs';
import { form, screen } from './screen.mjs';
import { build, review, compare, panel, panels, inventoryPanel, readings, seen } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const nodes = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R60-' + id];
const layer = (id,key) => get(id).claims.filter(c => c[5] === key);
const states = (id,key) => layer(id,key).map(c => c[4]);
assert.equal(Object.keys(graph.charts).length,323);
assert.equal(rows.length,100);
assert.equal(rows.filter(r => r.prior).length,25);
assert.equal(cases.length,92);
assert.equal(new Set(cases.map(r => r.chart)).size,71);
assert.equal(rows.flatMap(r => r.claims).length,243);
assert.equal(compare(graph).length,15);
assert.equal(seen.length,95);
assert.equal(new Set(seen.map(r => r.四柱)).size,73);
const ren = seen.filter(r => r.来源 === 'ren');
assert.equal(ren.length,57);
assert.deepEqual(['三支以上','两干两支','词','对照'].map(t => ren.filter(r => r.入口.split('+').includes(t)).length),
    [27,11,24,12]);
for (const domain of ['charts','statements']) {
    for (const [key,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,group] of Object.entries(graph[domain]))
        for (const ref of links(group)) assert.ok(group[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const group = nodes(r.id), refs = group['R60-' + r.id].refs, e = group[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.locator);
    assert.equal(e.quote,r.claims.map(c => c[6]).join('……'));
    if (r.source === 'scan') assert.ok(e.url.endsWith('#page=' + r.locator.match(/\d+/)[0]));
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.来源 === r.source.split('-')[0] && s.记录.split(',').includes(r.id)));
    else assert.ok(!Object.values(group).some(n => n.kind === 'participant'));
    if (refs.prior) assert.equal(group[refs.prior].kind,'seal-reception-review');
    for (const key of refs.claims) {
        assert.equal(group[key].refs.evidence,e.id);
        assert.ok(group[key].quote && group[key].layer && group[key].state && group[key].action);
    }
}
for (const s of seen.filter(s => s.记录 !== '外筛'))
    for (const id of s.记录.split(',')) assert.equal(get(id).chart,s.四柱);
for (const [key,ids] of Object.entries(panels)) assert.deepEqual(panel(graph,key).map(r => r.id),ids);

const inventory = inventoryPanel(graph);
assert.equal(inventory.length,33);
assert.deepEqual(['明透','仅藏','未见'].map(t => inventory.filter(r => r.wealth === t).length),[12,12,9]);
for (const r of ren) {
    const {branches,stems} = form(r.四柱);
    assert.equal(r.入口.includes('三支以上'),branches.length >= 3);
    assert.equal(r.入口.includes('两干两支'),branches.length >= 2 && stems.length >= 2);
}
// 劫财 is not a wealth star. Presence, usable wealth and a source's own wording remain separate.
assert.deepEqual(form(get('R10081').chart).hidden,[]);
assert.deepEqual(form(get('R8721').chart).hidden,[]);
assert.deepEqual(form(get('R10101').chart).hidden,['月辰藏乙']);
assert.deepEqual(form(get('MX').chart).hidden,['年巳藏丙','日未藏丁']);
assert.deepEqual(states('MX','财路'),['无财以破']);
assert.equal(form(get('R2088').chart).hidden.length,2);
assert.deepEqual(states('R2088','财路'),['或可']);
assert.deepEqual(states('R7869','财路'),['无从','可用']);
assert.deepEqual(states('R2154','财路'),['若无']);
assert.deepEqual(states('R10081','定性'),[]);
assert.equal(layer('F402A','定性')[0][3],'母慈灭子');
assert.equal(layer('R8701','定性')[0][3],'母多子病');
assert.equal(layer('R10101','定性')[0][3],'母多灭子');
assert.deepEqual(states('R8701','供给'),['不能']);
assert.deepEqual(states('R8721','供给'),[]);
assert.deepEqual(states('R12521','供给'),['明言']);
assert.deepEqual(states('JT','供给'),['不能','能']);
assert.deepEqual(states('JT','受生'),['不能','受','须见土']);
assert.equal(get('JT').chart,undefined);
assert.deepEqual(states('R10141','受生'),['不能']);
assert.deepEqual(states('MU','状态'),['弱']);
assert.deepEqual(states('ML','状态'),['强']);
assert.deepEqual(states('ZU','食路'),['不能']);
assert.deepEqual(states('ZX','食路'),['秀']);
assert.deepEqual(states('WU','食路'),['宜']);
assert.deepEqual(states('LU','财路'),['不破']);
assert.notEqual(get('BS').chart,get('BU').chart);
assert.notEqual(get('FX').chart,get('FU').chart);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    assert.equal(blocks.length,511);
    assert.deepEqual(screen(blocks).map(b => [b.number,b.chart,b.tags]),ren.map(s => [+s.定位,s.四柱,s.入口]));
    for (const r of rows.filter(r => ['ren','original','theory'].includes(r.source))) {
        const i = +r.locator.split('@')[1], passage = lines[i - 1];
        if (r.chart) assert.equal(blocks.find(b => b.chapter + '@' + b.number === r.locator).chart,r.chart);
        else assert.ok(passage.startsWith(r.source === 'original' ? '〈原注' : '〈任氏曰'));
        for (const c of r.claims) assert.ok(passage.includes(c[6]),r.id + ': ' + c[6]);
    }
    assert.ok(!lines[10080].includes('母慈灭子'));
}
console.log('R60: 71 charts, 100 readings, 243 claims, 15 same-chart groups, 33 structure hits.');
