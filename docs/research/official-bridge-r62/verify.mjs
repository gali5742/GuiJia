import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../wealth-intervention-r61/graph.mjs';
import { screen } from './screen.mjs';
import { build, review, compare, panel, panels, inventoryPanel, paths, readings, seen } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const nodes = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R62-' + id];
const layer = (id,key) => get(id).claims.filter(c => c[5] === key);
const states = (id,key) => layer(id,key).map(c => c[4]);
assert.equal(Object.keys(graph.charts).length,363);
assert.equal(rows.length,92);
assert.equal(cases.length,85);
assert.equal(new Set(cases.map(r => r.chart)).size,63);
assert.equal(rows.filter(r => r.prior).length,12);
assert.equal(rows.flatMap(r => r.claims).length,293);
assert.equal(compare(graph).length,16);
assert.equal(seen.length,141);
assert.equal(new Set(seen.map(s => s.四柱)).size,103);
const ren = seen.filter(s => s.来源 === 'ren' && s.入口 !== '回指');
assert.equal(ren.length,47);
assert.deepEqual(['财官印三透','财杀印三透','通关章','词','对读'].map(t =>
    ren.filter(s => s.入口.split('+').includes(t)).length),[13,11,4,13,11]);
assert.equal(seen.filter(s => s.来源.startsWith('z')).length,84);
assert.equal(seen.filter(s => s.记录 === '外筛').length,61);
for (const domain of ['charts','statements']) {
    for (const [key,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,group] of Object.entries(graph[domain]))
        for (const ref of links(group)) assert.ok(group[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const group = nodes(r.id), refs = group['R62-' + r.id].refs, e = group[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.locator);
    assert.equal(e.quote,r.claims.map(c => c[6]).join('……'));
    if (r.source === 'scan') assert.ok(e.url.endsWith('#page=' + r.locator.match(/\d+/)[0]));
    if (r.source.startsWith('z')) assert.ok(e.url.endsWith('/0' + r.source.slice(1,3) + '/'));
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.来源 === r.source.split('-')[0] && s.记录.split(',').includes(r.id)));
    else assert.ok(!Object.values(group).some(n => n.kind === 'participant'));
    if (refs.prior) assert.equal(group[refs.prior].kind,'wealth-intervention-review');
    for (const key of refs.claims) {
        assert.equal(group[key].refs.evidence,e.id);
        assert.ok(group[key].quote && group[key].layer && group[key].state && group[key].action);
    }
}
for (const s of seen.filter(s => s.记录 !== '外筛'))
    for (const id of s.记录.split(',')) assert.equal(get(id).chart,s.四柱);
for (const [key,ids] of Object.entries(panels)) assert.deepEqual(panel(graph,key).map(r => r.id),ids);

const slices = paths(graph);
assert.equal(slices.length,164);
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
            assert.equal(c.refs.evidence,'R62-' + row.id + '-e');
            assert.equal(c.layer,slot === '其他' ? entry.layer : slot);
            assert.deepEqual([c.stage,entry.from,entry.action,entry.to,entry.state,entry.layer,entry.quote],
                get(row.id).claims[Number(entry.node.split('-c').at(-1))]);
        }
    }
}
assert.equal(references.size,293);

// Co-mention is a retrieval index only. Hypotheses and first impressions are retained.
const triple = r => ['财官','官印','印身'].every(k => r.slots[k].length);
assert.deepEqual(slices.filter(triple).map(r => r.id + '/' + r.stage).sort(),
    ['YP/原局','HX/原局','R4648/原局','F199/原局','R6042/初观','F242/初观','C/三贴','F236/三贴'].sort());
const inventory = inventoryPanel(graph);
assert.equal(inventory.length,24);
assert.equal(inventory.flatMap(r => r.stages).filter(triple).length,0);
for (const r of inventory) {
    const { wealth,official,killer,seal } = r.form;
    assert.ok(wealth.length && seal.length && official.length + killer.length === 1);
    assert.deepEqual(r.stages,paths(graph,r.id));
}
assert.equal(get('BACK').chart,get('R4782').chart);
assert.equal(get('BACK').locator,get('R4802').locator);
assert.notEqual(get('BACK').chart,get('R4802').chart);
assert.deepEqual(states('BACK','财印'),['逢冲']);
assert.deepEqual(states('R4782','财印'),['不冲']);
assert.deepEqual(states('R4648','财印'),['待校','不伤']);
assert.deepEqual(states('F199','财印'),['不克']);
assert.deepEqual(states('R4688','通关'),['不通','可']);
assert.deepEqual(states('R4708','通关'),['未通']);
assert.deepEqual(states('R6276','通关'),['明言','不得']);
assert.deepEqual(states('R9625','印身'),['不受']);
assert.deepEqual(states('R6042','印身'),['初观','不能']);
assert.deepEqual(selected('R10277','复判').官印,[]);
assert.equal(selected('R12627','原局').财官[0].from,'年壬');
assert.equal(selected('R12627','原局').财印[0].from,'年壬');
assert.deepEqual(states('R8305','官印'),[]);
assert.deepEqual(states('R8791','财官'),[]);
assert.deepEqual(states('R8185','财印'),['不伤']);
assert.deepEqual(selected('R8353','原局').财印.map(c => c.to),['月辛','日酉']);
assert.equal(selected('R8353','戊子').财印[0].to,'日酉');
assert.equal(selected('R8353','丁亥运').财印[0].to,'月辛');
assert.deepEqual(states('HX','财印'),['不破','破']);
assert.deepEqual(selected('HX','原局').官身,[]);
assert.equal(selected('HX','设换月时').官身[0].state,'攻');
assert.deepEqual(states('XT','财印'),['不伤','破']);
assert.deepEqual(states('FS','干预'),['财去']);
assert.deepEqual(states('FX','干预'),['明言','非真']);
assert.deepEqual(selected('QU','申酉运').官印,[]);
assert.equal(selected('QU','申酉运').印化[0].state,'有化');
assert.equal(selected('QU','壬运').干预[0].state,'破用');
assert.deepEqual(selected('QU','壬运').财印,[]);
assert.deepEqual(states('XP','印化'),['无力']);
assert.deepEqual(states('XP','通关'),['取用']);
assert.deepEqual(states('DX','取舍'),['取用']);
assert.deepEqual(states('DL','取舍'),['否定']);
assert.equal(selected('ZX','原局').财印[0].state,'存食');
assert.deepEqual(states('LP','护官'),['明言']);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    assert.equal(blocks.length,511);
    assert.deepEqual(screen(blocks).map(b => [b.number,b.chart,b.tags]),ren.map(s => [+s.定位,s.四柱,s.入口]));
    for (const r of rows.filter(r => ['ren','original','theory'].includes(r.source))) {
        const i = +r.locator.split('@')[1], passage = lines[i - 1];
        if (r.id === 'BACK') {
            assert.equal(i,4802);
            assert.equal(blocks[blocks.findIndex(b => b.number === i) - 1].chart,r.chart);
        } else if (r.chart) assert.equal(blocks.find(b => b.chapter + '@' + b.number === r.locator).chart,r.chart);
        else if (i === 7381) assert.ok(passage.startsWith('任氏日：财神不真'));
        else assert.ok(passage.startsWith(r.source === 'original' ? '〈原注' : '〈任氏曰'));
        for (const c of r.claims) assert.ok(passage.includes(c[6]),r.id + ': ' + c[6]);
    }
}
console.log('R62: 63 charts, 92 readings, 293 claims, 164 source-stage groups, 24 structural hits.');
