import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { competitionGraph, contexts } from '../generation-restraint-r50/graph.mjs';
import { mediationGraph, reviews, readings, seen } from './graph.mjs';

export function route(r) {
    const tags = [];
    if (r.chapter === '二十、通关') tags.push('通关篇');
    if (['子','午','卯','酉'].every(b => r.chart.includes(b))) tags.push('四正');
    if ([2402,4648,11637,12567,12935].includes(r.number)) tags.push('R50旁证');
    if (/印.{0,6}无根|无根.{0,6}印|无根.{0,8}不能生|不能生.{0,6}无根|印.{0,3}被合|印.{0,4}合去|印.{0,5}合住/.test(r.passage)) tags.push('根合旁检');
    if (/不能化杀|不能化煞|化杀生身|化煞生身|不克.{0,6}生|贪生|转生|辗转相生|流通之妙|化杀无|无生化之情|泄杀生身|生印.{0,5}生身|印.{0,3}不能生身|引通|财.{0,6}官.{0,6}印|不.{0,1}[坏伤破克]印|杀.{0,3}不.{0,1}攻身/.test(r.passage)) tags.push('词检');
    return tags.join('、');
}

const graph = structuredClone(mediationGraph());
const previous = structuredClone(competitionGraph());
const rows = reviews(graph);
const get = id => rows.find(r => r.id === 'R51-' + id);
const ids = test => rows.filter(test).map(r => r.id.slice(4)).sort();
assert.equal(rows.length,26);
assert.equal(new Set(rows.map(r => r.chart)).size,18);
assert.equal(seen.length,48);
assert.equal(new Set(seen.map(r => r.四柱)).size,48);
assert.equal(new Set(rows.map(r => r.id)).size,readings.length);
assert.deepEqual(ids(r => r.prior).map(id => parseInt(id,10)).sort(),contexts.map(c => c.line).sort());
for (const domain of ['charts','statements']) {
    for (const [key,old] of Object.entries(previous[domain]))
        for (const [id,n] of Object.entries(old)) assert.deepEqual(graph[domain][key][id],n);
    for (const [key,nodes] of Object.entries(graph[domain])) {
        for (const e of links(nodes)) assert.ok(nodes[e.to],key + ': ' + e.to);
        for (const n of Object.values(nodes).filter(n => n.study === 'R51')) {
            assert.equal(n.group,'既见');
            assert.equal(n.route,'证据优先');
            assert.equal(n.independentEligible,false);
            assert.ok(n.voice && n.quote && n.locator && n.url);
        }
    }
}
for (const r of readings) {
    const row = get(r.id), nodes = graph.charts[r.chart], refs = nodes[row.id].refs;
    assert.ok(seen.some(s => s.四柱 === row.chart));
    assert.deepEqual([row.chart,row.scope,row.locator,row.quote,row.basis],
        [r.chart,r.scope,r.locator,r.quotes.join('……'),r.basis]);
    for (const side of ['incoming','outgoing','direct']) {
        if (r[side] === '旧') {
            assert.equal(refs[side],nodes[refs.prior].refs[side === 'direct' ? 'restraint' : 'generation']);
            assert.equal(row.priorQuote,nodes[nodes[refs[side]].refs.evidence].quote);
            continue;
        }
        assert.deepEqual(row[side],r[side]);
        if (r[side]) assert.equal(nodes[refs[side]].refs.evidence,refs.evidence);
    }
    if (r.clash) assert.deepEqual(row.clash,r.clash.slice(0,3));
    if (refs.intervention) {
        const link = nodes[refs.intervention];
        assert.equal(r.clash[2],'已行');
        assert.deepEqual(link.refs,{ cause: refs.clash,affectedPath: nodes[refs.outgoing].refs.path,evidence: refs.evidence });
    }
    if (refs.connection) assert.ok(row.quote.includes(nodes[refs.connection].wording));
}
const two = r => [r.incoming,r.outgoing].every(x => x?.[1] === '生' && x[3] === '已行');
assert.deepEqual(ids(two),['12521','3962','4648','4648-xu']);
for (const row of rows.filter(two)) {
    const nodes = graph.charts[row.chart], refs = nodes[row.id].refs;
    const [a,b,c] = ['incoming','outgoing','direct'].map(s => nodes[nodes[refs[s]].refs.path].refs);
    assert.equal(a.to,b.from);
    assert.deepEqual(c,{ from: a.from,to: b.to });
    assert.equal(row.direct[3],'未断');
}
assert.equal(get('4648-xu').clash[2],'未行');
assert.equal(get('4648-water').direct[3],'未行');
assert.equal(get('4648-water').outgoing[3],'未断');
assert.notEqual(get('4648').voice,get('4648-xu').voice);
assert.notEqual(get('xue-shen').voice,get('xue-xu').voice);
assert.deepEqual(ids(r => r.clash?.[2] === '已行'),['1656','1656-xu','2048','2048-xu']);
assert.deepEqual([get(1656).direct[3],get(1656).outgoing[3]],['已行','未行']);
assert.equal(get(4596).incoming,null);
assert.equal(get('4596-luck').incoming[1],'受泄于');
assert.equal(get(4668).outgoing[0],'寅亥合');
assert.deepEqual([4688,'4688-luck',4708].map(id => [get(id).connection,get(id).direct[3]]),
    [['不通','已行'],['可通','未断'],['不通','未断']]);
assert.deepEqual([6042,'6042-final'].map(id => get(id).outgoing[3]),['初评','不能']);
assert.deepEqual(get(12935).outgoing,['月寅','生','火','能']);
assert.equal(get(12935).direct[2],'时丙');
assert.equal(get('2048-xu').direct[2],'印之根');
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    assert.deepEqual(blocks.filter(route).map(r => [r.number,r.chapter,r.chart,route(r)]),
        seen.filter(s => s.评语行 !== '—').map(s => [+s.评语行,s.篇目,s.四柱,s.检索]));
    for (const r of readings.filter(r => r.book === 'ren')) {
        const b = blocks.find(b => b.number === parseInt(r.id,10));
        assert.deepEqual([b.chart,b.chapter + '@' + b.number],[r.chart,r.locator]);
        for (const quote of r.quotes) assert.ok(b.passage.includes(quote),r.id + ': ' + quote);
    }
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    for (const n of [4626,4628]) {
        const id = 'R51-' + n;
        assert.ok(lines[n-1].includes(graph.statements[id][id].quote));
    }
}
console.log('R51: 48 seen, 26 readings on 18 charts, 4 paired generation readings, no implicit cancellation.');
