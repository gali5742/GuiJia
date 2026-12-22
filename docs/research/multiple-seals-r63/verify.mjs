import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../official-bridge-r62/graph.mjs';
import { form, screen } from './screen.mjs';
import { build, review, compare, panel, panels, inventoryPanel, paths, contrasts, readings, seen } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const nodes = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R63-' + id];
const layer = (id,key) => get(id).claims.filter(c => c[5] === key);
const states = (id,key) => layer(id,key).map(c => c[4]);
assert.equal(Object.keys(graph.charts).length,381);
assert.equal(rows.length,92);
assert.equal(cases.length,88);
assert.equal(new Set(cases.map(r => r.chart)).size,66);
assert.equal(rows.filter(r => r.prior).length,9);
assert.equal(rows.flatMap(r => r.claims).length,205);
assert.equal(compare(graph).length,17);
assert.equal(seen.length,169);
assert.equal(new Set(seen.map(s => s.四柱)).size,126);
const ren = seen.filter(s => s.来源 === 'ren');
assert.equal(ren.length,58);
assert.deepEqual(['两透同字','两透正偏','三透同字','三透正偏','词','对读'].map(t =>
    ren.filter(s => s.入口.split('+').includes(t)).length),[21,17,3,4,12,4]);
assert.equal(seen.filter(s => s.来源.startsWith('z')).length,98);
assert.equal(seen.filter(s => s.记录 === '外筛').length,84);
for (const domain of ['charts','statements']) {
    for (const [key,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,group] of Object.entries(graph[domain]))
        for (const ref of links(group)) assert.ok(group[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const group = nodes(r.id), refs = group['R63-' + r.id].refs, e = group[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.locator);
    assert.equal(e.quote,r.claims.map(c => c[6]).join('……'));
    if (['fac','scan'].includes(r.source)) assert.ok(e.url.endsWith('#page=' + r.locator.match(/\d+/)[0]));
    if (r.source.startsWith('z')) assert.ok(e.url.endsWith('/0' + r.source.slice(1,3) + '/'));
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.来源 === r.source.split('-')[0] && s.记录.split(',').includes(r.id)));
    else assert.ok(!Object.values(group).some(n => n.kind === 'participant'));
    if (refs.prior) assert.equal(group[refs.prior].kind,'official-bridge-review');
    for (const key of refs.claims) {
        assert.equal(group[key].refs.evidence,e.id);
        assert.ok(group[key].quote && group[key].layer && group[key].state && group[key].action);
    }
}
for (const s of seen.filter(s => s.记录 !== '外筛'))
    for (const id of s.记录.split(',')) assert.equal(get(id).chart,s.四柱);
for (const [key,ids] of Object.entries(panels)) assert.deepEqual(panel(graph,key).map(r => r.id),ids);

const slices = paths(graph);
assert.equal(slices.length,138);
const selected = (id,stage) => slices.find(r => r.id === id && r.stage === stage).slots;
const references = new Set();
for (const row of slices) {
    const group = nodes(row.id);
    for (const [slot,entries] of Object.entries(row.slots)) {
        for (const entry of entries) {
            assert.ok(!references.has(entry.node));
            references.add(entry.node);
            const c = group[entry.node];
            assert.equal(c.stage,row.stage);
            assert.equal(c.refs.evidence,'R63-' + row.id + '-e');
            assert.equal(c.layer,slot === '其他' ? entry.layer : slot);
            assert.deepEqual([c.stage,entry.from,entry.action,entry.to,entry.state,entry.layer,entry.quote],
                get(row.id).claims[Number(entry.node.split('-c').at(-1))]);
        }
    }
}
assert.equal(references.size,205);

const inventory = inventoryPanel(graph);
assert.equal(inventory.length,45);
for (const r of inventory) {
    assert.equal(r.screen.split('+')[0],r.form.tag);
    assert.deepEqual(r.stages,paths(graph,r.id));
}
const reviews = contrasts(graph);
assert.equal(reviews.length,19);
for (const r of reviews) {
    assert.ok(r.gap && r.finding && r.task);
    for (const {node,claim} of r.evidence) {
        assert.equal(nodes(r.id)[node].refs.evidence,'R63-' + r.id + '-e');
        assert.equal(nodes(r.id)[node].quote,claim[6]);
    }
}
assert.deepEqual(form(get('R7501').chart).visible,[['月乙','偏印'],['时乙','偏印']]);
assert.equal(layer('R7501','干预')[0][1],'月乙');
assert.ok(!get('R7501').claims.some(c => c[1] === '时乙' || c[3] === '时乙'));
assert.deepEqual(states('R6184','取用'),['所需','所需','所需']);
assert.deepEqual(states('R6184','受损'),['反伤']);
assert.deepEqual(states('R5174','支持'),['待校','明言']);
assert.equal(layer('F215','支持')[0][1],'时卯');
assert.deepEqual(form(get('F215').chart).visible,[['时丁','偏印']]);
assert.deepEqual(states('R8401','局部'),['可备']);
assert.deepEqual(states('F339','局部'),['能辅']);
assert.equal(layer('R4688','局部')[0][1],'印');
assert.deepEqual(states('R10225','受损'),['不能']);
assert.equal(layer('R10245','局部')[0][3],'日午');
assert.deepEqual(states('R10245','受损'),['足以']);
assert.deepEqual(states('R9135','假设'),['可','反为']);
assert.equal(layer('R9135','局部')[0][3],'月申');
assert.equal(layer('R7849','局部')[0][3],'时卯');
assert.deepEqual(selected('R8353','戊子').局部.map(c => c.to),['日酉']);
assert.deepEqual(selected('R8353','丁亥运').受损.map(c => c.to),['月辛']);
assert.deepEqual(selected('R12889','癸运').干预.map(c => c.to),['年丁']);
assert.deepEqual(selected('R12889','辛运').干预.map(c => c.to),['月丙']);
assert.deepEqual(selected('R12955','戊午').干预.map(c => c.to),['月癸','年壬']);
assert.deepEqual(form(get('R3410').chart).hidden.map(([a]) => a),['日辰藏乙','时未藏乙']);
assert.deepEqual(states('XS','分工'),[]);
assert.deepEqual(layer('FS','分工').map(c => [c[1],c[3]]),[['年丁','月壬'],['时丙','官']]);
assert.deepEqual(states('Z67','分工'),states('FS','分工'));
assert.equal(get('Z66').chart,get('XS').chart);
assert.equal(get('Z67').chart,get('FS').chart);
assert.deepEqual(states('FX','条件'),['非真']);
assert.equal(get('PX').chart,undefined);
assert.deepEqual(states('PX','作用'),['仍得']);
assert.equal(get('PF').chart,get('PB').chart);
assert.notEqual(get('PF').chart,get('PU').chart);
assert.deepEqual(states('NS','作用'),['不生']);
assert.deepEqual(states('NX','作用'),[]);
assert.deepEqual(states('NT','干预'),['不化']);
assert.deepEqual(states('QL','作用'),['留用','留用']);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    assert.equal(blocks.length,511);
    assert.deepEqual(screen(blocks).map(b => [b.number,b.chart,b.tags]),ren.map(s => [+s.定位,s.四柱,s.入口]));
    for (const r of rows.filter(r => r.source === 'ren')) {
        const i = +r.locator.split('@')[1];
        assert.equal(blocks.find(b => b.chapter + '@' + b.number === r.locator).chart,r.chart);
        for (const c of r.claims) assert.ok(lines[i - 1].includes(c[6]),r.id + ': ' + c[6]);
    }
}
console.log('R63: 66 charts, 92 readings, 205 claims, 138 source-stage groups, 45 structural hits.');
