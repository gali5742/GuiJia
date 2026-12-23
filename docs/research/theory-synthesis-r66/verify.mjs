import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { build } from '../receiving-support-r65/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { paired, matrix, exposure, overlap, check, trials, probes, design } from './audit.mjs';

const graph = build();
const before = structuredClone(graph);
const synthesis = matrix(graph);
assert.deepEqual(synthesis.map(r => r.专题),Array.from({length:21},(_,i) => 'R'+(45+i)));
const links = synthesis.flatMap(r => r.evidence);
assert.equal(links.length,43);
assert.ok(links.every(e => e.source && e.locator && e.quote));
assert.ok(synthesis.every(r => r.问题 && r.旧成果 && r.本轮裁定 && r.不能推出));
const nodes = n => synthesis[n-45].evidence.map(e => e.node);
assert.deepEqual(nodes(46).map(c => [c.state,c.attribution]),[['未行','明言因合'],['未断','未定']]);
assert.equal(nodes(47)[0].verdict,'仅相合');
assert.equal(nodes(47)[1].state,'已行');
assert.equal(nodes(49)[0].refs.affectedPath,'b0-克-b1');
assert.equal(nodes(53)[0].wording,'复引');

const a = paired(45), b = paired(46);
assert.deepEqual(a.baseline,{N:41,D:34,L:4,d:3,c:2});
assert.deepEqual(a.hypothesis,{N:41,D:9,L:4,d:2,c:2});
assert.deepEqual(b.baseline,{N:35,D:35,L:3,d:3,c:2});
assert.deepEqual(b.hypothesis,{N:35,D:23,L:3,d:2,c:2});
assert.deepEqual(a.known.map(r => r.change).sort(),['对→对','对→对','错→待定','待定→待定'].sort());
assert.deepEqual(b.known.filter(r => r.change==='对→对').map(r => r.pair),['形式','形式']);
assert.deepEqual(b.known.filter(r => r.reason==='明言因合').map(r => r.change),['错→待定']);

const {index,priorSize} = exposure(graph);
assert.equal(priorSize,633);
assert.equal(index.size,656);
assert.equal(check(index,'庚申 戊寅 丙申 乙未').near.includes('庚申|丙寅|丙申|乙未'),true);
assert.equal(check(index,'庚申、戊寅、丙申、乙未').decision,'已见表，不入新验证');
assert.deepEqual(check(index,'庚申庚辰戊辰戊午').seen,['R24@1680','R24@12687']);
assert.equal(check(new Map(),'甲子乙丑丙寅丁卯').decision,'待核原书、命例及异表来源');
assert.throws(() => check(index,'庚申 戊寅 丙申'));
assert.deepEqual(overlap().map(r => [r.first,r.firstPassages]),
    [[81,77],[47,38],[41,36],[39,30],[29,26],[20,16],[20,20]]);

const {rows,scores} = trials(graph);
const primary = rows.filter(r => ['木日','他位木'].includes(r.group));
assert.deepEqual(primary.map(r => r.id),['R9625','R10141','R10905','R11063','R11819','R11839','R13035']);
assert.deepEqual(Object.fromEntries(Object.entries(scores).map(([k,s]) => [k,s.一律受.受判受.length])),
    {木日:1,他位木:1,跨元素:0,宽读:2});
assert.ok(primary.every(r => r.predictions.多处 === r.predictions.避寒));
assert.ok(primary.every(r => r.predictions.本柱 === r.observed));
assert.deepEqual(scores.木日.多处.拒判受,['R11839']);
assert.deepEqual(scores.他位木.同类.拒判受,['R10905']);
assert.deepEqual(scores.跨元素.本柱.拒判受,['R12375']);
assert.deepEqual(scores.跨元素.避寒.不适用,['R12375']);
assert.deepEqual(scores.宽读.本柱.受判拒,['R65-R10557-e']);
assert.throws(() => probes('甲子|乙丑|丙寅|丁卯',4));
for (const r of rows) assert.equal(graph.charts[r.chart][r.node].quote,r.quote);
// Vary just the day branch in a synthetic input. This checks which probe moves,
// and supplies no verdict or historical sample.
const x = probes('丙戌|乙未|乙巳|丁亥',2), y = probes('丙戌|乙未|乙亥|丁亥',2);
assert.deepEqual(Object.keys(x).filter(k => x[k]!==y[k]),['本柱']);
if (process.argv[2]) {
    const path = process.argv[2];
    const source = scan(path);
    for (const r of source) assert.ok(index.has(r.chart));
    const quarantined = source.filter(r => index.get(r.chart).has('R24@'+r.number));
    assert.equal(quarantined.length,24);
    assert.equal(new Set(quarantined.map(r => r.chart)).size,23);
    assert.deepEqual(design(path),{blocks:511,unique:502,cells:{
        '000':9,'001':7,'100':6,'101':7,'110':10,'111':22
    }});
}
assert.ok(isDeepStrictEqual(structuredClone(graph),before),'R66 changed the historical graph');
console.log('R66: 21 topics, 43 evidence links, 7 paired verdicts, 7 wood probes plus 3 boundary cases, 656 excluded charts.');
