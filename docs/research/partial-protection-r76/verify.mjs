import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { witnesses } from '../source-collation-r69/audit.mjs';
import { wei,paths as earlier } from '../continuity-r75/audit.mjs';
import { cover,routes,periods,branches,remote,readings,lookup,summary,review,falseJoins,
    sequence,scores,trials,retrieve } from './audit.mjs';

assert.deepEqual(summary(),{盖头:{D:16,F:6,W:5},冲判:{行:4,未断:6,解:3,初评:1,旁证:1},
    框外:{行:6,未断:10,旁证:1},运序:11,对读:37,参照:17,严读:[],宽读:['F953.b','F998.a','D2180'],既见:76,另增:5});
const charts=new Map(wei.map(t=>[t.号,t.四柱]));
const base=t=>t.号.split('.')[0];
for (const rows of [cover,routes,periods,branches,remote,readings]) {
    assert.equal(new Set(rows.map(t=>t.号)).size,rows.length);
    for (const t of rows) {
        assert.ok(!Object.values(t).includes(''),t.号);
        if (!t.四柱) continue;
        if (charts.has(base(t))) assert.equal(charts.get(base(t)),t.四柱,t.号);
        charts.set(base(t),t.四柱);
    }
}
for (const id of ['F953','D10357','W69'])
    assert.equal(charts.get(id),earlier.find(t=>t.号===id).四柱);
for (const t of periods) {
    const parts=t.运序.split('|');
    assert.deepEqual(sequence(t.四柱,t.取向,parts.length),parts,t.号);
    assert.notDeepEqual(sequence(t.四柱,t.取向==='顺'?'逆':'顺',parts.length),parts,t.号);
}
assert.deepEqual(sequence(charts.get('F953'),'顺',4),['丁未','戊申','己酉','庚戌']);
assert.deepEqual(sequence(charts.get('F998'),'顺',5).slice(-2),['丙申','丁酉']);
assert.deepEqual(sequence(charts.get('F1004'),'逆',3),['辛丑','庚子','己亥']);
assert.throws(()=>sequence(charts.get('F953'),'未知',7),/Invalid/);
assert.throws(()=>sequence('甲子|甲丑|庚午|乙卯','顺',7),/Invalid/);
for (const t of routes) assert.equal(lookup(t.四柱,t.时段,t.原作用,t.受者),t);
const row=id=>routes.find(t=>t.号===id);
assert.equal(lookup(charts.get('F953'),'入申','水破火','火').护证,'称幸');
assert.equal(lookup(charts.get('F953'),'入申','水破火','月丙'),null);
assert.deepEqual(review(row('F953.b')).缺,['护效']);
assert.deepEqual(review(row('D10357.a')).缺,['原受损']);
assert.equal(row('D7849').原路,'否定');
assert.equal(row('D7849').损益,'同类损');
assert.equal(row('W83.a').原路,'初评');
assert.equal(row('W83.b').原路,'明行');
assert.equal(row('W83.c').护证,'未断');
assert.deepEqual(falseJoins(),[['F953.a','F953.b','F953.c']]);
assert.deepEqual(falseJoins('broad'),[['D10357.a','D10357.b']]);
assert.throws(()=>review(row('W83.b'),'pooled'),/Unknown/);
const totals=s=>scores(s).map(t=>[t.对,t.错,t.待定,t.来源不足]);
assert.deepEqual(totals('strict'),[[4,3,0,8],[3,4,0,8],[6,0,1,8],[4,3,0,8],[7,0,0,8]]);
assert.deepEqual(totals('initial'),[[5,3,0,7],[3,5,0,7],[6,1,1,7],[4,4,0,7],[7,1,0,7]]);
assert.deepEqual(totals('wei'),[[0,1,0,1],[1,0,0,1],[1,0,0,1],[1,0,0,1],[1,0,0,1]]);
assert.deepEqual(totals('remote'),[[0,6,0,11]]);
assert.equal(new Set(trials().filter(t=>t.verdict!==null).map(t=>t.layout)).size,5);
assert.deepEqual(scores('initial')[4].错例,['D7269']);
assert.deepEqual(scores()[2].弃例,['D9115']);
assert.deepEqual(scores('initial')[2].错例,['D7269']);
assert.equal(trials().find(t=>t.号==='D12255'&&t.name==='近者').prediction,null);
assert.throws(()=>trials('pooled'),/Unknown/);

const args=process.argv.slice(2);
assert.ok([0,1,2,3,7].includes(args.length),'Expected R24, optionally F HTML, W extract, then D W S M PDFs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const rowsFor=k=>[...branches,...remote,...cover,...routes,...periods].filter(t=>t.号.startsWith(k));
if (args.length) {
    const result=retrieve(args[0]);
    assert.equal(result.blocks.length,511);
    assert.deepEqual(result.cover,cover.filter(t=>t.号.startsWith('D')).map(t=>t.号));
    assert.deepEqual(result.remote,remote.map(({号,四柱,支对})=>({号,四柱,支对})));
    assert.deepEqual(result.branches,branches.map(({号,四柱,三支})=>({号,四柱,三支})));
    for (const t of rowsFor('D')) {
        const b=result.blocks.find(r=>'D'+r.number===base(t));
        assert.equal(b.chart,t.四柱);
        if (t.锚) assert.ok(b.passage.includes(t.锚),t.号);
    }
}
if (args[1]) {
    const lines=readFileSync(args[1],'utf8').split(/\r?\n/).map(l=>l.replace(/<[^>]*>/g,'').trim().replace(/\s+/g,' '));
    const offset=lines.indexOf('盖头说')-575;
    assert.deepEqual(lines.flatMap((l,j)=>l.includes('盖头')?[j-offset]:[]),[547,575,576,709,955,1000,1006,1023,1058,1510]);
    const section=i=>lines.slice(i+offset,i+offset+([576,1023].includes(i)?1:i===1846?4:3)).join('/');
    const sections=[576,707,953,998,1004,1023,1056,1508,1846].map(section);
    assert.equal(hash(sections.join('\n')),'a204af7af844d7b4df4ba5f3b4bd5a5a941bdfe1f4b7e4bb982a1646754bb18f');
    for (const t of rowsFor('F')) {
        const i=Number(base(t).slice(1));
        assert.equal(lines[i+offset].split(' ').slice(0,4).join('|'),t.四柱,t.号);
        if (t.锚) assert.ok(section(i).includes(t.锚),t.号);
    }
}
if (args[2]) {
    const extract=readFileSync(args[2],'utf8').replace(/\\n/g,'\n').replace(/\s+/g,'');
    const sections=extract.replace(/#\d+www\.sf280\.com-\d+-/g,'').split(/例(?=\d+、)|(?=49、乾造)/).slice(1);
    assert.equal(sections.length,103);
    assert.deepEqual(sections.filter(p=>p.includes('盖头')).map(p=>'W'+parseInt(p)),cover.filter(t=>t.号.startsWith('W')).map(t=>t.号));
    const selected=sections.filter(p=>rowsFor('W').some(t=>base(t)==='W'+parseInt(p)));
    assert.equal(hash(selected.join('\n')),'c47432395943c82f757e3ceb44e10860c5b2632de02c90813ebd5526c2434366');
    for (const t of rowsFor('W')) {
        const part=sections[Number(base(t).slice(1))-1];
        const [main,note]=part.split('沂水易士注：此造戊土');
        if (t.锚) assert.ok((['W83.b','W83.c'].includes(t.号)?note:main).includes(t.锚),t.号);
        if (t.运序) assert.ok(part.includes(t.运序.replaceAll('|','')),t.号);
    }
}
const digests=['D','W','S'].map(k=>witnesses.find(t=>t.本===k).摘要)
    .concat('3e2e924984f51628207bfec441729b1b616e4f051cfa3ea6661262888bba1f18');
for (const [j,file] of args.slice(3).entries()) assert.equal(hash(readFileSync(file)),digests[j]);
console.log('R76: 27 cover cases, 37 stage-specific observations, 17 branch frames and 11 sequences. No holdout.');
