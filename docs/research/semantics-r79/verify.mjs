import assert from 'node:assert/strict';
import { assertions, topics, sources, contrasts, contrast, lookup, trace, dossier, collisions,
    summary, reconcile, scores, validate, checkCharts } from './audit.mjs';

assert.deepEqual(summary(),{
    nodes:9254,edges:15601,claims:1870,groups:1716,repeats:140,异词:34,
    分类:{同义:17,分层:11,限读:6},专题:34,见证:51,案例含设式:48,四柱:46,未见簿:[],
    判读:142,问题:141,引用:168
});
assert.deepEqual(topics.map(t=>+t.题),Array.from({length:34},(_,i)=>i+45));
for (const t of topics) {
    assert.ok(t.目录 && t.record.row && t.未决或禁止外推);
    if (+t.题<=65) {
        assert.equal(t.record.row.专题,'R'+t.题);
        assert.ok(t.original.length && t.original.every(e=>e.node && e.quote));
    }
}
const review=reconcile();
assert.equal(review.find(t=>t.索引==='R59-R11155-c0').类别,'限读');
assert.equal(review.find(t=>t.索引==='R61-QU-c3').类别,'分层');
assert.deepEqual(scores().map(s=>[s.正确,s.错误,s.待定,s.无原判,s.有效命中.split(' ')[0]]),
    [[2,1,1,37,'2/4'],[2,0,2,37,'2/4'],[2,1,0,32,'2/3'],[2,0,1,32,'2/3']]);

assert.equal(new Set(contrasts.map(c=>c.号)).size,19);
const entries=contrasts.flatMap(c=>contrast(c.号).entries);
assert.deepEqual(entries.map(e=>e.claim.号).sort(),assertions.map(t=>t.号).sort());
assert.equal(new Set(entries.map(e=>e.source)).size,sources.length);
for (const e of entries) {
    const t=e.claim;
    assert.equal(e.independentEligible,false);
    assert.equal(e.authority,'既见研究对读');
    assert.ok(e.evidence.every(r=>r.node?r.evidence.quote:r.row && r.file));
    const q=lookup(e.source.见证,t.阶段,t.语境,t.维度,t.主体,t.动作,t.对象);
    assert.ok(q.记录.includes(t.号));
    assert.equal(q.状态,['AM1','AM2'].includes(t.号)?'并存异读':t.判词);
}
assert.deepEqual(lookup('AM','申酉运','本案','作用','类:水','破','类:火'),
    {状态:'并存异读',记录:['AM1','AM2']});
assert.equal(lookup('AD','原局','本案','作用','日子','冲','时午'),null);
assert.equal(lookup('AH','乙未运','本案','关系','时乙','合','年庚'),null);
assert.equal(lookup('C','原局','本案','作用','年乙','生','职:杀'),null);
assert.throws(()=>lookup('E','原局'),/Full identity/);
assert.deepEqual(dossier('D4648').map(t=>t.号),['U1','V1','V2','V3','W1','W2']);
assert.deepEqual(collisions(),{见证:[['U1','V1']],阶段:[['K2','K5'],['AB1','AB4'],['AF1','AF5']],
    语境:[['T1','T2'],['Y1','Y2'],['BF1','BF2'],['BI4','BI5']],维度:[],主体:[],动作:[],对象:[]});

const reads=ids=>ids.split(' ').map(id=>trace(id).claim.判词).join(' ');
assert.equal(reads('A1 A2 BA2 B3 C2 C3 C4'),'成立 不化 未断 候选 成化 行 受损');
assert.equal(trace('C3').links[0].links[0].claim.号,'C1');
assert.equal(trace('AI4').links[0].links[0].claim.号,'AI2');
assert.equal(trace('AI4').source.四柱,'丁未|壬寅|甲子|丙寅');
assert.equal(reads('E2 E3 AD2'),'未行 未断 无对象');
assert.equal(reads('G1 G2 H1 H2 H3'),'行 未行 行 行 未断');
assert.equal(trace('H1').evidence.length,3);
assert.equal(reads('AK1 AK2 AL1 AL2 AH1 AH2'),'分工 分工 行 行 成立 成立');
assert.equal(reads('R1 R2 S1 S2 T1 T2'),'行 不受 能 不能 表象 受阻');
assert.equal(reads('AA1 AA2 AB3 AB4 AE3 AE5'),'未行 行 免伤 未断 免克 未断');
assert.equal(reads('BH1 BH2 BH3 BI1 BI2 BI3 BI4 BI5'),'行 行 行 行 行 行 未行 行');
assert.equal(lookup('BH','原局','本案','作用','年子','破','职:印'),null);
assert.equal(reads('AG2 AG5 K2 K5'),'受阻 受阻 受阻 未断');
assert.equal(reads('AO1 AO2 AO3 AN1 AP2'),'行 未行 行 受扶 共攻');
assert.equal(trace('AO3').claim.主体,'藏:戌中戊');
assert.equal(trace('AP2').claim.主体,'组:运岁月亥');

// Source-specific attributions, including distinct paths inside the same period.
function bindings(rows) {
    assert.deepEqual(rows.filter(t=>t.维度==='干预').map(t=>[t.号,t.主体,t.动作,t.对象].join(' ')).sort(),
        ['E4 @E1 阻 @E2','X3 @X1 阻 @X2','G3 @G1 阻 @G2','I3 @I1 触发 @I2',
         'J4 @J2 解 @J1','J5 @J3 引 @J1','K3 @K1 阻 @K2','AE4 @AE2 阻 @AE3',
         'AG3 @AG1 阻 @AG2','AG6 @AG4 阻 @AG5'].sort());
}
bindings(assertions);
const edit=(id,patch)=>assertions.map(t=>t.号===id?{...t,...patch}:t);
assert.throws(()=>bindings(edit('AG6',{对象:'@AG2'})),assert.AssertionError);
assert.throws(()=>validate(edit('K3',{对象:'@K5'})),/Wrong edge/);
assert.throws(()=>validate(edit('E4',{主体:'@X1'})),/Wrong edge/);
assert.throws(()=>validate(edit('E4',{语境:'设式'})),/Wrong edge/);
assert.throws(()=>validate(edit('C3',{主体:'产:木'})),/Unbound product/);
assert.throws(()=>validate(edit('A2',{对象:'产:金'})),/Invalid product/);
assert.throws(()=>validate(edit('AB3',{判词:'未行'})),/Invalid claim/);
assert.throws(()=>validate(edit('H1',{主体:'时壬'})),/Wrong position/);
assert.throws(()=>validate(edit('AD2',{判词:'候选'})),/Absent endpoint/);
assert.throws(()=>validate(edit('AA2',{来源:'69.evidence.D~4648~金~生~水'})),/Wrong case/);
assert.throws(()=>validate(edit('H1',{来源:'78.roles.D12567'})),/Wrong chart/);
if (process.argv[2]) assert.equal(checkCharts(process.argv[2]),511);
console.log('R79 passed: 34 topics, 34 variant groups, 19 contrasts, 141 questions and 142 readings.');
