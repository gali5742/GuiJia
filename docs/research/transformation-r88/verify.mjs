import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { external } from '../recovery-r86/frame.mjs';
import { frame,paths,selectD,selectF } from './frame.mjs';
import { catalog } from './catalog.mjs';
import { outputs,ledger,predict,read,score } from './audit.mjs';

const pins={
    "protocol.md": "eeb03cdaf022904b5d4627f934d07f241ad794e549c3a1ae35968a3de6c72629",
    "frame.tsv": "d899f733e4475b8eec3aa16b97f25100d7a2d73afbddbe7a72005d6ff23007ab",
    "hits.tsv": "d5d603262fb389a2827bdae13edbca79bf5f1081869d77b82136353d4d87f873",
    "screen.tsv": "181421999b4a839062760a372e0fa7dacb40a783c0c2233e3ff3ef12a016428a",
    "readings.tsv": "946d552b77b0a074e42a6a865571376b9c7e463b3da93d4e6296742cc0c5ce46",
    "actions.tsv": "d42ff6cedb182e5d106448b57a6592f9e30122be10836026775efe38dd642387",
    "evidence.tsv": "075c805b6e89122bdfe058c3842691b6a8b2abde53f864e689fabd475d26568f",
    "catalog.tsv": "f4a6b2db9ee2242e2c07d27ab33db59ad89b57589807267ad8e1a694200c9c3e",
    "contrasts.tsv": "c8db4b1e6cc4e0713165622a6b6ebe047d031173f08ecc0e00d7d4682c077c16"
};
for (const [name,hash] of Object.entries(pins)) {
    const source=readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r','');
    assert.equal(createHash('sha256').update(source).digest('hex'),hash,name);
}
const rows=read('frame'),hits=read('hits'),cases=read('catalog'),notes=read('readings');
const actions=read('actions'),evidence=read('evidence'),pairs=read('contrasts');
assert.deepEqual(hits.map(t=>t.号),read('screen').map(t=>t.号));
assert.deepEqual([hits.length,evidence.length,pairs.length,cases.length],[116,55,13,42]);
assert.equal(new Set(hits.map(t=>t.号)).size,116);
assert.deepEqual([rows.length,new Set(rows.map(t=>t.号)).size,new Set(rows.map(t=>t.四柱)).size],[97,97,81]);
assert.deepEqual([...new Set(rows.flatMap(t=>t.行.split('/')))].sort(),notes.map(t=>t.行).sort());
assert.equal(notes.length,82);
for (const t of rows) assert(paths(t.四柱,t.行.split('/')).some(r=>r.号===t.号));
assert.deepEqual(paths('丁亥|壬寅|丙子|丁酉',[1]),[]);
assert.deepEqual(paths('甲寅|乙卯|丙午|丁巳',[1]),[]);
const changes=paths('丁未|壬寅|甲子|丙寅',[10507]);
assert.deepEqual(changes.map(t=>t.原向+t.拟产物+t.拟向),['克木生']);
for (const p of pairs) for (const id of [p.左,p.右]) assert(evidence.some(t=>t.号===id),id);
const chart=id=>cases.find(t=>t.号===id).四柱;
assert.equal(chart('D10507'),'丁未|壬寅|甲子|丙寅');
assert.equal(chart('D11773').slice(0,5),chart('D4968').slice(0,5));
assert.equal(chart('D9405').slice(-5),chart('D9385').slice(-5));
const generated=outputs(),ls=generated.ledger;
for(const [name,data] of Object.entries(generated))
    assert.deepEqual(data.map(t=>Object.fromEntries(Object.entries(t).map(([k,v])=>[k,String(v)]))),read(name));
assert.deepEqual(['方向','合','化','O','P'].map(k=>ls.filter(t=>t[k]===(k==='方向'?'异':'+')).length),[49,22,13,2,3]);
assert.equal(ls.filter(t=>t.O==='-').length,3);
assert.equal(ls.filter(t=>t.化==='-'||t.P==='-').length,0);
assert(!ls.some(t=>t.O!=='?'&&t.P!=='?'));
const row=id=>ls.find(t=>t.号===id);
assert.equal(row('10507月壬时丙').O,'?');
assert.equal(row('6486月壬时丙').P,'?');
assert.equal(row('6947月庚时壬').O,'?');
assert.equal(row('7693年辛日甲').P,'?');
assert.equal(row('12803月辛日甲').O,'?');
assert.equal(row('9405时己月壬').P,'?');
assert.throws(()=>ledger(rows,[...notes,{行:'12909',合:'+',化:'+'}],actions));
assert.throws(()=>ledger(rows,notes.map(t=>t.行==='12909'?{...t,合:'+'}:t),actions));
assert.throws(()=>ledger(rows,notes,[...actions,actions[0]]));
assert.equal(predict({合:'+',化:'-'},'O').按化换,true);
assert.equal(predict({合:'+',化:'-'},'P').按化换,false);
assert.equal(predict({合:'+',化:'-'},'P').仅化换,null);
assert.equal(predict({合:'+',化:'?'},'P').按化换,null);
assert.equal(score([])[0].明确正确,'不适用');
const check=score(ls).filter(t=>t.法==='按化换');
assert.deepEqual(check.map(t=>[t.出判,t.可核,t.对,t.错,t.核内待,t.出判无标]),[[13,5,0,0,5,13],[13,3,3,0,0,10]]);
const [d,f]=process.argv.slice(2);
if (d) {
    assert.equal(scan(d).length,511);
    assert.deepEqual(frame(d),rows);
    assert.deepEqual(catalog(d),cases);
    assert.deepEqual(selectD(d),hits.filter(t=>t.号[0]==='D'));
    const lines=readFileSync(d,'utf8').split(/\r?\n/);
    for(const t of notes) assert(lines[+t.行-1].includes(t.锚),t.行);
    for(const t of actions) assert(lines[parseInt(t.号,10)-1].includes(t.锚),t.号);
    for(const t of evidence.filter(t=>t.号[0]==='D')) assert(lines[Number(t.号.slice(1))-1].includes(t.锚),t.号);
}
if (f) {
    assert.deepEqual(selectF(f),hits.filter(t=>t.号[0]==='F'));
    const lines=external(f);
    for(const t of evidence.filter(t=>t.号[0]==='F')) assert(lines[Number(t.号.slice(1))-1].includes(t.锚),t.号);
    assert(lines[709].startsWith('丁丑 壬寅 庚子 乙酉'));
    assert(lines[1361].includes('甲子 丁卯 壬申 乙巳'));
    assert(lines[3200].includes('甲午 丁卯 壬申 乙巳'));
}
console.log('R88 passed: 97 paths, 116 cues, 55 evidence rows, 13 contrasts'+(d?', D verified':'')+(f?', F verified':'')+'.');
