import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { render } from './view.mjs';
import { build, assemble, validate } from './graph.mjs';
import { compare } from './compare.mjs';
import { collect, read, record } from './records.mjs';
import { checkCharts } from '../semantics-r79/audit.mjs';

for (const file of ['graph','project','records']) {
    const js=readFileSync(new URL(file+'.mjs',import.meta.url),'utf8');
    assert.doesNotMatch(js,/semantics-r79\/(?!sources\.tsv)|assertions\.tsv|compare\.mjs/);
}
const graph=build(),report=compare(graph);
assert.deepEqual(report.diff,[]);
assert.equal(Object.keys(report.counts).length,19);
assert.equal(report.rows.length,142);
assert.ok(report.rows.every(t=>t.历史限定&&t.不外推));
assert.deepEqual(report.summary,{问题:141,判读:142,引证:168,见证:51,案:48,直接:88,校读:54,
    填空:181,改释:19,旁证:14,干预:10,成化:3,异读:[['AM1','AM2']]});
assert.equal(Object.values(report.byField).reduce((n,t)=>n+t.直接,0),794);
assert.deepEqual(report.bySource.map(t=>[t.判读,t.直接]),[[78,53],[64,35]]);
assert.equal(graph.edges.length,28);
for (const t of graph.rows) {
    const copy=JSON.parse(JSON.stringify(graph.trace(t.号)));
    assert.deepEqual(copy.reading,t);
    for (const e of t.refs) assert.ok(graph.citedBy(t.见证,e.ref).includes(t.号));
    if (t.manual?.旁证&&t.manual.旁证!=='-') assert.ok(copy.also.length);
    assert.ok(Object.isFrozen(t.refs[0]));
}
assert.throws(()=>{graph.rows[0].判词='已行';},TypeError);
assert.deepEqual(graph.lookup('AM','申酉运','本案','作用','类:水','破','类:火'),{状态:'并存异读',记录:['AM1','AM2']});
assert.equal(graph.lookup('E','原局','本案','作用','月甲','生','时丙').状态,'未断');
assert.equal(graph.lookup('E','原局','本案','作用','月甲','克','日戊').状态,'未行');
assert.equal(graph.lookup('AD','原局','本案','形式','日子','冲','缺:午').状态,'无对象');
assert.equal(graph.lookup('AD','原局','本案','作用','日子','冲','时午'),null);
assert.throws(()=>graph.lookup('AM','申酉运'),/Full question/);
assert.throws(()=>graph.find({阶段名:'原局'}),/Invalid filter/);
assert.equal(graph.trace('absent'),null);
const ids=rows=>rows.map(t=>t.号);
assert.deepEqual(ids(graph.find({案:'D4648'})),['U1','V1','V2','V3','W1','W2']);
assert.deepEqual(graph.reverse('V1').同案出处,['U','V','W']);
assert.equal(graph.reverse('H1').各题引证.length,3);
assert.deepEqual(graph.citedBy('C','R45-outcome'),['C3','C4']);
assert.deepEqual(graph.citedBy('B','R45-transform'),['B2']);
assert.deepEqual(graph.citedBy('A','R45-transform'),['A2']);
assert.deepEqual(ids(graph.affected('E1').未由本项指及),['E3']);
assert.deepEqual(ids(graph.affected('AG1').targets),['AG2']);
assert.deepEqual(ids(graph.affected('AG4').targets),['AG5']);
assert.deepEqual(ids(graph.find({归因:'AG4'})),['AG6']);
assert.deepEqual(ids(graph.find({案:'D12627',主体:'年壬',判词:'行'})),['H1','H2']);
assert.deepEqual(ids(graph.find({案:'HX',语境:'本案',动作:'破'})),['BI4']);
for (const id of ['C3','C4','AI4']) {
    const t=graph.trace(id).links[0].trace;
    assert.equal(t.reading.判词,'成化');
    assert.equal(t.links[0].trace.reading.动作,'合');
}
for (const id of ['AO3','AN1','AP2']) {
    const r=graph.trace(id);
    assert.ok(!['恢复','独接'].includes(r.reading.判词));
    assert.equal(r.links.length,0);
}
const input=collect(), notes=read('annotations');
assert.throws(()=>record(input[0].s,'78.roles.D10507'),/Crossed case/);
assert.throws(()=>record(input[0].s,'69.evidence.D'),/Ambiguous/);
assert.throws(()=>assemble(input,notes.filter(t=>t.号!=='I1')),/Incomplete/);
const initial=assemble(input,notes.filter(t=>t.号!=='T3'));
assert.equal(initial.find(t=>t.号==='T3').语境,'本案');
assert.throws(()=>validate(initial),/Reading changed T3/);

// Prove the direct mapping depends on the old cells independently of the review hashes.
const modified=structuredClone(input);
modified.find(t=>t.号==='V1').refs[0].row.判语='行';
const altered=assemble(modified,notes);
assert.equal(altered.find(t=>t.号==='V1').判词,'行');
assert.throws(()=>validate(altered),/Source changed V1/);
const mutations=[
    ['AG6',{对象:'@AG2'}],['AG3',{对象:'@AG5'}],['E4',{对象:'@E3'}],['E4',{主体:'@X1'}],
    ['K3',{对象:'@K5'}],['AH2',{主体:'时乙'}],['C3',{主体:'年乙'}],['AI4',{主体:'产:金'}],
    ['V1',{来源:'69.evidence.X~4648~冲'}],['AB4',{判词:'未行'}],['BI5',{语境:'本案'}],
    ['AL2',{主体:'年壬'}],['AO3',{判词:'恢复'}],['AN1',{判词:'恢复'}],['AP2',{判词:'独接'}],
    ['AM1',{判词:'行'}],['H1',{对象:'时丙'}],['AD2',{判词:'未行'}]
];
for (const [id,patch] of mutations) {
    const rows=graph.rows.map(r=>r.号===id?{...r,...patch}:r);
    assert.throws(()=>validate(rows),/Invalid scope|Reading changed|Lost citation|Missing product|Absent endpoint/,id);
}
assert.throws(()=>validate(graph.rows.slice(1)),/Invalid scope|Incomplete/);

// Exercise the standalone viewer without an installed browser or network.
const elements=new Map();
const document={
    getElementById(id) {
        if (!elements.has(id)) elements.set(id,{value:'',checked:false});
        return elements.get(id);
    },
    querySelector(){return null;}
};
const html=render(graph);
assert.equal(html.match(/<script>/g).length,1);
runInNewContext(html.split('<script>')[1].split('</script>')[0],{document},{timeout:5000});
const el=id=>elements.get(id);
assert.match(el('side').innerHTML,/AG6/);
for (const [group,counts] of Object.entries(report.counts)) {
    el('group').value=group;
    el('group').onchange();
    assert.equal(el('total').textContent,counts.判读+' 条判读');
}
el('search').value='F998';
el('search').oninput();
assert.match(el('side').innerHTML,/并存异读/);
el('reset').onclick();
assert.equal(el('total').textContent,'142 条判读');
for (const row of graph.rows) {
    document.onclick({target:{closest:()=>({dataset:{id:row.号},classList:{contains:()=>true}})}});
    assert.ok(el('side').innerHTML.includes(row.号+'　'+row.判词));
}
el('reset').onclick();
el('manual').checked=true;
el('manual').onchange();
assert.equal(el('total').textContent,'54 条判读');
if (process.argv[2]) assert.equal(checkCharts(process.argv[2]),511);
console.log('R80: 19 contrasts, 141 questions, 142 readings (88 direct, 54 annotated), 168 citations; '+
    mutations.length+' negative checks. No holdout.');
