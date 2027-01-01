import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { table } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { order,extract } from './frame.mjs';
import { read,frame,readings,outputs,verdict,review } from './audit.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const pinned = {
    "protocol.md": "dd3a675378b1645949151c2cdb596d5497d1865caa98dcaf0ccfe3607994831b",
    "frame.tsv": "0bbbf8de53ba69e5b5b3d25beb82ca110b64fdd19bf1693d4458d004e593a999",
    "readings.tsv": "1e7cbdf163f0562ca8419f2ffacb63cbd3901e6d05700ca5b07f649b1d7c5ff6",
    "evidence.tsv": "0a53cf45601a4133ae90e69f8e0dba20d60765d758946ef6c89f842bea31f76a",
    "interventions.tsv": "5ae5da7f3ab563da19977bf9c3d43a4d0eb5da7a6fd5ccc92650e9c6007eb844"
};
for (const [name,digest] of Object.entries(pinned)) {
    const data=readFileSync(new URL(name,import.meta.url),'utf8');
    assert.equal(hash(data.replaceAll('\r','')),digest,name);
}
const evidence=read('evidence'), interventions=read('interventions');
const cited=[...evidence,...interventions];
for (const rows of [evidence,interventions]) assert.equal(new Set(rows.map(t=>t.号)).size,rows.length);
for (const r of [...readings,...cited]) assert(Object.values(r).every(v=>v.trim()));
assert.equal(frame.length,105);
assert.equal(new Set(frame.map(t=>t.四柱)).size,105);
assert.deepEqual(readings.map(t=>t.行),frame.map(t=>t.行));
assert.equal(order('甲子|乙丑|丙寅|戊辰'),null);
for (const t of frame) assert.deepEqual(order(t.四柱),{四干:t.四干,次序:t.次序});
if (process.argv[2]) {
    const source=scan(process.argv[2]);
    assert.equal(source.length,511);
    assert.deepEqual(extract(process.argv[2]),frame);
    const byId=new Map(source.map(t=>[String(t.number),t.passage]));
    for (const r of readings) assert(byId.get(r.行).includes(r.原句),r.行);
    for (const r of cited.filter(t=>t.号.startsWith('D'))) {
        const p=byId.get(r.号.slice(1));
        assert(p.includes(r.证一) && p.includes(r.证二),r.号);
    }
}
if (process.argv[3]) {
    const data=readFileSync(process.argv[3]);
    assert.equal(hash(data),'2723f992b0c90f45a5762ebaff11e8c8b83df1ded4dba7af38df62731734d63b');
    const lines=data.toString('utf8').split(/\r?\n/).map(l=>l.replace(/<[^>]*>/g,''));
    for (const r of cited.filter(t=>t.号.startsWith('F'))) {
        const l=lines[parseInt(r.号.slice(1),10)-1];
        assert(l.includes(r.证一) && l.includes(r.证二),r.号);
    }
}
const w=table('../reinforcement-r77/routes.tsv').find(t=>t.号==='W100.a');
assert.equal(w.锚,evidence.find(t=>t.号==='W100').证一);
assert.equal(w.下段,'辛生壬');
const previous=table('../support-outcomes-r84/ledger.tsv').filter(t=>t.外向实述!=='未断');
assert.equal(previous.length,5);
for (const r of previous) assert(evidence.some(t=>t.号===r.号 && t.受者===r.受端));
const generated=outputs();
const {ledger,cross,results,compare,sensitivity,recount}=generated;
assert.equal(ledger.length,210);
assert.equal(new Set(ledger.map(t=>t.号)).size,210);
for (let i=0;i<ledger.length;i+=2) {
    const a=ledger[i], b=ledger[i+1];
    assert.deepEqual([a.中,a.受,a.后,a.后邻],[b.施,b.中,b.前,b.前邻]);
}
assert.deepEqual(ledger.filter(t=>t.序==='金水木').map(t=>t.号),compare.map(t=>t.号));
assert.equal(compare.length,45);
assert.deepEqual(compare.filter(t=>t.前对!=='同'||t.后对!=='同').map(t=>t.号),['10053b','12647a']);
assert.equal(verdict('能','实述'),null);
assert.equal(verdict('否','实述'),null);
assert.equal(verdict('类','含能力'),null);
assert.equal(verdict('?','含类读'),null);
assert.throws(()=>verdict('旺','实述'));
assert.deepEqual(cross.filter(t=>t.序==='合计').map(t=>[t['++'],t['--'],t.双判造,t.后可核造]),
    [[5,0,3,8],[6,1,5,12],[12,1,10,24]]);
assert.equal(sensitivity.find(t=>t.方案==='撤长链' && t.读==='实述').双判问,'7129a');
assert.equal(results.find(t=>t.序==='土金水' && t.读==='实述' && t.假设==='全肯').明确正确,'不适用');
assert.deepEqual(results.filter(t=>t.序==='合计' && t.假设==='前肯').map(t=>[t.D,t.L,t.对,t.错]),
    [[10,10,5,0],[11,16,6,0],[25,30,12,0]]);
assert.deepEqual(recount.filter(t=>t.试法==='全行').map(t=>[t.N,t.L,t.对]),[[23,3,2],[23,2,1],[23,1,1]]);
assert.equal(interventions.length,12);
assert(interventions.every(t=>review(t).恢复所缺!=='齐备'));
const example={原始作用:'行',阻时:'明停',后期:'后运',去阻:'明去',后判:'行',同路:'同路'};
assert.equal(review(example).去阻兼复行,'同见');
for (const variant of [{原始作用:'初看'},{阻时:'不能'},{后判:'可通'},{同路:'换源'},
    {同路:'同职'},{同路:'同类'},{后期:'复评'},{后期:'同局'},{去阻:'能破'}])
    assert.equal(review({...example,...variant}).去阻兼复行,'未证');
assert.equal(review({...example,去阻:'未断'}).恢复所缺,'齐备');
for (const [name,items] of Object.entries(generated))
    assert.deepEqual(items.map(t=>Object.fromEntries(Object.entries(t).map(([k,v])=>[k,String(v)]))),read(name),name);
console.log('R85 passed: 105 charts, 210 pairs, 45 R68 comparisons, 12 intervention reviews'+
    (process.argv[2]?', D verified':'')+(process.argv[3]?', F verified':'')+'.');
