import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../multiple-seals-r63/graph.mjs';
import { candidates, screen } from './screen.mjs';
import { build, review, compare, panel, panels, inventoryPanel, paths, contrasts, readings, seen } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const nodes = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R64-' + id];
const layer = (id,key) => get(id).claims.filter(c => c[5] === key);
const states = (id,key) => layer(id,key).map(c => c[4]);
assert.equal(Object.keys(graph.charts).length,390);
assert.equal(rows.length,98);
assert.equal(cases.length,90);
assert.equal(new Set(cases.map(r => r.chart)).size,77);
assert.equal(rows.filter(r => r.prior).length,51);
assert.equal(rows.flatMap(r => r.claims).length,212);
assert.equal(compare(graph).length,13);
assert.equal(seen.length,396);
assert.equal(new Set(seen.map(s => s.四柱)).size,337);
const ren = seen.filter(s => s.来源 === 'ren');
assert.equal(ren.length,217);
assert.deepEqual(['多印','根字','变动词','对读'].map(t =>
    ren.filter(s => s.入口.split('+').includes(t)).length),[45,185,17,5]);
assert.equal(seen.filter(s => s.来源.startsWith('z')).length,171);
assert.equal(seen.filter(s => s.记录 === '外筛').length,307);
assert.deepEqual(new Set(Object.values(panels).flat()),new Set(rows.map(r => r.id)));
for (const domain of ['charts','statements']) {
    for (const [key,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,group] of Object.entries(graph[domain]))
        for (const ref of links(group)) assert.ok(group[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const group = nodes(r.id), refs = group['R64-' + r.id].refs, e = group[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.locator);
    assert.equal(e.quote,r.claims.map(c => c[6]).join('……'));
    if (['fac','scan'].includes(r.source)) assert.ok(e.url.endsWith('#page=' + r.locator.match(/\d+/)[0]));
    if (r.source.startsWith('z')) assert.ok(e.url.endsWith('/0' + r.source.slice(1,3) + '/'));
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.来源 === r.source.split('-')[0] && s.记录.split(',').includes(r.id)));
    else assert.ok(!Object.values(group).some(n => n.kind === 'participant'));
    if (refs.prior) assert.equal(group[refs.prior].kind,'multiple-seals-review');
    for (const key of refs.claims) {
        assert.equal(group[key].refs.evidence,e.id);
        assert.ok(group[key].quote && group[key].layer && group[key].state && group[key].action);
    }
}
for (const s of seen.filter(s => s.记录 !== '外筛'))
    for (const id of s.记录.split(',')) assert.equal(get(id).chart,s.四柱);
for (const [key,ids] of Object.entries(panels)) assert.deepEqual(panel(graph,key).map(r => r.id),ids);

const slices = paths(graph);
assert.equal(slices.length,137);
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
            assert.equal(c.refs.evidence,'R64-' + row.id + '-e');
            assert.equal(c.layer,slot === '其他' ? entry.layer : slot);
            assert.deepEqual([c.stage,entry.from,entry.action,entry.to,entry.state,entry.layer,entry.quote],
                get(row.id).claims[Number(entry.node.split('-c').at(-1))]);
        }
    }
}
assert.equal(references.size,212);

const reviews = contrasts(graph);
assert.equal(reviews.length,19);
for (const r of reviews) {
    assert.ok(r.gap && r.finding && r.task);
    for (const {node,claim} of r.evidence) {
        assert.equal(nodes(r.id)[node].refs.evidence,'R64-' + r.id + '-e');
        assert.equal(nodes(r.id)[node].quote,claim[6]);
    }
}
const inventory = inventoryPanel(graph);
assert.equal(inventory.length,45);
assert.equal(new Set(inventory.map(r => r.chart)).size,44);
assert.equal(inventory.filter(r => r.stages.length).length,45);
assert.deepEqual([0,1,2,3,4].map(n => inventory.filter(r => r.index.slots.length === n).length),[6,11,11,11,6]);
assert.deepEqual(inventory.filter(r => r.index.slots.length === 1).map(r => r.id),panels.单处候选);
assert.deepEqual(inventory.filter(r => r.focus !== '无根字').map(r => r.id),
    ren.filter(s => s.入口.includes('多印+根字')).map(s => s.记录));
for (const r of inventory) {
    assert.equal(graph.charts[r.chart][r.prior].kind,'multiple-seals-review');
    assert.deepEqual(r.stages,paths(graph,r.id));
    assert.equal(get(r.id).prior,r.prior);
    const { visible,slots } = r.index;
    assert.equal(new Set(slots.map(s => s.slot)).size,slots.length);
    for (const s of slots) assert.deepEqual(s.lookup.map(t => t.stem),visible.map(([stem]) => stem));
}
const index = id => candidates(get(id).chart);
assert.deepEqual(index('R3720').slots,[{slot:'年辰藏癸',role:'偏印',
    lookup:[{stem:'月癸',match:'同字'},{stem:'时癸',match:'同字'}]}]);
assert.deepEqual(index('R7849').slots.map(s => s.slot),['日辰藏乙','时卯藏乙']);
assert.deepEqual(index('BS').slots.map(s => s.slot),['年申藏壬','时申藏壬']);
assert.equal(index('R3558').slots.find(s => s.slot === '日亥藏壬').lookup[0].match,'同五行异字');
assert.equal(layer('R3558','根证')[0][3],'日亥');
assert.equal(layer('R3720','根证')[0][3],'身库');
assert.equal(layer('R12783','根证')[0][3],'日辰');
assert.deepEqual(states('R8281','根证'),['合称']);
assert.deepEqual(states('R7849','根证'),['不能','不载']);
assert.deepEqual(selected('R7849','午运').根证,[]);
assert.equal(selected('R7849','午运').支持[0].to,'时卯');
assert.equal(paths(graph,'R4414')[0].slots.根证.length,0);
assert.deepEqual(paths(graph,'R1704'),[]);
assert.equal(layer('R10141','形位')[0][3],'时申');
assert.deepEqual(states('R10141','根证'),[]);
assert.equal(index('R12441').slots.length,0);
assert.deepEqual(states('R12441','支持'),['进气']);
assert.deepEqual(states('R7501','根损'),[]);
assert.deepEqual(states('R8401','支持'),['尚存','可备']);
assert.deepEqual(states('F339','支持'),['能辅']);
assert.equal(get('PF').chart,get('PB').chart);
assert.notEqual(get('PB').chart,get('PU').chart);
assert.deepEqual(states('PB','根损'),[]);
assert.deepEqual(states('R6256','根损'),['暗伤']);
assert.deepEqual(states('R5278','根损'),[]);
assert.deepEqual(states('R2672','根损'),['拔']);
assert.equal(selected('R2672','丙午运').根证.length,0);
assert.deepEqual(states('R7869','根损'),[]);
assert.deepEqual(states('R7869','根证'),['又通']);
assert.deepEqual(states('R6396','根证'),['明言','得地']);
assert.deepEqual(states('R4968','根证'),['明言','仍得']);
assert.deepEqual(states('R4992','根证'),['仍通']);
assert.equal(selected('PZ','卯酉冲').作用[0].state,'不能');
assert.equal(selected('PZ','子午冲').根损[0].to,'印根');
assert.equal(selected('LZ','合看').根证[0].state,'仍通');
assert.deepEqual(states('R1656','根证'),[]);
assert.deepEqual(states('YW','根证'),['无根']);
assert.deepEqual(states('YW','支持'),['明言']);
assert.deepEqual(states('Z23','根证'),['亦有']);
assert.deepEqual(states('SX','根证'),['反问否定']);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    assert.equal(blocks.length,511);
    assert.deepEqual(screen(blocks),ren.map(s => [+s.定位,s.四柱,s.入口]));
    for (const r of rows.filter(r => r.source === 'ren')) {
        const i = +r.locator.split('@')[1];
        assert.equal(blocks.find(b => b.chapter + '@' + b.number === r.locator).chart,r.chart);
        for (const c of r.claims) assert.ok(lines[i - 1].includes(c[6]),r.id + ': ' + c[6]);
    }
}
console.log('R64: 77 charts, 98 readings, 212 claims, 137 source-stage groups, 45 structural hits.');
