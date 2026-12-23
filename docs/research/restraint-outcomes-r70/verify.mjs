import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { frame, contrasts, exposed, triples, select, complete, scores, trials, relation } from './audit.mjs';
import { inventory } from '../food-control-r57/screen.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { seen } from '../support-paths-r68/audit.mjs';
import { verdict, witnesses } from '../source-collation-r69/audit.mjs';

const pick = id=>contrasts.find(t=>t.编号===id);
const keys = frame.map(({行,四柱,A,B,C})=>({行,四柱,A,B,C}));
assert.deepEqual([keys.length,new Set(frame.map(t=>t.四柱)).size,contrasts.length,
    new Set(contrasts.map(t=>t.编号)).size,exposed.size],[52,52,28,28,62]);
const known=seen();
for (const c of exposed) assert.ok(known.has(c),c);
for (const {四柱,A,B,C,入,出,原克} of frame) {
    assert.deepEqual(triples(四柱),[{A,B,C}]);
    for (const s of [入,出]) assert.ok(['未','类','直','位','能','否','泄'].includes(s));
    assert.ok(['未','行','语行','语止'].includes(原克));
}
for (const t of contrasts) {
    assert.equal(relation(t.编号,t.A,'克',t.C),t.克辞);
    if (t.原造==='-') {assert.equal(t.语境,'设式');continue;}
    const actors=inventory(t.原造);
    for (const a of [t.A,t.B,t.C]) {
        if (/^[年月日时][甲乙丙丁戊己庚辛壬癸]$/.test(a)) assert.ok(a in actors,a);
        if (/^[年月日时][子丑寅卯辰巳午未申酉戌亥]$/.test(a))
            assert.equal(t.原造.split('|')['年月日时'.indexOf(a[0])][1],a[1]);
    }
    if (['D6907','D7129','D12667'].includes(t.编号))
        assert.deepEqual(Object.keys(actors).filter(a=>/[丙丁]$/.test(a)),[t.C]);
    const row=frame.find(r=>'D'+r.行===t.编号);
    if (row) assert.deepEqual([row.四柱,row.A,row.B,row.C,row.扫描页],[t.原造,t.A,t.B,t.C,t.定位]);
}
assert.deepEqual(frame.filter(complete).map(t=>t.行),['2976','7129','7693']);
assert.ok(frame.filter(complete).every(t=>t.原克==='未'));
const strict=scores(trials()), broad=scores(trials(true));
for (const [report,knownCount,exp] of [[strict,3,[[3,0],[0,3],[1,2],[0,1],[0,0]]],
    [broad,6,[[5,1],[1,5],[1,5],[0,1],[0,0]]]]) {
    assert.deepEqual(Object.values(report).map(s=>s.出判),[52,52,52,5,3]);
    assert.deepEqual(Object.values(report).map(s=>[s.正确.length,s.错误.length]),exp);
    for (const s of Object.values(report)) {
        assert.equal(s.可核,knownCount);
        assert.equal(s.无标签+s.可核,52);
        assert.equal(s.待定.length+s.正确.length+s.错误.length,s.可核);
    }
}
assert.deepEqual(strict.居间即止.错误,['9575','12627']);
assert.deepEqual(strict.首段即止.错误,['12627']);
assert.deepEqual(broad.恒行.错误,['9069']);
assert.equal(relation('D12935','月寅','生','火'),'能生火');
assert.equal(relation('D12935','月寅','生','时丙'),'未断');
assert.equal(relation('D12935','年壬','克','时丙'),'无记录');
assert.equal(relation('D6907','年癸','生','月乙'),'未断');
assert.equal(relation('D6907','月乙','泄','年癸'),'泄');
assert.equal(relation('D6907','年癸','克','时丁'),verdict('D',6907,'明干','论乙介入后的终态','年癸','克','时丁'));
assert.equal(verdict('D',4648,'五行','原局','金','克','木'),'否');
assert.equal(relation('D4648','金','克','木'),'不克');
assert.equal(relation('X4648','月子','克','时午'),verdict('X',4648,'支','原局','月子','克','时午'));
assert.equal(relation('D2810','水','克','火'),'未断');
assert.equal(relation('D2790','年己','克','月癸'),'未断');
assert.equal(relation('D12627','年壬','生','月甲'),'生行');
assert.equal(relation('D12627','月甲','生','时丙'),'未断');
assert.equal(relation('D12667','月甲','生','时丁'),'能生');
assert.equal(relation('W9','月丙','克','年庚'),'反制');
assert.equal(relation('W9','年庚','生','月丙'),'无记录');
assert.equal(relation('W10','时壬','生','月甲'),'让步生');
assert.deepEqual(contrasts.filter(t=>t.编号.startsWith('W')).map(t=>t.克辞),
    ['未断','克轻','克轻','不克','不克','仍克','仍克']);
const hx=JSON.parse(readFileSync(new URL('../official-bridge-r62/readings.json',import.meta.url),'utf8')).find(t=>t.id==='HX');
for (const id of ['XH','XH2','XH3']) {
    const t=pick(id);
    assert.equal(t.原造,hx.chart);
    assert.ok(hx.claims.some(c=>c[0].startsWith(id==='XH3'?'设换':'原局') && c.at(-1)===t.核对词));
}
assert.equal(relation('XH2','煞','克','身'),'未断');
assert.equal(relation('XH3','财','生','煞'),'未断');
const args=process.argv.slice(2);
assert.ok([0,1,3].includes(args.length),'Expected transcript optionally followed by D and W PDFs');
if (args.length) {
    const blocks=scan(args[0]);
    assert.equal(blocks.length,511);
    assert.deepEqual(select(args[0]),keys);
    for (const t of [...frame,...contrasts.filter(t=>t.编号.startsWith('D'))]) {
        const b=blocks.find(r=>r.number===Number(t.行??t.编号.slice(1)));
        assert.equal(b.chart,t.四柱??t.原造);
        assert.ok(b.passage.includes(t.底稿锚??t.核对词),String(b.number));
    }
    const p=blocks.find(b=>b.number===12627).passage;
    for (const cue of ['贴身相生','天干壬水克丙','财露生煞']) assert.ok(p.includes(cue));
}
for (const [i,file] of args.slice(1).entries())
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),witnesses.find(t=>t.本===['D','W'][i]).摘要);
console.log('R70: 52 year-stem triples, 28 contrasts, 62 known charts, no new holdout.');
