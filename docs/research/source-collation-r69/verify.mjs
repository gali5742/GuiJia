import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { scores, compare, seen } from '../support-paths-r68/audit.mjs';
import { witnesses, cases, claims, at, panels, verdict } from './audit.mjs';

assert.deepEqual(witnesses.map(t=>t.本),['D','R','S','X','W']);
assert.deepEqual([cases.length,new Set(cases.map(t=>t.四柱)).size,claims.length],[17,17,57]);
assert.deepEqual(['D','S','X','W'].map(k=>claims.filter(t=>t.本===k).length),[44,4,4,5]);
const known = seen();
for (const r of cases) {
    assert.ok(known.has(r.四柱));
    assert.match(r.页,/^\d+(-\d+)?$/);
    assert.ok(claims.some(t=>t.本==='D' && t.定位===r.行));
}
for (const t of claims) {
    if (t.本==='D') assert.ok(at(t.定位));
    else if (t.本==='X') assert.equal(t.定位,'4648');
    else if (t.本==='S') assert.ok(['48甲','48乙'].includes(t.定位));
    else assert.ok(t.本==='W' && ['68八','68十','68十一'].includes(t.定位));
    assert.equal(verdict(t.本,t.定位,t.层次,t.阶段,t.施者,t.作用,t.对象),t.判语);
}
const get = (n,l,f,k,t)=>verdict('D',n,l,'原局',f,k,t);
assert.equal(at(4648).底稿锚点,'金见水克木而生水');
assert.equal(at(4648).扫描校读,'金见水不克木而生水');
assert.equal(get(4648,'五行','金','克','木'),'否');
assert.equal(get(4648,'五行','金','生','水'),'行');
assert.equal(get(4648,'五行','水','生','木'),'行');
assert.equal(get(4648,'五行','木','生','火'),'无记录');
assert.equal(get(4648,'支','月子','冲','时午'),'无记录');
const xu = JSON.parse(readFileSync(new URL('../mediation-evidence-r51/readings.json',import.meta.url)))
    .find(r=>r.id==='4648-xu');
assert.equal(at(4648).四柱,xu.chart);
for (const [k,v] of Object.entries({incoming:'行',outgoing:'行',direct:'未断',clash:'否'})) {
    const [f,a,t,s] = k==='clash' ? [xu.clash[0],'冲',...xu.clash.slice(1)] : xu[k];
    assert.equal(({已行:'行',未行:'否',未断:'未断'})[s],v);
    assert.equal(verdict('X',4648,'支','原局',f,a,t),v);
}

assert.equal(get(1728,'支到干','年辰','生','时庚'),'否');
assert.equal(get(1728,'干到组','时庚','生','水'),'行');
for (const t of ['年壬','月壬']) assert.equal(get(1728,'明干','时庚','生',t),'无记录');
assert.equal(get(6526,'干','年癸','作用','未指明'),'能');
assert.equal(get(6526,'明干','年癸','生','日甲'),'无记录');
assert.equal(get(10971,'明干','年庚','生','月壬'),'未断');
assert.equal(get(10971,'明干','月壬','克','时丙'),'未断');
assert.equal(verdict('D',10971,'明干','去庚援设式','月壬','克','时丙'),'否');
assert.equal(verdict('D',10971,'明干','去辰设式','年庚','生','月壬'),'否');
assert.equal(get(12667,'明干','月甲','生','时丁'),'能');
assert.equal(get(6907,'明干','月乙','生','时丁'),'行');
assert.equal(get(6907,'明干','年癸','克','时丁'),'行');
assert.equal(verdict('D',6907,'明干','论乙介入后的终态','年癸','克','时丁'),'未断');
assert.equal(get(8761,'明干','年壬','生','月甲'),'否');
assert.equal(verdict('D',8761,'明干','初看','年壬','生','月甲'),'表象');
assert.deepEqual(claims.filter(t=>t.本==='W'&&t.作用==='克').map(t=>t.判语),['不作克','仍作克','否']);
assert.deepEqual(claims.filter(t=>t.本==='S'&&t.作用==='合').map(t=>t.判语),['否','行']);

const sets = panels(), rows = sets.全部, result = scores(rows);
assert.equal(new Set(rows.map(t=>t.id+'/'+t.edge)).size,14);
assert.deepEqual(Object.values(result).map(t=>t.c),[6,8,9,10,9,5,8,11]);
assert.deepEqual(result.邻且有.buckets[1],['6907/月乙→时丁','12667/月甲→时丁']);
assert.deepEqual(result.邻且有.buckets[4],['8761/年壬→月甲']);
assert.deepEqual(compare(rows,'相邻','邻且有').bins[3],['9665/月辛→日癸','9685/时辛→日壬']);
assert.deepEqual(Object.values(sets).map(s=>{
    const {N,c,allRight,families} = scores(s).邻且有;
    return [N,c,allRight,families];
}),[[14,11,7,10],[13,11,8,10],[12,11,8,9],[4,4,2,2]]);
assert.ok(sets.仅直称.every(t=>t.verdict));
assert.ok(rows.filter(t=>t.binding==='唯一火').every(t=>!t.predictions.相邻 && !t.predictions.无隔克));
if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    for (const t of cases) {
        const r = blocks.find(b=>b.number===+t.行);
        assert.equal(r.chart,t.四柱);
        assert.equal(r.chapter.split('、').at(-1),t.篇);
        assert.ok(r.passage.includes(t.底稿锚点),t.行);
    }
}
const args = process.argv.slice(2);
if (args.length && ![1,4].includes(args.length)) throw Error('Expected transcript, optionally followed by D S W');
for (const [i,path] of args.entries()) {
    const key = ['R','D','S','W'][i];
    const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
    assert.equal(hash,witnesses.find(t=>t.本===key).摘要,key);
}
console.log('R69: 17 collations, 57 readings, 14 directed challenges, no new holdout.');
