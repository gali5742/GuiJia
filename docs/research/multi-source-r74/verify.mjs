import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { seen } from '../support-paths-r68/audit.mjs';
import { witnesses } from '../source-collation-r69/audit.mjs';
import { exposed as r72 } from '../injury-function-r72/audit.mjs';
import { exposed as r73, routes as earlier } from '../protection-r73/audit.mjs';
import { stems,other,clashes,routes,readings,exposed,frame,opposition,bindings,
    retrieve,lookup,summary,scores,trials } from './audit.mjs';

assert.deepEqual(summary(),{日干:25,定位:{趋势:2,不敌:2,类制:6,能制:2,指名:9,异读:1,未断:3},
    他干:28,双支:30,冲判:{旁证:1,泛称:5,双端:3,未断:20,日卯:1},可容分配数:{1:3,2:1,3:5,4:21},
    对读:47,参照:26,既见:113});
const known=new Set([...seen().keys(),...r72,...r73]);
assert.equal([...exposed].filter(c=>!known.has(c)).length,6);
for (const rows of [stems,other,clashes,routes,readings]) {
    assert.equal(new Set(rows.map(t=>t.号)).size,rows.length);
    for (const r of rows) assert.ok(!Object.values(r).includes(''));
}
const screened=[...stems,...other,...clashes];
assert.equal(new Set(screened.map(t=>t.四柱)).size,78);
for (const t of [...stems,...other]) {
    const {A,B,C}=frame(t.四柱);
    assert.equal(new Set([A,...B,C]).size,4);
    assert.equal(C.startsWith('日'),stems.includes(t));
    if (t.指向!=='—') assert.ok(B.includes(t.指向),t.号);
}
assert.equal(opposition('甲子|乙午|丙午|戊子'),null);
assert.equal(opposition('甲子|乙午|丙午|戊午'),null);
const options=id=>bindings(clashes.find(t=>t.号===id)).options;
assert.deepEqual(options('D2672'),[['年申','时申']]);
assert.deepEqual(options('D9989'),[['年申','日申']]);
assert.deepEqual(options('D13181'),[['日卯'],['年卯','日卯']]);
assert.deepEqual(options('D10205'),[['月巳'],['日巳'],['月巳','日巳']]);
assert.deepEqual(options('D8137'),[[],['月午'],['时午'],['月午','时午']]);
assert.throws(()=>bindings({...clashes[0],冲判:'日申'}),/Invalid binding/);
for (const t of routes) {
    assert.equal(lookup(t.号,t.阶段,t.前端,t.中间端,t.下游对象),t);
    for (const field of [t.前端,t.中间端,t.下游对象]) {
        for (const [,p,x] of field.matchAll(/([年月日时])([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])/g))
            assert.ok(t.四柱.split('|')['年月日时'.indexOf(p)].includes(x),t.号);
    }
}
for (const [id,old] of [['D1656','D1'],['D8137.a','D4'],['D4906','D6'],['D12803','D23']])
    assert.equal(routes.find(t=>t.号===id).四柱,earlier.find(t=>t.号===old).四柱);
assert.equal(lookup('D1656','原局','时子','日午','月酉').下游判语,'不破');
assert.equal(lookup('D8721','原局','月甲','月辰+时戊','壬').下游判语,'未断');
assert.equal(lookup('D9465','原局','月戊','日癸+时壬','年丙').介入,'化火推定戊癸');
assert.equal(lookup('D9989','原局','月丙等','年申/日申+时庚','月寅+甲木').下游判语,'双冲兼不伤甲');
assert.equal(lookup('D8137.a','原局','年子','月午/时午','日酉').介入,'未断');
assert.equal(lookup('D8137.a','原局','年子','月午','日酉'),null);
assert.equal(lookup('D12803','原局','年丙','月辛','日甲'),null);
assert.equal(lookup('D12803','原局','年丙','月辛','月卯').下游判语,'不受制');
assert.equal(lookup('D10205','原局','子运','月巳/日巳','庚辛'),null);
assert.equal(lookup('D10205','子运','子运','月巳/日巳','庚辛').介入,'组受制');
assert.deepEqual(routes.filter(t=>t.下游判语==='隔离').map(t=>t.号),['F770','F1071']);
const shu=routes.find(t=>t.号==='F832.a').四柱;
assert.deepEqual(readings.filter(t=>t.四柱或设式===shu).map(t=>t.号),['Z1','X11']);
assert.notEqual(shu,stems.find(t=>t.号==='D11537').四柱);
const counts=scope=>scores(scope).map(t=>[t.对,t.错,t.待定,t.来源不足]);
assert.deepEqual(counts('direct'),[[9,0,0,16],[0,9,0,16],[9,0,0,16],[8,0,1,16],[9,0,0,16]]);
assert.deepEqual(counts('wide'),[[10,0,0,15],[0,10,0,15],[10,0,0,15],[9,0,1,15],[10,0,0,15]]);
assert.deepEqual(counts('other'),[[1,1,0,26],[1,1,0,26],[0,1,1,26],[1,0,1,26],[1,1,0,26]]);
assert.deepEqual(counts('extended'),[[3,2,0,23],[2,3,0,23],[2,2,1,23],[3,0,2,23],[3,2,0,23]]);
assert.deepEqual(scores('other')[2].反例,['D8641']);
assert.deepEqual(scores('direct')[3].漏判,['D10357']);
const named=trials().filter(t=>t.name==='独近'&&t.verdict);
assert.ok(named.every(t=>t.B[0]===t.verdict&&!t.A.startsWith('时')));
assert.equal(new Set(named.map(t=>t.A+t.B.join(''))).size,5);
const far=trials('other').find(t=>t.id==='D8641'&&t.name==='独近');
assert.deepEqual([far.prediction,far.verdict],['日丙','时丁']);
assert.ok(trials('extended').filter(t=>t.id==='D9445').every(t=>t.verdict===null));
assert.throws(()=>trials('pooled'),/Unknown scope/);

function passages(file) {
    const lines=readFileSync(file,'utf8').split(/\r?\n/)
        .map(l=>l.replace(/<[^>]*>/g,'').trim().replace(/\s+/g,' '));
    const offset=lines.indexOf('偏官格附弃命从杀格')-639;
    const selected=new Map();
    for (const t of routes.filter(t=>t.号.startsWith('F'))) {
        const i=offset+Number(t.号.slice(1).split('.')[0]);
        const passage=lines.slice(i,i+3).join('/');
        assert.equal(lines[i].split(' ').slice(0,4).join('|'),t.四柱,t.号);
        assert.ok(passage.includes(t.锚),t.号);
        selected.set(i,passage);
    }
    return createHash('sha256').update([...selected.values()].join('\n')).digest('hex');
}
const args=process.argv.slice(2);
assert.ok([0,1,2,5].includes(args.length),'Expected R24, optionally Shenfeng HTML, then D, W, S PDFs');
if (args.length) {
    const result=retrieve(args[0]);
    assert.equal(result.blocks.length,511);
    for (const [k,rows] of Object.entries({stems,other,clashes}))
        assert.deepEqual(result[k],rows.map(({号,四柱})=>({号,四柱})));
    for (const t of [...screened,...routes.filter(t=>t.号.startsWith('D'))]) {
        const block=result.blocks.find(b=>'D'+b.number===t.号.split('.')[0]);
        assert.equal(block.chart,t.四柱);
        assert.ok(block.passage.includes(t.锚),t.号);
    }
}
if (args[1]) assert.equal(passages(args[1]),'26a1b736bfb7fa29467f3b9c8f26792138c319ffb046fc36b2566597c14e115f');
for (const [i,file] of args.slice(2).entries())
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),witnesses.find(t=>t.本===['D','W','S'][i]).摘要);
console.log('R74: 25 day and 28 other recipient frames, 30 double-branch charts, 47 comparisons, 26 readings. No holdout.');
