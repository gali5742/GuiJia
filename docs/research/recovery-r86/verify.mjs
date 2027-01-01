import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { table } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { windows as extract,selectD,selectF,external,form } from './frame.mjs';
import { read,windows,periods,screen,routes,targets,outputs,label,edges,trace,align,score } from './audit.mjs';

const pinned={
    "protocol.md": "a4e771820ef3d558360ed0e1907ddd6a73839fa7c83dac338d59636767725f62",
    "hits.tsv": "4e9ed8aac93c52d634d5ef8fcd5155d4c4567baa3fdf35f8a0f294afa404eab9",
    "windows.tsv": "2a84cbf02cdb9f272e266270dedf6da6b12fe3a1fc52482a7ee4f776fadbe263",
    "periods.tsv": "6a143f80af21e10d3f761f767c7c43a286be68673ac78e80b06039d059617c67",
    "screen.tsv": "5eb8c022a28e928584c4856b53069bd8e5eaa4022004c024adc0d93779d484d0",
    "routes.tsv": "31a73f80a7e906252a4e0f061b1ee209b77b3f6e490a43ccb27cb726619756fe",
    "targets.tsv": "392ec1c0fd45e14169d0f2823c19e2d39426453210f19a04141fd86e7fba20d1",
    "checks.tsv": "1e6e316f9125a955c3495c643408f335a0279bb9175307a65b743b9d3eaebbf9"
};
for (const [key,digest] of Object.entries(pinned)) {
    const text=readFileSync(new URL(key,import.meta.url),'utf8').replaceAll('\r','');
    assert.equal(createHash('sha256').update(text).digest('hex'),digest,key);
}
const hits=read('hits'), checks=read('checks');
const old=table('../downstream-r85/interventions.tsv');
assert.equal(old.length,12);
assert.deepEqual(routes.slice(0,12).map(t=>t.号),old.map(t=>t.号));
const wei=table('../continuity-r75/paths.tsv').find(t=>t.号==='W101');
assert.equal(wei.早断,routes.at(-1).证一);
assert.equal(wei.锚,routes.at(-1).证二);
assert.deepEqual(hits.map(t=>t.号),screen.map(t=>t.号));
assert.equal(screen.filter(t=>t.号[0]==='D').length,74);
assert.equal(screen.filter(t=>t.号[0]==='F').length,47);
assert.equal(new Set(windows.map(t=>t.号)).size,74);
assert.equal(new Set(routes.map(t=>t.号)).size,31);
assert.equal(new Set(targets.map(t=>t.号+t.阶段)).size,20);
assert.equal(periods.length,32);
for (const t of checks) assert(windows.some(w=>w.号===t.号));
const annotations=[...periods,...screen,...routes,...targets,...checks];
for (const t of annotations) assert(Object.values(t).every(s=>s.trim()));
function anchors(prefix,get) {
    for (const t of annotations) {
        const id=t.号||'D'+t.行;
        if (!id.startsWith(prefix)) continue;
        const passage=get(parseInt(id.slice(1),10));
        for (const field of ['短引','证','证一','证二','证三','锚一','锚二','原句'])
            if (t[field]) assert(passage.includes(t[field]),id+' '+t[field]);
    }
}
if (process.argv[2]) {
    const d=process.argv[2];
    assert.deepEqual(extract(d),windows);
    assert.deepEqual(selectD(d),hits.filter(t=>t.号.startsWith('D')));
    const blocks=scan(d);
    assert.equal(blocks.length,511);
    anchors('D',n=>blocks.find(r=>r.number===n).passage);
}
if (process.argv[3]) {
    const f=external(process.argv[3]);
    assert.deepEqual(selectF(process.argv[3]),hits.filter(t=>t.号.startsWith('F')));
    anchors('F',n=>f[n-1]);
}
const generated=outputs(), {ledger,results,limits,alignment}=generated;
assert.deepEqual(ledger.map(t=>t.号),windows.map(t=>t.号));
for (const t of ledger) {
    assert.equal(t.运形,form(t.原施[1],t.运));
    for (const k of ['生','克']) assert.equal(t[k]==='-',t[k+'向']==='-');
}
assert.equal(form('甲','癸巳'),'援制');
assert.equal(form('甲','丙寅'),'制同');
assert.throws(()=>label('-'));
const valid=ledger.filter(t=>'单合年'.includes(t.期));
assert.equal(valid.length,69);
assert.equal(new Set(valid.map(t=>t.四柱)).size,27);
assert.equal(edges(valid).length,88);
assert.equal(edges(valid.filter(t=>t.期==='单')).length,53);
assert.deepEqual(valid.filter(t=>t.去==='+').map(t=>t.号),['D5658丙寅']);
assert(results.filter(t=>t.问题==='实述').every(t=>t.L===0 && t.明确正确==='不适用'));
assert.deepEqual(limits.filter(t=>t.同称同向受制且中去==='有').map(t=>t.号),['F706','F748']);
assert.deepEqual(alignment.filter(t=>t.本端受援兼除所述阻因==='文字同见').map(t=>t.号),['D6022']);
assert(generated.trace.every(t=>t.恢复所缺!=='齐备' && t.接替所缺!=='齐备'));
// Constructed checks exercise the criteria, never counted as observations.
const base={原施:'年甲',动作:'生',原受:'日丁',后施:'年甲',后动:'生',后受:'日丁',
    层:'单',前:'行',中:'明停',后:'行',旧在后:'行'};
assert.equal(trace(base).恢复所缺,'齐备');
assert.equal(trace({...base,前:'未断'}).明停后同路行,'是');
for (const change of [{前:'未断'},{中:'去'},{中:'受制'},{后:'能'},{后施:'运甲'},
    {后受:'时丁'},{后动:'克'},{层:'类'},{层:'复评'},{层:'同局'},{旧在后:'停'}])
    assert.notEqual(trace({...base,...change}).恢复所缺,'齐备');
const sub={...base,后施:'运甲',层:'换',旧在后:'停'};
assert.equal(trace(sub).接替所缺,'齐备');
for (const change of [{旧在后:'?'},{旧在后:'参与'},{后受:'时丁'},{后动:'克'},{前:'不能'},{后施:'年甲'}])
    assert.notEqual(trace({...sub,...change}).接替所缺,'齐备');
const both=targets.find(t=>t.号==='D6022');
for (const change of [{增援到:'他端'},{处置:'制'},{阶段:'设运'},{处置对象:'他阻'}])
    assert.equal(align({...both,...change}).本端受援兼除所述阻因,'未证');
const trial=score([{号:'a',去:'否'},{号:'b',去:'?'},{号:'c',去:'+'}],'去','对照',t=>t.号==='c'?null:true);
assert.deepEqual([trial.错,trial.核内待,trial.出判无标,trial.反例],[1,1,1,'a']);
for (const [name,rows] of Object.entries(generated))
    assert.deepEqual(rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,String(v)]))),read(name),name);
console.log('R86 passed: 69 periods, 88 action questions, 121 passages, 31 routes'+
    (process.argv[2]?', D verified':'')+(process.argv[3]?', F verified':'')+'.');
