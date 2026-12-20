import assert from 'node:assert/strict';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../counter-intervention-r56/graph.mjs';
import { screen, form, inventory } from './screen.mjs';
import { build, review, counts, compare, hiddenMonth, visiblePairs, seen, readings } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(previous());
const rows = review(graph), cases = rows.filter(r => r.chart);
const get = id => rows.find(r => r.id === id);
const nodes = id => get(id).chart ? graph.charts[get(id).chart] : graph.statements['R57-' + id];
const claim = (id,i=0) => nodes(id)['R57-' + id + '-c' + i];
assert.equal(Object.keys(graph.charts).length,235);
assert.equal(rows.length,73);
assert.equal(cases.length,69);
assert.equal(new Set(cases.map(r => r.chart)).size,56);
assert.equal(rows.flatMap(r => r.claims).length,90);
assert.equal(compare(graph).length,10);
assert.equal(seen.length,127);
assert.equal(new Set(seen.map(r => r.四柱)).size,111);
const ren = seen.filter(r => r.来源 === 'ren');
assert.equal(ren.length,80);
assert.deepEqual(['双透','时食月藏','词'].map(tag => ren.filter(r => r.入口.includes(tag)).length),[41,12,45]);
assert.equal(hiddenMonth().length,12);
const visible = visiblePairs(graph);
assert.equal(visible.length,41);
assert.deepEqual(Object.fromEntries([...new Set(visible.map(v => v.verdict))].map(k =>
    [k,visible.filter(v => v.verdict === k).length])),
    { 明制:10,能制:6,不能制:3,紧制:1,取用:1,不抗:1,未断:19 });
assert.equal(visible.find(v => v.id === 'R2514').claims.length,0);
assert.equal(visible.find(v => v.id === 'R7567').verdict,'不能制');
assert.equal(visible.find(v => v.id === 'R8721').claims.length,2);
for (const r of ren) {
    const { food,killer,hourToMonth } = form(r.四柱);
    assert.equal(r.入口.includes('双透'),Boolean(food.length && killer.length));
    assert.equal(r.入口.includes('时食月藏'),hourToMonth);
    assert.equal(r.时食月藏复核 !== '—',hourToMonth);
}
for (const domain of ['charts','statements']) {
    for (const [key,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][key][id],node);
    for (const [key,group] of Object.entries(graph[domain]))
        for (const ref of links(group)) assert.ok(group[ref.to],key + '/' + ref.to);
}
for (const r of readings) {
    assert.deepEqual(get(r.id),r);
    const group = nodes(r.id), refs = group['R57-' + r.id].refs, e = group[refs.evidence];
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.equal(e.independentEligible,false);
    assert.ok(e.url && e.edition && e.voice && e.quote && e.locator);
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.记录.split(',').includes(r.id)));
    else assert.ok(!Object.values(group).some(n => n.kind === 'participant'));
    for (const key of refs.claims) assert.equal(group[key].refs.evidence,e.id);
}
for (const s of seen.filter(s => s.记录 !== '外筛'))
    for (const id of s.记录.split(',')) assert.equal(get(id).chart,s.四柱);

// Position, capacity, effective control and appropriateness are separate judgments.
assert.deepEqual(get('R2878').claims[0].slice(1,3),get('R2898').claims[0].slice(1,3));
assert.equal(claim('R2898').degree,'无力');
assert.equal(claim('R12743').verdict,'不能制');
assert.deepEqual(get('R7567').claims.map(c => c[3]),['初说','不能制']);
assert.deepEqual(get('R8721').claims.map(c => c[3]),['初说','明制','明制']);
assert.equal(claim('R8721',2).refs.to,'s3');
assert.equal(claim('R8721',2).degree,'未断');
assert.equal(claim('R4054',1).verdict,'未断');
assert.equal(claim('R3106').verdict,'无制');
assert.equal(claim('R3106',1).stage,'乙卯运');
for (const [renId,xuId] of [['R5278','XA'],['R5298','XB']]) {
    assert.equal(get(renId).chart,get(xuId).chart);
    assert.equal(claim(renId).degree,'未断');
    assert.notEqual(claim(xuId).degree,'未断');
}
assert.deepEqual(form(get('CX').chart).hidden,['月卯藏乙','时未藏乙']);
assert.ok(form(get('YX').chart).hourToMonth);
assert.equal(form(get('R10053').chart).hourToMonth,false);
assert.equal(claim('CL').verdict,'质疑');
assert.equal(claim('CL').refs.to,'b1');
assert.equal(nodes('CX')[claim('CX').refs.to].wording,'煞');
assert.equal(inventory(get('ZS').chart)['年戊'],'伤官');
assert.equal(claim('ZS').refs.from,'s0');
assert.equal(nodes('ZX')[claim('ZX').refs.from].wording,'四土');
assert.equal(claim('TS').degree,'未断');
assert.equal(claim('TX').degree,'太过');
assert.equal(nodes('R5238')[claim('R5238').refs.to].actorKey,'hidden:3:亥:壬:0');
assert.equal(nodes('R5238')[claim('R5238').refs.from].wording,'四食');
const quantities = counts(graph);
assert.deepEqual(quantities.map(q => [q.food.length,q.hurting.length,q.killer.length]),
    [[3,1,1],[4,0,1],[2,2,2],[3,2,5],[4,0,2],[1,0,5],[1,0,5]]);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    const filtered = screen(blocks);
    assert.deepEqual(filtered.map(b => [b.number,b.chart,b.tags]),ren.map(r => [+r.定位,r.四柱,r.入口]));
    const passage = id => blocks.find(b => b.chapter + '@' + b.number === get(id).locator).passage;
    for (const r of cases.filter(r => r.source === 'ren')) {
        assert.equal(filtered.find(b => b.chapter + '@' + b.number === r.locator).chart,r.chart);
        for (const c of r.claims) assert.ok(passage(r.id).includes(c[6]),r.id + ': ' + c[6]);
    }
    for (const q of quantities) assert.ok(passage(q.id).includes(q.wording),q.id);
    assert.ok(passage('R2898').includes('制杀有权'));
    assert.ok(passage('R2898').includes('壬水亦紧制杀'));
}
console.log('R57: 56 charts, 73 readings, 90 claims, 10 same-chart comparisons, 7 quantity checks.');
