import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { table } from '../relation-evidence-r47/graph.mjs';
import { seen } from '../support-paths-r68/audit.mjs';
import { witnesses } from '../source-collation-r69/audit.mjs';
import { contrasts } from '../restraint-outcomes-r70/audit.mjs';
import { pairs as previous } from '../dynamic-restraint-r71/audit.mjs';
import { screen,pairs,routes,lookup,exposed,summary,retrieve,frame,trials,scores } from './audit.mjs';

assert.deepEqual(summary(),{词检:40,首项损益:{不伤:14,伤:18,伤尽:2,条件伤:1,未断:5},
    功能明断行:['8185','8741','8761','11477','12149'],结构:27,重合:3,结构去重:25,对读:37,既见四柱:72});
for (const rows of [screen,pairs,routes]) {
    assert.equal(new Set(rows.map(t=>t.号??t.行)).size, rows.length);
    for (const r of rows) assert.ok(!Object.values(r).includes(''));
}
const old=seen();
assert.deepEqual([...exposed].filter(c=>!old.has(c)).sort(),['丁亥|辛亥|辛未|壬辰','己巳|甲戌|戊寅|丙辰'].sort());
assert.ok(!exposed.has('己酉|戊申|丁未|丙午'));
const get=id=>routes.find(t=>t.号===id);
for (const t of routes) {
    assert.equal(lookup(t.号,t.施者,t.受者,t.受者所涉功能),t);
    assert.equal(lookup(t.号,t.受者,t.施者,t.受者所涉功能),null);
    assert.equal(lookup(t.号,t.施者,t.受者,'未登记功能'),null);
    for (const k of [t.施者,t.受者]) {
        if (/^[年月日时].$/.test(k)&&t.四柱或设式.includes('|'))
            assert.ok(t.四柱或设式.split('|')['年月日时'.indexOf(k[0])].includes(k[1]),t.号);
    }
}
assert.equal(lookup('C7','月亥','日巳','生土').功能判语,'未断');
assert.equal(get('C16').功能判语,'并述');
assert.equal(get('C19').功能判语,'无对象');
assert.equal(get('C18').功能判语,'能');
assert.equal(get('C22').损益,'未断');
assert.equal(get('C23').损益,'未断');
assert.equal(get('C24').损益,'伤');
assert.deepEqual(routes.filter(t=>t.损益==='相伤').map(t=>[t.定位,t.受者所涉功能,t.功能判语]),
    [['S40','制丁','不行'],['S40','制癸','不行']]);
assert.deepEqual(['C11','C12','C13','C14','C15'].map(id=>get(id).功能判语),['不能','未断','未断','行','未断']);
const claims=table('../capacity-r67/claims.tsv');
for (const id of ['C9','C10']) {
    const r=get(id);
    assert.equal(claims.find(t=>t.行===r.定位 && t.主体===r.受者 && t.作用+t.对象===r.受者所涉功能).判语,r.功能判语);
}
for (const [a,b] of [['B2','W5'],['B3','W8'],['B4','W10'],['C20','D4648']]) {
    const t=contrasts.find(r=>r.编号===b);
    assert.equal(a==='B2'?get(a).损益:get(a).入项,a==='B2'?t.另判:t.克辞);
}
for (const [a,b] of [['B5','W2a'],['B6','W3a'],['B7','W3b'],['C6','P12'],['C7','P10'],['C13','P01']]) {
    const p=previous.find(t=>t.编号===b);
    assert.equal(p.后辞,'未断');
    assert.ok([get(a).锚,get(a).定位].some(v=>[p.证据一,p.证据二,p.案].includes(v)));
}
const strict=frame(), wide=frame(true);
assert.deepEqual(strict.filter(t=>t.verdict!==null).map(t=>t.lines),[['5972'],['6556'],['11477']]);
assert.deepEqual(wide.filter(t=>t.verdict===true).map(t=>t.lines),[['5972'],['6556'],['10185','12909'],['13095']]);
assert.equal(strict.find(t=>t.lines.includes('6486')).verdict,null);
assert.equal(wide.find(t=>t.lines.includes('6486')).verdict,null);
assert.deepEqual(scores().map(t=>[t.对,t.错,t.待定,t.不可核]),[2,1,2,2,3,1].map(c=>[c,3-c,0,22]));
assert.deepEqual(scores(true).map(t=>[t.对,t.错,t.待定,t.不可核]),[4,1,4,4,4,2].map(c=>[c,5-c,0,20]));
assert.equal(trials().filter(t=>t.prediction===null).length,9);
assert.deepEqual(scores(true).find(t=>t.model==='乙透免伤').反例,['13095']);
assert.deepEqual(scores().find(t=>t.model==='卯邻未免伤').反例,['6556']);
// Counterfactual fixtures test accounting only.
const fixture={...pairs[0],子受损:'伤'};
assert.throws(()=>frame(true,[{...fixture,子受损:'不能助壬'}]),/Invalid/);
assert.throws(()=>frame(true,[{...fixture,四柱:'己巳|甲戌|戊寅|丙辰'}]),/Invalid/);
assert.equal(frame(true,[fixture,{...fixture,子受损:'穿破'}])[0].verdict,true);
assert.equal(frame(false,[fixture,{...fixture,子受损:'不伤'}])[0].verdict,null);
const partial=scores(false,[fixture]).find(t=>t.model==='贴则伤');
assert.deepEqual([partial.待定,partial.明确正确,partial.有效命中],[1,'不适用','0/1 (0.0%)']);
assert.equal(scores(false,[pairs[0]])[0].有效命中,'不适用');

const args=process.argv.slice(2);
assert.ok([0,1,4].includes(args.length),'Expected transcript optionally followed by D, W and S PDFs');
if (args.length) {
    const {blocks,words,branches}=retrieve(args[0]);
    assert.equal(blocks.length,511);
    for (const [rows,hits] of [[screen,words],[pairs,branches]])
        assert.deepEqual(rows.map(t=>[+t.行,t.四柱]),hits.map(t=>[t.number,t.chart]));
    for (const r of [...screen,...pairs,...routes.filter(t=>t.号.startsWith('C'))]) {
        const b=blocks.find(t=>t.number===Number(r.行??r.定位));
        assert.equal(b.chart,r.四柱??r.四柱或设式);
        if (r.篇) assert.equal(r.篇,b.chapter);
        assert.ok(b.passage.includes(r.锚??r.底稿锚),r.号??r.行);
    }
    assert.ok(blocks.find(t=>t.number===10507).passage.includes('甲木生于寅月寅时'));
}
for (const [i,file] of args.slice(1).entries())
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),witnesses.find(t=>t.本===['D','W','S'][i]).摘要);
console.log('R72: 40 lexical hits, 27 structural records, 25 charts, 37 comparisons. Development only.');
