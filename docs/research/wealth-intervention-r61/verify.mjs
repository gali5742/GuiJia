import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../excess-seal-r60/graph.mjs';
import { form, screen } from './screen.mjs';
import { build, review, compare, panel, panels, inventoryPanel, readings, seen } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const nodes = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R61-' + id];
const layer = (id,key) => get(id).claims.filter(c => c[5] === key);
const states = (id,key) => layer(id,key).map(c => c[4]);
assert.equal(Object.keys(graph.charts).length,344);
assert.equal(rows.length,86);
assert.equal(rows.filter(r => r.prior).length,19);
assert.equal(cases.length,74);
assert.equal(new Set(cases.map(r => r.chart)).size,63);
assert.equal(rows.flatMap(r => r.claims).length,243);
assert.equal(compare(graph).length,11);
assert.equal(seen.length,119);
assert.equal(new Set(seen.map(s => s.四柱)).size,89);
const ren = seen.filter(s => s.来源 === 'ren');
assert.equal(ren.length,55);
assert.equal(seen.filter(s => s.记录 === '外筛').length,45);
for (const domain of ['charts','statements']) {
    for (const [key,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,group] of Object.entries(graph[domain]))
        for (const ref of links(group)) assert.ok(group[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const group = nodes(r.id), refs = group['R61-' + r.id].refs, e = group[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.locator);
    assert.equal(e.quote,r.claims.map(c => c[6]).join('……'));
    if (r.source === 'scan') assert.ok(e.url.endsWith('#page=' + r.locator.match(/\d+/)[0]));
    if (r.source.startsWith('z')) assert.ok(e.url.endsWith('/0' + r.source.slice(1,3) + '/'));
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.来源 === r.source.split('-')[0] && s.记录.split(',').includes(r.id)));
    else assert.ok(!Object.values(group).some(n => n.kind === 'participant'));
    if (refs.prior) assert.equal(group[refs.prior].kind,'excess-seal-review');
    for (const key of refs.claims) {
        assert.equal(group[key].refs.evidence,e.id);
        assert.ok(group[key].quote && group[key].layer && group[key].state && group[key].action);
    }
}
for (const s of seen.filter(s => s.记录 !== '外筛'))
    for (const id of s.记录.split(',')) assert.equal(get(id).chart,s.四柱);
for (const [key,ids] of Object.entries(panels)) assert.deepEqual(panel(graph,key).map(r => r.id),ids);

const inventory = inventoryPanel(graph);
const fire = inventory.filter(r => r.clash);
assert.equal(inventory.length,39);
assert.equal(fire.length,18);
assert.equal(new Set(fire.map(r => r.chart)).size,17);
assert.equal(fire.filter(r => r.clash.reading === '未断').length,6);
assert.deepEqual(fire.filter(r => r.clash.reading === '仅断反向').map(r => r.id),['R11657']);
assert.deepEqual(fire.filter(r => r.clash.reading === '不冲').map(r => r.id),['R7849']);
const triples = inventory.filter(r => !r.clash);
assert.deepEqual(triples.filter(r => r.layers.制印.length).map(r => r.id),
    ['R1890','R2606','R2626','R3848','R8541','R9213','R9685','R11155','R11703']);
assert.equal(layer('R8541','制印')[0][1],'时丑');
assert.equal(seen.filter(r => r.来源.startsWith('z')).length,60);
assert.equal(new Set(ren.map(s => s.四柱)).size,54);
assert.deepEqual(get('R1890').chart.split('|').sort(),get('R2626').chart.split('|').sort());
assert.notEqual(get('R2606').chart,get('R1890').chart);
for (const r of inventory) {
    if (r.clash) {
        assert.equal(r.clash.evidence.length === 0,r.clash.reading === '未断');
        for (const c of r.clash.evidence) assert.ok(c && ['原局','复判'].includes(c[0]));
    } else assert.ok(r.form.wealth.length && r.form.stems.length);
    for (const [key,claims] of Object.entries(r.layers)) assert.deepEqual(claims,layer(r.id,key));
}
assert.deepEqual(get('R6092').chart,get('R12707').chart);
assert.deepEqual(states('R12707','制印'),[]);
assert.deepEqual(states('R2652','制印'),['无力','明断']);
assert.deepEqual(states('R2652','取舍'),['得用','太过']);
assert.deepEqual(states('R2672','制印'),['拔根','明断']);
assert.deepEqual(layer('R2672','干预').map(c => c[0]),['丁未','戊申']);
assert.deepEqual(states('R6927','制印'),states('R6997','制印'));
assert.deepEqual(states('R6927','取舍'),['喜']);
assert.deepEqual(states('R6997','取舍'),['需保','忌']);
assert.deepEqual(states('R7849','制印'),['不冲','损','坏']);
assert.deepEqual(states('R11657','制印'),[]);
assert.equal(layer('R11657','干预')[0][1],'年寅');
assert.equal(layer('R11657','干预')[0][3],'日申');
assert.equal(layer('R9115','干预')[0][3],'月辛');
for (const key of ['制印','旁路']) assert.equal(layer('R9115',key)[0][1],'时申');
assert.deepEqual(states('R7219','制印'),['提及','不能']);
assert.deepEqual(states('R7219','旁路'),['提及']);
assert.deepEqual(states('R8791','制印'),['不坏']);
assert.deepEqual(states('R2154','财力'),['有','有若无']);
assert.deepEqual(states('R2850','引财'),['无从']);
assert.deepEqual(states('R7869','取舍'),['可用']);
assert.deepEqual(states('R1890','制印'),['足']);
assert.deepEqual(states('R2626','制印'),['初观','不能']);
assert.deepEqual(states('R3848','制印'),['不能']);
assert.deepEqual(states('R11703','制印'),['足']);
assert.deepEqual(states('R7461','财力'),['太重']);
assert.equal(states('N','定性').length,9);
assert.equal(form(get('MX').chart).hidden.length,2);
assert.deepEqual(states('MX','制印'),['无财以破']);
assert.deepEqual(states('ZX','制印'),['暗损']);
assert.equal(get('QS').chart,undefined);
assert.equal(layer('QU','干预')[0][0],'壬运');
assert.equal(layer('BX','制印')[0][0],'戊运亥年亥月申日申时');
assert.deepEqual(states('YS','定性'),['待校']);
assert.deepEqual(states('WX','化局'),['不化']);
assert.notEqual(get('WX').chart,get('AS').chart);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    assert.equal(blocks.length,511);
    assert.deepEqual(screen(blocks).map(b => [b.number,b.chart,b.tags]),ren.map(s => [+s.定位,s.四柱,s.入口]));
    for (const r of rows.filter(r => ['ren','original','theory'].includes(r.source))) {
        const i = +r.locator.split('@')[1], passage = lines[i - 1];
        if (r.chart) assert.equal(blocks.find(b => b.chapter + '@' + b.number === r.locator).chart,r.chart);
        else if (i === 7381) assert.ok(passage.startsWith('任氏日：财神不真'));
        else assert.ok(passage.startsWith(r.source === 'original' ? '〈原注' : '〈任氏曰'));
        for (const c of r.claims) assert.ok(passage.includes(c[6]),r.id + ': ' + c[6]);
    }
}
console.log('R61: 63 charts, 86 readings, 243 claims, 11 repeated charts, 39 structural hits.');
