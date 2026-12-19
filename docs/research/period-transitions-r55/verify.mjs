import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build as previous } from '../multiple-remedies-r54/graph.mjs';
import { screen } from './screen.mjs';
import { build, review, comparisons, seen, readings } from './graph.mjs';

const g = structuredClone(build()), old = structuredClone(previous());
const rows = review(g);
const byId = id => rows.find(r => r.id === id);
const group = id => g.charts[byId(id).chart];
const observation = (id,i) => group(id)['R55-' + id + '-' + i];
assert.equal(Object.keys(g.charts).length,184);
assert.equal(rows.length,40);
assert.equal(rows.filter(r => r.chart).length,30);
assert.equal(rows.filter(r => r.chart && r.obs.some(o => o[1].length === 2 && o[2] !== '预断')).length,20);
assert.equal(rows.flatMap(r => r.obs).length,97);
const paths = rows.flatMap(r => r.paths ?? []);
assert.equal(paths.length,15);
assert.equal(paths.filter(p => p[2] === '明指').length,6);
for (const domain of ['charts','statements']) {
    for (const [key,nodes] of Object.entries(old[domain]))
        for (const [id,node] of Object.entries(nodes)) assert.deepEqual(g[domain][key][id],node);
    for (const [key,nodes] of Object.entries(g[domain]))
        for (const l of links(nodes)) assert.ok(nodes[l.to],key + '/' + l.to);
}
for (const r of readings) {
    assert.deepEqual(byId(r.id),r);
    const id = 'R55-' + r.id;
    const nodes = r.chart ? g.charts[r.chart] : g.statements[id];
    const refs = nodes[id].refs, e = nodes[refs.evidence];
    assert.equal(e.independentEligible,false);
    assert.equal(e.group,'既见');
    assert.equal(e.route,'证据优先');
    assert.ok(e.voice && e.url && e.edition && e.quote);
    if (r.chart) assert.ok(seen.some(s => s.四柱 === r.chart && s.处置 === r.id));
    else assert.ok(r.obs.every(o => !o[0] && !o[1] && o[2] === '论法'));
    for (const key of refs.observations) {
        const o = nodes[key];
        assert.equal(o.refs.evidence,e.id);
        for (const m of o.refs.members.map(k => nodes[k])) {
            if (m.kind === 'participant') continue;
            assert.equal(m.kind,'period-participant');
            const context = nodes[o.refs.context];
            assert.ok(m.refs.context === context.id || m.refs.context === context.refs.parent);
        }
    }
    for (const key of refs.paths ?? []) {
        const p = nodes[key], o = nodes[p.refs.observation], path = nodes[p.refs.path];
        assert.equal(o.level,'作用');
        assert.equal(o.refs.evidence,p.refs.evidence);
        assert.deepEqual([path.refs.from,path.refs.to],o.refs.members);
    }
}
assert.equal(seen.length,131);
assert.equal(new Set(seen.map(s => s.四柱)).size,131);
const screened = seen.filter(s => s.来源 === '任' && s.入口 !== 'R54回访');
assert.equal(screened.length,124);
assert.deepEqual(['岁','变','章'].map(c => screened.filter(s => s.入口.includes(c)).length),[64,69,6]);
for (const s of seen.filter(s => s.处置 !== '外筛')) assert.equal(byId(s.处置).chart,s.四柱);

// The same character can refer to a natal participant, a luck pillar, or a year.
const [run,year] = observation('R5882',1).refs.members;
assert.notEqual(run,year);
assert.equal(group('R5882')[run].layer,'运');
assert.equal(group('R5882')[year].layer,'岁');
assert.equal(observation('R12109',1).refs.members[1],'s3');
assert.notEqual(observation('R12109',1).refs.members[0],'s3');
const [bing,geng] = observation('R13161',0).refs.members;
assert.equal(group('R13161')[bing].layer,'岁');
assert.equal(group('R13161')[geng].layer,'运');
assert.notEqual(geng,'s3');
assert.equal(observation('R2672',1).refs.members[1],observation('R2672',2).refs.members[1]);
assert.notEqual(observation('R2672',1).refs.context,observation('R2672',2).refs.context);
assert.equal(observation('R11129',1).refs.members.length,4);
assert.ok(!byId('R11129').paths);
assert.deepEqual(byId('R6396').obs.map(o => o[2]),['根气','作用','根气','整体']);
assert.deepEqual(byId('R13095').obs.map(o => o[2]),['异说','否定','作用']);
assert.equal(new Set([0,1,2].map(i => observation('R13095',i).refs.context)).size,1);
assert.deepEqual(byId('R13095').paths,[[2,'克','明指']]);
assert.equal(observation('R10507',0).refs.members.length,0);
assert.ok(!group('R9405')[observation('R9405',1).refs.context].refs.parent);
const pairs = comparisons(g);
assert.equal(pairs.length,7);
assert.deepEqual(pairs.filter(p => p.sharedLabel).map(p => p.id).sort(),['R9735','W2']);
assert.ok(pairs.filter(p => p.sharedLabel).every(p => p.groups.every(x => x.levels.join() === '事件')));
assert.deepEqual(pairs.find(p => p.id === 'W2').groups.map(x => x.year),['庚午','壬申']);
assert.equal(pairs.find(p => p.id === 'R12315').sharedLabel,null);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    assert.deepEqual(screen(blocks).map(b => [b.number,b.chart,b.cues]),
        screened.map(s => [+s.定位,s.四柱,s.入口]));
    for (const r of rows.filter(r => r.source === 'ren')) {
        const n = Number(r.locator.split('@')[1]);
        if (r.chart) assert.equal(blocks.find(b => b.chapter + '@' + b.number === r.locator).chart,r.chart);
        for (const o of r.obs) assert.ok(lines[n-1].includes(o[4]),r.id + ': ' + o[4]);
    }
    const pillars = n => lines.slice(n-20,n-1).join('').replace(/\s+/g,'');
    assert.ok(pillars(6396).includes('甲戌癸酉壬申辛未'));
    assert.ok(lines[6395].indexOf('壬运') < lines[6395].indexOf('癸酉'));
    assert.ok(pillars(13161).includes('辛卯庚寅己丑'));
}
console.log('R55: 30 charts, 10 statements, 97 observations, 15 paths, 7 multi-year records.');
