import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { extract } from '../capability-r82/frame.mjs';
import { frame, panel } from '../capability-r82/score.mjs';
import { read, review, lines, paths, q, comparison, report, models } from './compare.mjs';

for (const [file,digest] of Object.entries({
    'protocol.md':'5602a5ddf067139366f3dad835172cfa7b688af0b415283d68be1c2b7170b05c',
    'review.tsv':'729fa0d80e4ccc5f0102d6e8d0c980ab2ca06b78f92515d988e76447c58ae4f5',
    'q.tsv':'032a706aad366e1f12c8c464873845eefa2bc58e06adf5ebfb1577e34da81634',
    'paths.tsv':'c033d08d0084b9e14b2f66c9280c0cd45ed4614f56faa40e3586606c9101078d'
})) {
    const raw = readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r','');
    assert.equal(createHash('sha256').update(raw).digest('hex'),digest,file);
}
const dCharts = new Set(panel().map(t => t.chart));
assert.equal(dCharts.size,269);
assert.equal(lines.length,67);
assert.equal(q.length,30);
assert.equal(new Set(q.map(t => t.四柱)).size,30);
assert.equal(new Set(q.map(t => t.号)).size,30);
for (const [chapter,month,day,count] of [['70','未','庚',8],['73','戌','庚',9],['82','未','辛',5],['85','戌','辛',8]]) {
    const examples = q.filter(t => t.号.startsWith('Q'+chapter+'-'));
    assert.equal(examples.length,count);
    for (const r of examples) {
        const cols = r.四柱.split('|');
        assert.equal(cols.length,4);
        assert.equal(cols[1][1],month);
        assert.equal(cols[2][0],day);
        assert(!dCharts.has(r.四柱));
        if (r.分类 === '泛生') assert(new Set(r.四柱.match(/[辰丑未戌]/g)).size > 1);
    }
}
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    assert.deepEqual(extract(blocks),frame);
    const byLine = new Map(blocks.map(t => [String(t.number),t]));
    for (const t of review) assert(byLine.get(t.行).passage.includes(t.锚词),t.行);
    for (const t of paths.filter(t => t.来源.startsWith('D')))
        assert(byLine.get(t.来源.slice(1)).passage.includes(t.原词),t.号);
    assert(!blocks.some(b => q.some(t => t.四柱 === b.chart)));
}
const ledger = comparison(), stats = report(ledger);
assert.deepEqual(ledger,read('ledger'));
assert.deepEqual(stats.map(r => Object.fromEntries(Object.entries(r).map(([k,v]) => [k,String(v)]))),read('results'));
const d = ledger.filter(t => t.组 === 'D'), other = ledger.filter(t => t.组 === 'Q');
assert.equal(d.length,74);
assert.equal(new Set(d.map(t => t.四柱)).size,65);
assert.equal(d.filter(t => t.H3 === '肯').length,34);
assert.equal(other.filter(t => t.H3 !== t.H4).length,15);
assert(other.every(t => t.含角色 === '-'));
assert(stats.filter(t => t.组 !== 'D').every(t => t.明确正确 === '不适用'));
for (const [mode,correct] of Object.entries({原口径:[0,2,2,1,1],含角色:[1,2,2,1,2],限读:[1,1,1,0,2],加附:[2,3,3,3,2]})) {
    const known = d.filter(t => t[mode] !== '-');
    assert.equal(known.length,new Set(known.map(t => t.四柱)).size);
    assert.deepEqual(models.map(m => known.filter(t => t[m] === t[mode]).length),correct);
}
const pair = d.filter(t => ['D10009','D12849'].includes(t.定位));
assert.deepEqual(pair.map(t => [t.支,t.H3,t.H4,t.含角色]),[['戌','否','肯','肯'],['戌','否','肯','否']]);
assert.throws(() => comparison(review.slice(1)));
assert.throws(() => comparison(review.map(t => t.行 === '10009' ? {...t,锚词:'土生金'} : t)));
assert.throws(() => comparison(review,q.map(t => t.号 === 'Q70-28' ? {...t,分类:'角色'} : t)));
assert.equal(paths.length,31);
assert.equal(new Set(paths.map(t => t.号)).size,31);
for (const t of paths) {
    assert(Object.values(t).every(v => v.trim()));
    assert(['未断','能','不能','足以'].includes(t.能力));
    assert(['行','未行','未断','让步'].includes(t.实行));
    assert(['不受','不纳','得扶','未断'].includes(t.承接));
    if (t.来源.startsWith('Q')) assert(t.来源 === 'Q77' || q.some(r => r.号 === t.来源));
    if (t.能力 === '不能' || ['不纳','不受'].includes(t.承接)) assert.equal(t.实行,'未断');
}
const path = id => paths.find(t => t.号 === id);
assert.deepEqual(['T05','T06','T07'].map(i => [path(i).能力,path(i).实行]),
    [['未断','行'],['不能','未断'],['不能','未断']]);
assert.deepEqual([path('T18').承接,path('T19').承接],['得扶','未断']);
assert.deepEqual([path('T24').实行,path('T24').承接,path('T24').损益],['让步','未断','无益']);
assert.notEqual(path('T27').阶段,path('T28').阶段);
console.log('R83 passed: 74 disagreements / 65 charts, 30 external records, 31 scoped readings' +
    (process.argv[2] ? ', pinned D transcript verified.' : '.'));
