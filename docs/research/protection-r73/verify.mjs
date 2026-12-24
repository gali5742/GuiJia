import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { seen } from '../support-paths-r68/audit.mjs';
import { witnesses } from '../source-collation-r69/audit.mjs';
import { exposed as prior, routes as oldRoutes } from '../injury-function-r72/audit.mjs';
import { stems,branches,shenfeng,settings,routes,exposed,summary,candidates,retrieve,chapter,
    lookup,scores,trials,observations } from './audit.mjs';

assert.deepEqual(summary(),{透干造:39,透干题:40,年起:18,支造:9,神峰段:35,神峰造:34,问题:42,设式:14,既见:98,
    前项有据:21,后项否定:['D1','D18','D19'],同局克攻:['D5','D6','F1','F2'],
    明说不伤:['D2','D13','D15'],卫或存:['D20','D21','D22','F6','F7','F9'],C能力:['D1','D15']});
const known=new Set([...seen().keys(),...prior]);
assert.deepEqual(shenfeng.filter(t=>known.has(t.四柱)).map(t=>t.起行),['701']);
assert.equal([...exposed].filter(c=>!known.has(c)).length,33);
assert.equal(shenfeng.find(t=>t.起行==='725').四柱,shenfeng.find(t=>t.起行==='755').四柱);
for (const rows of [stems,branches,shenfeng,settings,routes]) {
    const ids=rows.map(t=>t.号??t.起行??(t.行+(t.A??'')));
    assert.equal(new Set(ids).size,rows.length);
    for (const t of rows) assert.ok(!Object.values(t).includes(''));
}
for (const r of stems) assert.ok(candidates(r.四柱).some(t=>t.A===r.A&&t.B===r.B&&t.C===r.C));
assert.deepEqual(stems.filter(t=>t.行==='3482').map(t=>t.前项),['克','未断']);
assert.equal(stems.find(t=>t.行==='12803').后项,'未断');
for (const t of routes) {
    assert.equal(lookup(t.号,t.阶段,t.A,t.B,t.C),t);
    assert.equal(lookup(t.号,t.阶段,t.C,t.B,t.A),null);
    for (const k of [t.A,t.B,t.C]) if (/^[年月日时][甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]$/.test(k))
        assert.ok(t.四柱.split('|')['年月日时'.indexOf(k[0])].includes(k[1]),t.号);
    if (t.号.startsWith('F')) assert.equal(t.四柱,shenfeng.find(r=>r.起行===t.定位).四柱);
}
const get=id=>routes.find(t=>t.号===id);
for (const [a,b] of [['D2','C13'],['D15','C18'],['D16','C19']]) {
    const old=oldRoutes.find(t=>t.号===b);
    assert.deepEqual([get(a).四柱,get(a).B,get(a).C,get(a).C判],[old.四柱或设式,old.施者,old.受者,old.损益]);
}
assert.equal(lookup('D2','原局','运子','时午','日酉'),null);
assert.equal(lookup('D2','戊子','运子','时午','日酉').后项,'未断');
assert.equal(lookup('D4','原局','年子','月午','日酉'),null);
assert.equal(get('D8').前项,'力不足');
assert.equal(get('D23').C,'月卯');
assert.equal(get('D25').前项,'缺位');
assert.equal(get('D26').后项,'未断');
assert.deepEqual(routes.filter(t=>t.前项==='已行').length,23);
assert.equal(get('D13').C,'月巳');
assert.equal(get('D14').C,'印');
for (const id of ['D14','F4','F8','F12']) assert.equal(get(id).前项,'未断');
for (const id of ['D2','D13','D15']) assert.equal(get(id).C判,'不伤');
assert.deepEqual(settings.filter(t=>t.号.startsWith('W')&&t.设式==='庚甲戊缺').map(t=>t.后项),
    ['不成克','克','不可克']);
assert.equal(settings.find(t=>t.号==='S1').后项,'未断');
assert.deepEqual(scores('direct').map(t=>[t.对,t.错,t.待定,t.来源不足]),
    [[1,1,0,7],[1,1,0,7],[2,0,0,7],[1,0,1,7]]);
assert.deepEqual(scores('wide').map(t=>[t.对,t.错,t.待定,t.来源不足]),
    [[3,1,0,5],[1,3,0,5],[3,1,0,5],[1,1,2,5]]);
assert.deepEqual(scores('wide').find(t=>t.name==='子午近则免').反例,['8137']);
assert.equal(trials('direct').find(t=>t.id==='5472').verdict,null);
assert.deepEqual(scores('xu').map(t=>t.对),[4,2,5,5,2]);
assert.deepEqual(observations('xu').slice(3,5).map(t=>t.verdict),[false,true]);
assert.deepEqual(observations('xu')[3].predictions,observations('xu')[4].predictions);
assert.deepEqual(observations('wide').filter(t=>t.verdict!==null).map(t=>t.id),['1656','2606','2744','8137']);
assert.deepEqual(observations('xu').map(t=>t.predictions.居间免),observations('xu').map(t=>t.predictions.近施者免));
assert.throws(()=>scores('combined'),/Use xu/);
const args=process.argv.slice(2);
assert.ok([0,1,2,5].includes(args.length),'Expected R24, optionally Shenfeng HTML, then D, W, S PDFs');
if (args.length) {
    const {blocks,main,side}=retrieve(args[0]);
    assert.equal(blocks.length,511);
    assert.deepEqual(main,stems.map(({行,四柱,A,B,C})=>({行,四柱,A,B,C})));
    assert.deepEqual(side.map(t=>t.number),branches.map(t=>Number(t.行)));
    for (const r of [...stems,...branches,...routes.filter(t=>t.号.startsWith('D'))]) {
        const b=blocks.find(t=>t.number===Number(r.行??r.定位));
        assert.equal(b.chart,r.四柱);
        assert.ok(b.passage.includes(r.锚),r.行??r.号);
    }
}
if (args[1]) {
    const f=chapter(args[1]);
    assert.deepEqual(f.map(t=>t.起行),shenfeng.map(t=>t.起行));
    for (const t of [...shenfeng,...routes.filter(r=>r.号.startsWith('F'))]) {
        const b=f.find(r=>r.起行===(t.起行??t.定位));
        assert.equal(b.四柱,t.四柱);
        assert.ok(b.passage.includes(t.锚),t.起行??t.号);
    }
}
for (const [i,file] of args.slice(2).entries())
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),witnesses.find(t=>t.本===['D','W','S'][i]).摘要);
console.log('R73: 40 stem chains, 9 branch charts, 35 Shenfeng entries, 42 contrasts and 14 settings. No holdout.');
