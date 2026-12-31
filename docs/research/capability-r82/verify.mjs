import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { table } from '../relation-evidence-r47/graph.mjs';
import { eligible, extract } from './frame.mjs';
import { followup } from './followup.mjs';
import { checkPredicate, intake, read } from './intake.mjs';
import { frame, screen, records, panel, predict, ledger, summary, deletion, windows, models } from './score.mjs';

for (const [name,hash] of Object.entries({
    'protocol.md':'3f5bc79314fd409c80efda25bf9421847bfb322ef08251e1641413674991d49e',
    'frame.tsv':'7c500974f0dfb5c1ed591b6344ab398fb7aa72497e1d895c1f91ceede6370464',
    'screen.tsv':'2d730b267bcec01ea1c2f50416220d1c610aef621fb7e0a1d1f5ac875f36734f',
    'claims.tsv':'dee96426fdf96b527f9c0d8eaf7239885707c5d260297b47738ccbe2be39b5e9'
})) {
    const raw = readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r','');
    assert.equal(createHash('sha256').update(raw).digest('hex'),hash,name);
}
const extra = read('followup');
assert.equal(extra.length,21);
assert(extra.every(r => frame.some(t => t.行 === r.行 && t.四柱 === r.四柱 && t.入口 === '形')));
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    assert.deepEqual(extract(blocks),frame);
    assert.deepEqual(followup(blocks),extra);
    for (const t of [...screen,...records])
        assert(blocks.find(b => b.number === Number(t.行)).passage.includes(t.短引), t.行);
}
assert.equal(frame.length,289);
assert.equal(frame.filter(f => eligible(f.四柱)).length,274);
assert.deepEqual(frame.filter(f => f.入口.includes('词')).map(f => f.行),screen.map(r => r.行));
assert.equal(screen.length,83);
const answers = records.filter(t => t.口径 !== '旁证');
for (const t of screen) {
    const selections = answers.filter(a => a.行 === t.行);
    const n = ['能力','实述','附读'].includes(t.分流) ? (t.行 === '9515' ? 2 : 1) : 0;
    assert.equal(selections.length,n);
    assert(selections.every(a => a.口径 === t.分流));
}
assert.deepEqual(answers.filter(t => !eligible(t.四柱)).map(t => t.号),['A09']);
assert.deepEqual(records.filter(t => !t.可查询).map(t => t.号),['B12','B13']);
const raw = read('claims');
function change(id, patch) {
    assert(raw.some(r => r.号 === id));
    return intake(frame,raw.map(t => t.号 === id ? {...t,...patch} : t));
}
for (const [id,patch] of [
    ['A02',{主体:'日主'}], ['A02',{行:'W85三'}], ['A02',{主体:'月辰'}], ['A02',{短引:''}],
    ['A02',{判词:'受阻'}], ['A02',{对象:'未指'}], ['A02',{对象:'日甲'}], ['A02',{阶段:''}],
    ['A01',{主体:'组:月辰+月辰'}], ['A10',{主体:'组:年己+月未'}], ['A25',{口径:'实述'}],
    ['B06',{判词:'未断'}], ['B07',{主体:'@B08'}], ['B07',{对象:'类:水'}],
    ['B08',{语境:'本可'}], ['B09',{判词:'能'}], ['B10',{对象:'@A02'}],
    ['B10',{对象:'@B10'}], ['B10',{主体:'@B09'}], ['B12',{口径:'能力'}]
]) assert.throws(() => change(id,patch),assert.AssertionError);
assert.equal(change('B01',{判词:'未断'}).find(t => t.号 === 'B01').判词,'未断');
const first = table('../transfer-r81/first.tsv');
for (const id of ['P49','P62','P69','P75','P76','P88']) {
    const old = first.find(t => t.号 === id);
    assert(old);
    assert.throws(() => checkPredicate(old),/动作/);
}
assert.equal(predict('癸巳|丙辰|丙午|庚寅','辰').H5,'否');
assert.equal(predict('癸卯|乙卯|甲寅|辛未','未').H5,'肯');
const items = panel();
assert.equal(items.length,374);
assert.equal(new Set(items.map(t => t.chart)).size,269);
const known = items.filter(t => t.claim && windows.支持(t.claim));
assert.equal(known.length,24);
assert.equal(known.filter(t => t.answer === '否').length,4);
assert.equal(new Set(known.map(t => t.chart)).size,23);
assert.equal(items.filter(t => t.H3 !== t.H4).length,74);
const missing = items.filter(t => !known.includes(t) && t.H3 !== t.H4);
assert.equal(missing.filter(t => t.H3 === '肯').length,33);
assert.equal(missing.filter(t => t.reasons.every(r => r === '词窗外')).length,48);
assert.deepEqual(known.filter(t => t.H3 !== t.H4).map(t => t.claim.号),['A21','A27']);
assert.equal(items.filter(t => t.H6 === null).length,218);
assert(!known.some(t => t.answer === '否' && t.H6));
const results = summary(items);
for (const [name,rows] of [['ledger',ledger(items)],['summary',results],['deletion',deletion(items)]]) {
    const strings = rows.map(r => Object.fromEntries(Object.entries(r).map(([k,v]) => [k,String(v)])));
    assert.deepEqual(strings,read(name),name);
}
assert.deepEqual(results.filter(r => r.口径 === '能力').map(r => r.对),[2,4,5,3,4,4,3,2]);
assert.deepEqual(results.filter(r => r.口径 === '支持').map(r => r.对),[20,4,21,20,22,22,18,15]);
const charts = [...new Set(known.map(t => t.chart))].map(chart => known.filter(t => t.chart === chart));
assert.deepEqual(models.map(m => charts.filter(g => g.every(t => t[m] === t.answer)).length),[19,4,20,19,21,21,17,14]);
console.log('R82 passed: 83 screened passages, 40 statements, 374 questions, 6 direct and 24 broad labels' +
    (process.argv[2] ? ', pinned transcript verified.' : '.'));
