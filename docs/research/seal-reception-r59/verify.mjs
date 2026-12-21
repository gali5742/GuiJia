import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../control-mediation-r58/graph.mjs';
import { adjacent, screen } from './screen.mjs';
import { build, review, compare, chain, recipients, seen, readings } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const nodes = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R59-' + id];
const layer = (id,key) => get(id).claims.filter(c => c[5] === key);
const states = (id,key) => layer(id,key).map(c => c[4]);
assert.equal(Object.keys(graph.charts).length,292);
assert.equal(rows.length,91);
assert.equal(rows.filter(r => r.prior).length,13);
assert.equal(cases.length,86);
assert.equal(new Set(cases.map(r => r.chart)).size,81);
assert.equal(rows.flatMap(r => r.claims).length,229);
assert.equal(compare(graph).length,5);
assert.equal(seen.length,92);
assert.equal(new Set(seen.map(r => r.四柱)).size,89);
const ren = seen.filter(r => r.来源 === 'ren');
assert.equal(ren.length,77);
const tagged = tag => ren.filter(r => r.入口.split('+').includes(tag));
assert.deepEqual(['年煞月印','受词','乙日未月','甲日子月','甲日寅月','专题对照'].map(t => tagged(t).length),
    [18,20,3,6,15,22]);
for (const domain of ['charts','statements']) {
    for (const [key,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,group] of Object.entries(graph[domain]))
        for (const ref of links(group)) assert.ok(group[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const group = nodes(r.id), refs = group['R59-' + r.id].refs, e = group[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.locator);
    assert.equal(e.quote,r.claims.map(c => c[6]).join('……'));
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.记录.split(',').includes(r.id)));
    else assert.ok(!Object.values(group).some(n => n.kind === 'participant'));
    if (refs.prior) assert.equal(group[refs.prior].kind,'control-mediation-review');
    for (const key of refs.claims) {
        assert.equal(group[key].refs.evidence,e.id);
        assert.ok(group[key].quote && group[key].layer && group[key].state && group[key].action);
    }
}
for (const s of seen.filter(s => s.记录 !== '外筛'))
    for (const id of s.记录.split(',')) assert.equal(get(id).chart,s.四柱);
for (const s of ren) assert.equal(adjacent(s.四柱),s.入口.includes('年煞月印'));

// The lexical panel is exhaustively assigned by bound recipient, never by role proximity.
const terms = recipients(graph);
assert.equal(terms.length,20);
assert.deepEqual(terms.map(t => t.id).sort(),tagged('受词').map(t => t.记录).sort());
const day = terms.filter(t => t.recipient === '日主');
assert.equal(day.length,9);
const ids = (panel,kind) => panel.filter(t => t.claim[5] === kind).map(t => t.id).sort();
assert.deepEqual(ids(day,'受生'),['R11819','R11839','R9625']);
assert.deepEqual(ids(day,'纳'),['R10141','R12375']);
assert.deepEqual(ids(day,'得生'),['R10557']);
assert.deepEqual(ids(day,'逢生'),['R5112','R5298','R7149']);
const other = terms.filter(t => t.recipient === '他者');
assert.equal(ids(other,'纳').length,8);
assert.deepEqual(ids(other,'得生'),['R10795','R11793','R7617']);
assert.deepEqual(states('R11819','受生'),['受']);
assert.deepEqual(states('R11839','受生'),['不受']);
assert.equal(nodes('R11819')['R59-R11819-c2'].refs.from,'R59-R11819-原局-亥水');
assert.equal(layer('R11839','根气')[0][3],'丙丁');
assert.equal(layer('R5298','逢生')[0][0],'壬申运');
assert.deepEqual(states('R9625','上游'),['明言']);
assert.deepEqual(states('R9625','受生'),['不受']);
assert.deepEqual(states('R3720','受生'),[]);
assert.deepEqual(states('R11885','条件'),['无','设例']);
assert.equal(nodes('R5154')['R59-R5154-c0'].refs.to,'b2');
assert.equal(nodes('R5154')['R59-R5154-c2'].refs.to,'s2');
assert.equal(nodes('R11063')['R59-R11063-c1'].refs.to,'s3');
assert.equal(nodes('R10905')['R59-R10905-c1'].refs.to,'s1');
const panel = chain(graph);
assert.deepEqual(panel.map(t => t.id).sort(),tagged('年煞月印').map(t => t.记录).sort());
assert.deepEqual(panel.filter(t => t.supply.length).map(t => t.id).sort(),['R12521','R4034','R4648','R7617']);
assert.equal(panel.flatMap(t => t.reception).length,0);
assert.equal(panel.filter(t => !t.supply.length && t.upstream.length).length,10);
assert.deepEqual(states('R6042','供给'),['似乎','不能']);
assert.deepEqual(states('R8701','供给'),['不能']);
assert.deepEqual(states('R4688','上游'),['可通']);
assert.deepEqual(states('R4688','供给'),['不通']);
assert.deepEqual(states('R10081','扶助'),['助起']);
assert.equal(layer('R3430','供给')[0][0],'甲寅乙卯');
assert.deepEqual(layer('R12889','旁路').map(c => c[1]),['年亥','癸']);
assert.deepEqual(states('NS','供给'),['不生']);
assert.deepEqual(states('NX','供给'),[]);
assert.equal(get('R10507').chart,get('R10527').chart);
assert.deepEqual(states('R12607','取用'),['真神']);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    assert.equal(blocks.length,511);
    assert.deepEqual(screen(blocks).map(b => [b.number,b.chart,b.tags]),ren.map(s => [+s.定位,s.四柱,s.入口]));
    for (const r of rows.filter(r => !r.source.startsWith('z-'))) {
        const i = +r.locator.split('@')[1], passage = lines[i - 1];
        if (r.chart) assert.equal(blocks.find(b => b.chapter + '@' + b.number === r.locator).chart,r.chart);
        else assert.ok(passage.startsWith(r.source === 'original' ? '〈原注' : '〈任氏曰'));
        for (const c of r.claims) assert.ok(passage.includes(c[6]),r.id + ': ' + c[6]);
    }
}
console.log('R59: 81 charts, 91 readings, 229 claims, 18 adjacent chains, 20 recipient mentions (9 day stems).');
