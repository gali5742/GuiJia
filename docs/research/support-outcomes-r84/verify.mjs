import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { extract } from './frame.mjs';
import { read,frame,screen,carry,earlier,timeline,consulted,admissions,label,report,outcomes,timeAudit } from './audit.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
for (const [file,digest] of Object.entries({
    'protocol.md':'be35b1a5803813002fcc583e374a9206ffe60d4a9c895c1574a306d551d8d8d6',
    'frame.tsv':'27697d2a0bbc8b520593e13421015d7dd9f75556e7ec0e43794239f4986c78a2',
    'screen.tsv':'f3ccb79ac09a45dba86c439ef90dd39e3a8a5a3e91d5913ac7574101b7078cb0',
    'carry.tsv':'0a70f209e8274033e4c6ad1d51292eed80e7fe01e247d2749f06b330d0294cc2',
    'external.tsv':'5b81e9d9443cc9c0dd364d33886aac16ff87800fe098b85c8040933f7e6d3ac9',
    'timeline.tsv':'9137266577f2882a46a86bea8e234387c4ac9b2606875a5ff0e4589c519b2892'
})) assert.equal(hash(readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r','')),digest,file);
assert.equal(frame.length,109);
assert.equal(new Set(frame.map(t => t.四柱)).size,109);
assert.equal(frame.flatMap(t => t.词.split('/')).length,121);
assert.equal(frame.filter(t => t.词.split('/').every(word => word === '生扶')).length,18);
assert.deepEqual(screen.map(t => t.行),frame.map(t => t.行));
for (const [i,t] of screen.entries()) {
    assert(frame[i].词.split('/')[Number(t.词序)-1]);
    assert(Object.values(t).every(v => v.trim()));
    if (t.取法 === '明') assert(t.施端 !== '未指');
    if (t.取法 === '泛') assert.equal(t.施端,'未指');
    if (['明','泛'].includes(t.取法)) assert.notEqual(t.受端,'未指');
}
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    assert.deepEqual(extract(process.argv[2]),frame);
    const byLine = new Map(blocks.map(t => [String(t.number),t.passage]));
    for (const r of screen) assert(byLine.get(r.行).includes(r.短引),r.行);
    for (const r of timeline.filter(t => t.号.startsWith('D')))
        assert(byLine.get(r.号.slice(1)).includes(r.证据),r.号);
    for (const r of carry) {
        const prior = earlier.find(t => t.号 === r.号);
        if (prior.来源.startsWith('D')) assert(byLine.get(prior.来源.slice(1)).includes(r.依据),r.号);
    }
}
if (process.argv[3]) {
    const data = readFileSync(process.argv[3]);
    assert.equal(hash(data),'2723f992b0c90f45a5762ebaff11e8c8b83df1ded4dba7af38df62731734d63b');
    const lines = data.toString('utf8').split(/\r?\n/).map(t => t.replace(/<[^>]*>/g,''));
    const selected = lines.flatMap((s,i) => /生扶|扶起|助起|生起|得生|逢生|救起/.test(s) &&
        /伤|损|克|坏|夺|破/.test(s) && s.includes('运') ? [String(i+1)] : []);
    assert.deepEqual(selected,consulted.filter(t => t.体例 !== '补读').map(t => t.行));
    for (const r of consulted) assert(lines[r.行-1].includes(r.锚词),r.行);
    for (const r of timeline.filter(t => t.号.startsWith('F')))
        assert(lines[Number(r.号.slice(1))-1].includes(r.证据),r.号);
}
const rows = admissions();
const main = rows.filter(r => r.来源 === '词窗');
assert.equal(main.length,57);
assert.equal(main.filter(r => r.施端 !== '未指').length,32);
assert.equal(main.filter(r => r.阶段 === '原局').length,31);
assert.equal(rows.length,64);
assert.equal(earlier.length,11);
assert.equal(rows.filter(r => r.号 === 'D8137').length,1);
assert.deepEqual(main.filter(r => label(r,'安') !== null).map(r => r.号),['D8185']);
assert.deepEqual(main.filter(r => label(r,'行') !== null).map(r => r.号),['D3740','D7335','D10357','D11517']);
assert.equal(label(rows.find(t => t.号 === 'D12059'),'安'),null);
assert.equal(label(rows.find(t => t.号 === 'D8761'),'行'),null);
assert.equal(label({伤判:'伤'},'安'),false);
assert.equal(label({外向实述:'全无作用'},'行'),false);
assert.throws(() => label({外向实述:'足以扶身'},'行'));
assert.equal(timeline.length,29);
assert.equal(consulted.length,22);
assert(timeline.every(t => timeAudit(t).恢复所缺 !== '齐备' && timeAudit(t).维持证据 === '不足'));
// Synthetic controls test the reading criteria only.
const trial = {早判:'行',中判:'明停',后判:'复行',对端:'同人同路'};
assert.equal(timeAudit(trial).恢复所缺,'齐备');
for (const patch of [{早判:'能'},{中判:'受伤'},{后判:'得生'},{对端:'同职'}])
    assert.notEqual(timeAudit({...trial,...patch}).恢复所缺,'齐备');
assert.equal(timeAudit({...trial,中判:'未断',后判:'仍行'}).维持证据,'仍行');
for (const [name,items] of [['ledger',outcomes(rows)],['results',report(rows)],['time',timeline.map(timeAudit)]])
    assert.deepEqual(items.map(t => Object.fromEntries(Object.entries(t).map(([k,v]) => [k,String(v)]))),read(name));
console.log('R84 passed: 109 passages, 57 recipient readings, 29 time comparisons' +
    (process.argv[2] ? ', D verified' : '') + (process.argv[3] ? ', F verified' : '') + '.');
