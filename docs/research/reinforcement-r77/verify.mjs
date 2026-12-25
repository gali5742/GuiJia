import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { witnesses } from '../source-collation-r69/audit.mjs';
import { blocked,changes,syntax,frames,routes,continuance,summary,pairs,form,lookup,extraFrames,
    scores,trials,layout,eligible,retrieve } from './audit.mjs';

assert.deepEqual(summary(),{断援:32,断援造:29,下段:{否:6,行:1,未断:14,歧义:3,泄:1,互参:1,受伤:3,可用:1,根损:1,反设:1},
    运去:24,对读:51,前后:6,齐备:0,句式:{可串:3,分项:2,双职:5,可并:5,复指:2},
    财官食:{未断:16,角色行:2,条件:1,指行:3,指否:1,初评:1,能力:1,年干对组:1,年干对组否:1,异端:1},既见:109,另增:3});
const base=t=>t.号.split('.')[0], source=t=>t.出处??base(t);
const tables=[blocked,changes,syntax,frames,routes,continuance], charts=new Map();
assert.deepEqual(continuance.map(base),['D3690','D4648','D5132','D5174','D7567','D8401']);
for (const rows of tables) {
    assert.equal(new Set(rows.map(t=>t.号)).size,rows.length);
    for (const t of rows) {
        assert.ok(!Object.values(t).includes(''),t.号);
        if (charts.has(base(t))) assert.equal(charts.get(base(t)),t.四柱,t.号);
        charts.set(base(t),t.四柱);
    }
}
for (const t of syntax) assert.equal(form(t.锚),t.形态,t.号);
assert.throws(()=>form('生财'),/Unknown/);
for (const t of frames) assert.ok(eligible(t.四柱));
const id=t=>[t.号,t.四柱];
assert.deepEqual(extraFrames.map(id),frames.filter(t=>!t.号.startsWith('D')).map(id));
assert.equal(layout(charts.get('D11571')),layout(charts.get('D10053')));
assert.equal(charts.get('D7803').slice(2),charts.get('D11571').slice(2));
for (const t of routes) assert.equal(lookup(source(t),t.四柱,t.时段,t.援者,t.援端,t.下段),t);
const row=k=>routes.find(t=>t.号===k);
assert.equal(lookup('W31',charts.get('W31'),'原局','时壬','月乙','乙克己'),null);
assert.equal(lookup('D7239',charts.get('D7239'),'换时自述','癸','壬杀','弱杀相制'),null);
assert.equal(charts.get('D4992'),charts.get('D7239').replace(/庚寅$/,'壬辰'));
assert.equal(charts.get('W100b'),charts.get('W100').replace(/壬寅$/,'辛丑'));
assert.equal(row('W100b').下判,'未见');
assert.equal(row('D4454').下判,'未断');
assert.equal(row('D6486').下判,'否');
assert.equal(row('D1728').下判,'行');
assert.equal(row('D10971').下判,'反设');
assert.equal(row('D12109.a').下判,'行');
assert.equal(row('D12109.b').下判,'未断');
assert.deepEqual(pairs().map(t=>t.后).sort(),['D12109.b','D2200.b','D2672.b','D2672.c','D4802.b','D9335.b']);
assert.ok(pairs().every(t=>t.缺.includes('原作用明行')&&t.缺.includes('下段复判')));
assert.deepEqual(pairs().filter(t=>t.缺.includes('全源去除')).map(t=>t.后),['D9335.b']);
assert.deepEqual(blocked.filter(t=>t.后证==='否').map(t=>t.号),['D1656','D3370','D3982.a','D6486','D8661.b','D8761.a']);
const totals=s=>scores(s).map(t=>[t.对,t.错,t.待定,t.来源不足]);
assert.deepEqual(totals('strict'),[[2,1,0,20],[1,2,0,20],[1,2,0,20],[3,0,0,20],[0,0,3,20],[3,0,0,20]]);
assert.deepEqual(totals('role'),[[5,2,0,16],[2,5,0,16],[4,3,0,16],[6,1,0,16],[3,1,3,16],[6,1,0,16]]);
assert.deepEqual(totals('capacity')[4],[1,0,3,19]);
assert.deepEqual(totals('extra'),[[1,0,0,4],[0,1,0,4],[0,1,0,4],[0,1,0,4],[0,0,1,4],[1,0,0,4]]);
assert.deepEqual(scores('role')[3].错例,['D11571']);
assert.deepEqual(scores('extra')[3].错例,['W100']);
assert.equal(scores()[4].正确率,'不适用');
assert.equal(trials('extra').find(t=>t.号==='W31').verdict,null);
assert.throws(()=>trials('pooled'),/Unknown/);

const args=process.argv.slice(2);
assert.ok([0,1,2,3,6].includes(args.length),'Expected R24, optionally F HTML, W extract, then D W S PDFs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const rowsFor=k=>tables.flat().filter(t=>source(t).startsWith(k));
if (args.length) {
    const r=retrieve(args[0]);
    assert.equal(r.blocks.length,511);
    assert.deepEqual(r.blocked,blocked.map(t=>[base(t),t.录文]));
    assert.deepEqual(r.frames,frames.filter(t=>base(t).startsWith('D')).map(base));
    assert.deepEqual(r.changes,changes.map(base));
    assert.deepEqual(r.continuance,continuance.map(base));
    assert.deepEqual(r.syntax,syntax.map(t=>[base(t),t.锚]));
    for (const t of rowsFor('D')) {
        const b=r.blocks.find(q=>'D'+q.number===source(t));
        assert.equal(b.chart,charts.get(source(t)),t.号);
        if (t.锚) assert.ok(b.passage.includes(t.锚),t.号);
        if (t.号==='D4992.b') assert.ok(b.passage.includes('余造年月日皆同，换一壬辰时，弱杀不能相制'));
    }
}
if (args[1]) {
    const lines=readFileSync(args[1],'utf8').split(/\r?\n/).map(l=>l.replace(/<[^>]*>/g,'').trim().replace(/\s+/g,' '));
    const offset=lines.indexOf('盖头说')-575;
    const section=i=>lines.slice(i+offset,i+offset+3).join('/');
    assert.equal(hash([606,618,716,929,953,998].map(section).join('\n')),'5486c98e8442ad9f7d0aae1882f5513e611824deb61f637410d82e9856b2e2d2');
    for (const t of rowsFor('F')) {
        const i=Number(source(t).slice(1));
        assert.equal(lines[i+offset].split(' ').slice(0,4).join('|'),t.四柱,t.号);
        assert.ok(section(i).includes(t.锚),t.号);
    }
}
if (args[2]) {
    const extract=readFileSync(args[2],'utf8').replace(/\\n/g,'\n').replace(/\s+/g,'');
    const sections=extract.replace(/#\d+www\.sf280\.com-\d+-/g,'').split(/例(?=\d+、)|(?=49、乾造)/).slice(1);
    assert.equal(sections.length,103);
    assert.equal(hash([9,31,64,100].map(i=>sections[i-1]).join('\n')),'fdcc569abf105fa52ba3055c4683d382689f45f6ea310fa17e70b6e6584a41e6');
    for (const t of rowsFor('W')) assert.ok(sections[Number(source(t).slice(1))-1].includes(t.锚),t.号);
}
const digests=['D','W','S'].map(k=>witnesses.find(t=>t.本===k).摘要);
for (const [j,file] of args.slice(3).entries()) assert.equal(hash(readFileSync(file)),digests[j]);
console.log('R77: 32 denied links, 24 change passages, 6 contrasts, 17 clauses and 28 layouts. No holdout.');
