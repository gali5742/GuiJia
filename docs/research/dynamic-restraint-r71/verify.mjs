import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { seen } from '../support-paths-r68/audit.mjs';
import { witnesses } from '../source-collation-r69/audit.mjs';
import { contrasts } from '../restraint-outcomes-r70/audit.mjs';
import { screen,pairs,controls,charts,exposed,compare,lookup,rerun,summary,baselines } from './audit.mjs';

assert.deepEqual(summary(),{重字检索:30,与R55筛表重合:10,战局:6,复查:45,四柱去重:50,时段对照:26,时段造数:23,
    明断力度:[],两端原克:{前项非明确克:11,非单一本命端点:12,后项未断:3,非时序:5},设式:13});
assert.deepEqual([pairs.length,new Set(pairs.map(t=>t.编号)).size,new Set(controls.map(t=>t.编号)).size],[31,31,13]);
const known=seen();
for (const c of exposed) assert.ok(known.has(c),c);
for (const t of pairs) {
    const c=charts.get(t.案);
    assert.ok(c);
    assert.ok(['时段','嵌岁','同局','预断','旁证'].includes(t.模式));
    for (const a of [t.施者,t.受者]) {
        if (/^[年月日时].$/.test(a)) assert.ok(c.split('|')['年月日时'.indexOf(a[0])].includes(a[1]),t.编号);
    }
    assert.equal(lookup(t.编号,t.施者,t.受者).四柱,c);
    assert.equal(lookup(t.编号,t.受者,t.施者),null);
}
const get=id=>pairs.find(t=>t.编号===id);
assert.deepEqual(pairs.filter(t=>compare(t)==='后项未断').map(t=>t.案),['4688','12627','3740']);
assert.equal(get('P01').前辞,'破');
assert.equal(get('P01').受方,'不伤');
assert.equal(get('P02').受方,'拱金');
assert.equal(get('P03').受方,'未断');
assert.equal(get('P04').受方,'印受损');
assert.equal(get('P05').受方,'印得助');
assert.equal(get('P06').受者,'戌中辛');
assert.equal(charts.get('12039').match(/戌/g).length,2);
assert.equal(lookup('P06','时午','日戌藏辛'),null);
assert.equal(get('P07').受方,'不致大害');
assert.equal(get('P13').前辞,'未断');
assert.equal(get('P13').后辞,'不受克');
assert.equal(get('P15').干预,'运己能克岁癸');
assert.equal(get('P16').受方,'组受克');
assert.equal(get('P17').施方,'换运');
assert.equal(get('P18').受方,'根损');
for (const id of ['P01','P02','P03','P04','P05','P07','P10','P11','P12','P15','P16','P17','P18','P23','W1a','W2a','W3a','W3b'])
    assert.equal(get(id).后辞,'未断',id);
assert.equal(charts.get('W3'),'己亥|癸酉|甲辰|丙寅');
assert.deepEqual(pairs.filter(t=>t.模式==='同局').map(t=>t.受方),['得生','救官','官生印']);
assert.equal(compare(get('W4a')),'非时序');
for (const t of controls.filter(t=>['运之凶','流年评价'].includes(t.比较对象))) assert.equal(t.原克终态,'未断');
for (const [id,prev] of [['T7','W6'],['T8','W9'],['T9','W10']])
    assert.equal(controls.find(t=>t.编号===id).原克终态,contrasts.find(t=>t.编号===prev).克辞);
// Artificial fixtures exercise the filter only and never enter the evidence or denominator.
const mock={...get('P12'),后辞:'不受克'};
assert.equal(compare(mock),'明断不克');
assert.equal(compare({...mock,后辞:'克'}),'再见克');
assert.equal(compare({...mock,模式:'同局'}),'非时序');
assert.equal(compare({...mock,受者:'两辛'}),'非单一本命端点');
for (const t of baselines()) {
    assert.deepEqual([t.全体出判覆盖,t.出判,t.原文未断,t.可核,t.正确,t.错误,t.待定],['3/3',3,3,0,0,0,0]);
    assert.deepEqual([t.可核覆盖,t.明确正确率,t.有效命中率],[null,null,null]);
}
const fixture=[mock,{...get('P19'),后辞:'克'},get('P20'),get('P01'),get('W3a')];
for (const t of baselines(fixture))
    assert.deepEqual([t.出判,t.原文未断,t.可核覆盖,t.明确正确率,t.有效命中率],[3,1,'2/2','1/2','1/2']);
const args=process.argv.slice(2);
assert.ok([0,1,3].includes(args.length),'Expected transcript optionally followed by D and W PDFs');
if (args.length) {
    const blocks=scan(args[0]);
    assert.equal(blocks.length,511);
    assert.deepEqual(rerun(args[0]),screen.map(({行,四柱,篇,重字,补查})=>({行,四柱,篇,重字,补查})));
    for (const t of [...screen,...pairs.filter(t=>t.编号.startsWith('P'))]) {
        const n=t.行??t.案;
        const b=blocks.find(r=>String(r.number)===n);
        assert.equal(b.chart,charts.get(n));
        for (const cue of [t.锚一??t.证据一,t.锚二??t.证据二]) assert.ok(b.passage.includes(cue),n+' '+cue);
    }
    const lines=readFileSync(args[0],'utf8').split(/\r?\n/);
    assert.ok(lines[13050].includes('则无凶矣'));
    assert.ok(lines[13052].includes('能泄金生木'));
}
for (const [i,file] of args.slice(1).entries())
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),witnesses.find(t=>t.本===['D','W'][i]).摘要);
console.log('R71: 45 screened + 5 Wei charts, 26 temporal comparisons, 13 controls, no new holdout.');
