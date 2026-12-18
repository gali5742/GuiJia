import assert from 'node:assert/strict';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { clashGraph, seen as r52 } from '../clash-paths-r52/graph.mjs';
import { build, reviews, returns, readings, seen } from './graph.mjs';

const graph = structuredClone(build()), old = structuredClone(clashGraph());
const rows = reviews(graph);
const get = key => rows.find(r => r.id === 'R53-' + key);
const nodes = key => graph.charts[get(key).chart];
const rel = (key,slot) => nodes(key)['R53-' + key + '-' + slot];
assert.equal(seen.length,83);
assert.equal(new Set(seen.map(r => r.四柱)).size,83);
assert.equal(seen.filter(r => r52.some(s => s.四柱 === r.四柱)).length,65);
assert.equal(rows.length,30);
assert.equal(new Set(rows.map(r => r.chart)).size,30);
assert.equal(readings.filter(r => r.source === 'xu').length,18);
assert.equal(readings.filter(r => r.source === 'ren').length,12);
assert.equal(rows.flatMap(r => r.links).length,22);
assert.equal(rows.filter(r => r.path).length,4);
for (const domain of ['charts','statements']) {
    for (const [chart,original] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(original)) assert.deepEqual(graph[domain][chart][id],node);
    for (const [chart,group] of Object.entries(graph[domain])) {
        for (const e of links(group)) assert.ok(group[e.to],chart + ': ' + e.to);
        for (const n of Object.values(group).filter(n => n.study === 'R53')) {
            assert.equal(n.independentEligible,false);
            assert.equal(n.route,'证据优先');
            assert.equal(n.group,'既见');
            assert.ok(n.locator && n.quote && n.voice && n.url);
        }
    }
}
for (const s of seen) assert.equal(s.处置 === '入图',rows.some(row => row.chart === s.四柱));
for (const r of readings) {
    const row = get(r.id), group = nodes(r.id), refs = group[row.id].refs;
    assert.ok(seen.some(s => s.出处 === r.locator && s.四柱 === r.chart));
    for (const k of ['chart','stage','locator','basis','focus','partner','trigger','links','path','prior'])
        assert.deepEqual(row[k],r[k],r.id + ' ' + k);
    assert.equal(row.quote,r.quotes.join('……'));
    for (const key of refs.links) {
        const { cause,affectedRelation,evidence } = group[key].refs;
        assert.equal(evidence,refs.evidence);
        for (const id of [cause,affectedRelation]) {
            assert.equal(group[id].refs.evidence,evidence);
            assert.equal(group[id].kind,'context-relation');
        }
    }
}
// A single meeting cannot be expanded into pairwise authorizations.
assert.deepEqual(rel('X60','partner').refs.members,['b3','b1','b2']);
for (const id of ['X70','X75','X77']) {
    const a = rel(id,'focus').refs.members.find(k => k.endsWith('未定位'));
    const b = rel(id,'partner').refs.members.find(k => k.endsWith('未定位'));
    assert.notEqual(a,b);
    assert.equal(nodes(id)[a].refs.candidates.length,2);
    assert.deepEqual(nodes(id)[a].refs.candidates,nodes(id)[b].refs.candidates);
}
assert.deepEqual(rel('X72','partner').refs.members,['b3','b0']);
assert.deepEqual(rel('X72','focus').refs.members,['b1','b2']);
assert.equal(get('X72').links[0][1],'可能引起');
assert.equal(get('X99').trigger[1],'终态未断');
assert.deepEqual(rel('X99','partner').refs.members.map(k => nodes('X99')[k].refs.branch),['b3','b2']);
assert.equal(get('X107').focus[1],'似可解');
assert.equal(get('X107').trigger[1],'未解');
assert.equal(get('R2008').partner[1],'仅形式');
assert.equal(get('R1866').focus[1],'俗论');
assert.equal(get('R5492').trigger[1],'未断');
for (const id of ['R9495','R8377','R2200','R9135']) assert.deepEqual(get(id).links,[]);
assert.deepEqual(rows.filter(r => r.links.some(l => l[1] === '复引')).map(r => r.id).sort(),
    ['R53-X70','R53-X75','R53-X83','R53-X85','R53-X87']);
const chains = returns(graph).sort((a,b) => a.id.localeCompare(b.id));
assert.deepEqual(chains.map(r => r.id),['R53-X83','R53-X85','R53-X87']);
assert.equal(chains[0].relief,null);
assert.deepEqual(chains.slice(1).map(r => [r.sharedWithTarget,r.sharedWithCause]),
    [[['月午'],['日戌']],[['月未'],['日午']]]);
for (const c of chains) {
    assert.equal(new Set([...c.target,...c.cause]).size,4);
    const n = graph.charts[c.chart][c.id];
    assert.equal(n.stage,'原局');
    assert.ok(!n.refs.function);
}
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    const matches = blocks.filter(b => /冲|刑/.test(b.passage) && /会|合|解/.test(b.passage));
    assert.equal(matches.length,64);
    assert.deepEqual(matches.map(b => [b.chapter + '@' + b.number,b.chart]),
        seen.filter(r => r.出处.includes('@')).map(s => [s.出处,s.四柱]));
    for (const r of readings.filter(r => r.source === 'ren')) {
        const passage = matches.find(b => b.number === +r.id.slice(1)).passage;
        for (const quote of r.quotes) assert.ok(passage.includes(quote),r.id + ': ' + quote);
    }
}
console.log('R53: 83 seen, 30 charts, 22 annotated links, 3 returns including 2 explicit potential remedies.');
