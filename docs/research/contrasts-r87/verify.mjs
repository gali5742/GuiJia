import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { external } from '../recovery-r86/frame.mjs';
import { distinctCharts,structure,mentions,difference,bindings,top } from './frame.mjs';
import { frame,families,links,extra,read,readings,verdict,evaluate,outputs } from './audit.mjs';

const pinned={
    "protocol.md": "b6f4d4f7f788ecc1b26c377289d0fe80f388b5d1a2cfada9d84f047d6e4f0c4b",
    "frame.tsv": "ed068c07e50bd0ed447df83732228c75365d8e05007b128e666a9ac58b303619",
    "mentions.tsv": "85d2806e743085f8e385c457714cf9fb209500dd5893807e9b887cc13d4974eb",
    "links.tsv": "0056032afdb6b883db0df14479ef971665c0fa620a8ff2055ae696ed6c873e91",
    "readings.tsv": "7adb66245aa52e732b9cf994aaf0ea61d68df49e1dd4105ef08fa267bf8f3225",
    "evidence.tsv": "3aa9ded19ab80c3fa7726f4b8920bff4f5b40a1d20252b118514460cc11ab927",
    "other.tsv": "cb478b044d26ad0c00772867877eda0f69487b6f792c21a74958dc02bca79f74",
    "outside.tsv": "83aec57a5cc41370f508b221e1977c5c9b95349105f38cb394f7ccd7eea116a1",
    "split.tsv": "b75521a98d17f11d750f77f0604d033cf721155af144768560bb59c7db27bb02"
};
for (const [name,digest] of Object.entries(pinned)) {
    const text=readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r','');
    assert.equal(createHash('sha256').update(text).digest('hex'),digest,name);
}
const cues=read('mentions'), evidence=read('evidence'), split=read('split');
assert.deepEqual(cues.map(t=>t.号),links.map(t=>t.号));
assert.equal(cues.length,55);
assert.equal(frame.length,58);
assert.equal(new Set(frame.map(t=>t.甲造+t.乙造)).size,58);
for (const r of frame) {
    const diff=difference(r.甲造,r.乙造);
    for (const [k,v] of Object.entries(diff)) assert.equal(r[k],String(v));
    assert(r.异柱==='1'||r.同干==='是'||r.换字==='0');
    assert.notEqual(r.甲造,r.乙造);
    assert.equal(r.同干五合,r.同干==='是'?bindings(r.甲造).join('/')||'无':'-');
}
assert.deepEqual(['异柱','异位','换字'].map(k=>frame.filter(t=>t[k]===(k==='换字'?'0':'1')).length),[34,10,4]);
assert.equal(families.length,30);
assert.equal(new Set(families.map(t=>top(t.甲造))).size,26);
const matched=families.filter(t=>t.同干五合!=='无');
assert.equal(matched.length,16);
const ids=new Set(matched.flatMap(t=>[...t.左.split('/'),...t.右.split('/')]));
assert.deepEqual([...ids].sort(),readings.map(t=>t.行).sort());
for (const t of readings) {
    assert(t.化==='?'||t.合==='+');
    assert(t.宜==='?'||t.合==='+');
}
assert.equal(evidence.length,46);
assert.deepEqual(split.filter(t=>t.归类==='单').map(t=>t.行),['1728','2626','12783']);
const [d,f]=process.argv.slice(2);
if (d) {
    const blocks=scan(d);
    assert.equal(blocks.length,511);
    assert.equal(distinctCharts(d).size,503);
    assert.deepEqual(asTable(structure(d)),frame);
    const raw=structure(d,false);
    assert.equal(raw.length,57);
    assert.equal(raw.filter(t=>t.同干==='是').length,29);
    const byId=new Map(blocks.map(t=>[String(t.number),t]));
    for (const t of read('outside')) assert.equal(byId.get(t.号.slice(1)).chart,t.四柱);
    const dcues=cues.filter(t=>t.号.startsWith('D'));
    assert.deepEqual(mentions(d).filter(t=>t.号.startsWith('D')),dcues);
    for (const t of links.filter(t=>t.号[0]==='D' && t.对读.startsWith('D'))) {
        const at=blocks.findIndex(b=>b.number===Number(t.号.slice(1)));
        if (!['自比','隔造'].includes(t.类型)) assert.equal('D'+blocks[at-1].number,t.对读,t.号);
        assert(byId.has(t.对读.slice(1)));
    }
    for (const t of [...readings,...split]) assert(byId.get(t.行).passage.includes(t.录文锚点),t.行);
    assert.deepEqual(blocks.filter(t=>/能.{1,12}不能/.test(t.passage)).map(t=>String(t.number)),split.map(t=>t.行));
    for (const row of evidence) for (const k of ['左','右']) {
        const id=row[k];
        if (id[0]==='D') assert(byId.get(id.slice(1)).passage.includes(row[k+'锚']),id);
    }
    assert.deepEqual(blocks.filter(t=>t.passage.includes('只换')).map(t=>'D'+t.number),
        links.filter(r=>['一字','一时','二字'].includes(r.类型)).map(t=>t.号));
}
if (f) {
    assert.deepEqual(mentions(d,f),cues);
    const lines=external(f);
    for (const r of extra.filter(t=>t.号[0]==='F'))
        assert(lines[Number(r.号.slice(1))-3].startsWith(r.四柱或设式.replaceAll('|',' ')));
    for (const t of evidence.filter(r=>r.左[0]==='F'))
        for (const k of ['左','右']) assert(lines[Number(t[k].slice(1))-1].includes(t[k+'锚']));
}
const generated=outputs();
const {ledger,swaps,cross,scores,variants}=generated;
const one=swaps.filter(r=>r.类型==='一字');
assert.deepEqual([one.length,one.filter(r=>r.换字===1).length,one.filter(r=>r.异位===1).length],[9,7,4]);
for (const r of swaps.slice(0,14)) assert(evidence.some(t=>t.左===r.左 && t.右===r.右));
assert.equal(ledger.length,22);
assert.equal(new Set(ledger.map(t=>t.号)).size,22);
assert.equal(new Set(ledger.map(t=>t.干序)).size,14);
assert.deepEqual(cross.map(t=>[t.双判,t.干序组,t.同]),[[4,4,4],[1,1,0],[2,2,1]]);
assert.deepEqual(scores.filter(t=>t.向==='正'&&t.法==='照搬').map(t=>[t.D,t.L,t.对,t.错,t.核内待]),[[4,4,4,0,0],[1,2,0,1,1],[3,2,1,1,0]]);
assert.equal(variants.find(t=>t.方案==='去除直接只换'&&t.层==='化').双判,0);
assert.equal(verdict('?'),null);
assert.throws(()=>verdict('欲合'));
assert.equal(evaluate([])[0].明确正确,'不适用');
assert.deepEqual(bindings('丁亥|壬寅|丙午|丁酉'),['年丁月壬','月壬时丁']);
const flip=difference('丙子|己亥|乙丑|壬午','己亥|丙子|乙丑|壬午');
assert.deepEqual([flip.异位,flip.换字,flip.月令],[4,0,'异']);
assert.equal(difference('戊子|戊午|戊戌|戊午','戊子|戊子|戊戌|戊午').换字,1);
for (const [name,rows] of Object.entries(generated))
    assert.deepEqual(asTable(rows),read(name),name);
function asTable(rows) {
    return rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,String(v)])));
}
console.log('R87 passed: 58 structural contrasts, 22 stem-pair questions, 55 cues, 46 comparisons'+
    (d?', D verified':'')+(f?', F verified':'')+'.');
