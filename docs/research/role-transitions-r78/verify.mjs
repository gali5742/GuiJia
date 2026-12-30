import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { witnesses } from '../source-collation-r69/audit.mjs';
import { paths,wei } from '../continuity-r75/audit.mjs';
import { frame } from '../restraint-outcomes-r70/audit.mjs';
import { roles,returning,timeline,readings,summary,corrected,getRole,review,pairs,levels,
    scores,gaps,periods,retrieve } from './audit.mjs';

const base=t=>t.号.split('.')[0];
const s=summary();
assert.deepEqual([s.双路,s.分职,s.设式,s.时序,s.段数,s.既见,s.另增],[19,28,12,41,21,93,0]);
assert.deepEqual([s.恢复,s.独接,s.叙法.迭运,s.叙法.嵌套,s.重干.境遇],[0,0,25,6,14]);
for (const rows of [roles,returning,timeline,readings,pairs()]) {
    assert.equal(new Set(rows.map(t=>t.号)).size,rows.length);
    for (const t of rows) assert.ok(!Object.values(t).includes(''),t.号);
}
assert.deepEqual(timeline.map(t=>t.号),paths.map(t=>t.号));
for (const t of roles) {
    assert.equal(getRole(t.号,t.层次,t.起点),t);
    const prior=[...wei,...paths,...pairs()].filter(p=>p.号===base(t));
    for (const r of prior) assert.equal(r.四柱,t.四柱);
}
assert.equal(getRole('D4668.a','原局','时亥'),null);
assert.equal(getRole('D4668.a','原局','月亥').旧判,'本助');
assert.equal(getRole('D12935','原局','年壬'),null);
assert.equal(getRole('D6947','化后','乙'),null);
assert.equal(getRole('D10507','原局','月壬').四柱,'丁未|壬寅|甲子|丙寅');
assert.equal(getRole('D10527','原局','月壬').旧判,'未见');
assert.equal(getRole('W98','取用','食神').旧判,'期望');
const r70=frame.find(t=>t.行==='12627');
assert.deepEqual([r70.入,r70.出,r70.原克],['位','未','行']);
assert.deepEqual(periods().map(t=>t.再见),['丙辰','乙未','丁未','庚寅','乙酉']);
assert.deepEqual(periods().filter(t=>t.原局同柱).map(t=>t.号),['D11703']);
assert.deepEqual(Object.values(levels()).map(g=>g.length),[9,8,5,1]);
assert.deepEqual(levels().仍同端,['F704']);
const find=id=>review(timeline.find(t=>t.号===id));
assert.ok(find('F704').恢复缺.includes('原施者复行'));
assert.ok(find('W101').独接缺.includes('原施者此时未行'));
assert.ok(find('W61').独接缺.includes('同一受者'));
assert.ok(find('D8161').恢复缺.includes('实叙时序'));
assert.deepEqual(find('D6112').恢复缺,['中段原路明停','原施者复行']);
// Artificial documents test the check itself, never the historical hypotheses.
const full={dated:true,prior:true,off:true,sameTarget:true,sameAction:true,actor:'原',oldNow:'行'};
assert.deepEqual(gaps(full).恢复缺,[]);
assert.deepEqual(gaps({...full,actor:'新',oldNow:'否'}).独接缺,[]);
for (const field of ['dated','prior','sameTarget','sameAction','off'])
    assert.equal(gaps({...full,[field]:false}).恢复缺.length,1,field);
assert.ok(gaps({...full,actor:'新',oldNow:'未断'}).独接缺.length);
assert.ok(gaps({...full,actor:'群',oldNow:'在组'}).独接缺.length);
const totals=scope=>scores(scope).map(t=>[t.对,t.错,t.待定,t.来源不足]);
assert.deepEqual(totals('actor'),[[2,2,0,11],[2,2,0,11],[2,2,0,11]]);
assert.deepEqual(totals('steps'),[[4,3,0,8],[3,4,0,8],[2,2,3,8]]);
assert.deepEqual(totals('broad'),[[6,6,0,3],[6,6,0,3],[4,2,6,3]]);
assert.deepEqual(scores()[0].错例,['D12889','D12627']);
assert.deepEqual(scores()[1].错例,['D12567','D2402']);
assert.throws(()=>scores('all'),/Unknown/);

const args=process.argv.slice(2);
assert.ok([0,1,2,3,6].includes(args.length),'Expected R24, optionally F HTML, W extract, then D W S PDFs');
const hash=data=>createHash('sha256').update(data).digest('hex');
if (args.length) {
    const {blocks,raw,repair}=retrieve(args[0]);
    assert.equal(blocks.length,511);
    assert.deepEqual(raw,returning.map(t=>[base(t),t.四柱,t.运字,t.原干]));
    assert.deepEqual(repair,returning.filter(t=>t.号!=='D11723.a').map(t=>t.号==='D11723.b'?
        ['D11723',corrected,'丁','年']:[base(t),t.四柱,t.运字,t.原干]));
    for (const t of [...roles,...returning,...pairs(),...timeline].filter(t=>base(t).startsWith('D'))) {
        const b=blocks.find(q=>'D'+q.number===base(t));
        assert.equal(b.chart,t.号==='D10507'?'丁亥|壬寅|甲戌|甲子':t.四柱,t.号);
        assert.ok(b.passage.includes(t.锚??t.依据),t.号);
    }
}
if (args[1]) {
    const lines=readFileSync(args[1],'utf8').split(/\r?\n/).map(l=>l.replace(/<[^>]*>/g,'').trim().replace(/\s+/g,' '));
    const offset=lines.indexOf('盖头说')-575;
    const line=i=>lines[i+offset];
    assert.equal(hash([719,720,721,904,1145,2757,3127].map(line).join('\n')),'9d45ff30f90038c56126d3c5296c1618719d95bf24f49890872677a2518500ba');
    const f=getRole('F719','原局','其土');
    assert.equal(line(719).split(' ').slice(0,4).join('|'),f.四柱);
    assert.ok(line(721).includes(f.锚));
    for (const t of readings.filter(t=>t.本.startsWith('F'))) assert.ok(line(+t.本.slice(1)).includes(t.锚));
}
if (args[2]) {
    const extract=readFileSync(args[2],'utf8').replace(/\\n/g,'\n').replace(/\s+/g,'');
    const sections=extract.replace(/#\d+www\.sf280\.com-\d+-/g,'').split(/例(?=\d+、)|(?=49、乾造)/).slice(1);
    assert.equal(sections.length,103);
    assert.equal(hash([88,98,101].map(i=>sections[i-1]).join('\n')),'0db3963d4118458f40a931af5fcc5bbe256fe8fcdbb34a4c01d41e55dc6fe7ca');
    for (const t of roles.filter(t=>t.号.startsWith('W'))) assert.ok(sections[+t.号.slice(1)-1].includes(t.锚));
}
const digests=['D','W','S'].map(k=>witnesses.find(t=>t.本===k).摘要);
for (const [j,file] of args.slice(3).entries()) assert.equal(hash(readFileSync(file)),digests[j]);
console.log('R78: 19 paired roles, 41 source histories, 22 repeated stems before collation. No holdout.');
