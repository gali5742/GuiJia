import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signature,read,sample } from './frame.mjs';
import { entries,ledger,grade,report,totals } from './score.mjs';
import { columns } from '../evidence-graph-r80/project.mjs';
import { witnesses,collect } from '../evidence-graph-r80/records.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';

assert.equal(signature(['protocol.md','frame.mjs','panel.tsv','run.mjs']),
    'f223d47c412eade3701530f72fd3e363fc1220d01d0bebb3f6ae376a8e7de68c');
assert.equal(signature(['reference.tsv']),'dbad6814da762990473e298d048898ef9d0d9f05b539d2138952f785f9f788c4');
assert.equal(signature(['first.tsv']),'34a10028f1fdf89f501635f36b0f3b89cb1b80ef1366324be537289807a69f78');
for (const f of ['frame','run']) {
    const code=readFileSync(new URL(f+'.mjs',import.meta.url),'utf8');
    assert.doesNotMatch(code,/reference\.tsv|first\.tsv|annotations|semantics-r79|score\.mjs/);
}
const rows=entries(),r=report(),s=r.主结果,a=r.探索性复核;
assert.deepEqual(ledger(),read('ledger'));
const {exclusions}=sample();
assert.deepEqual(Object.values(exclusions).reduce((sum,group)=>{
    for (const [k,n] of Object.entries(group)) sum[k]=(sum[k]??0)+n;
    return sum;
},{}),{总行:2230,候选:1703,案或四柱重复:457,无完整四柱:32,已知异盘:2,引句重复:36,入选:88});
assert.equal(Object.keys(r.逐组).length,22);
assert.ok(Object.values(r.逐组).every(t=>t.N===4));
const charts=new Set(witnesses.map(w=>w.四柱)),ids=new Set(witnesses.map(w=>w.案));
const quotes=new Set(collect().flatMap(t=>t.refs.flatMap(e=>{
    const x=e.row??e.node;
    return [x.短引,x.锚点,x.锚,x.核对词,x.证据一,x.证据二,x.录文,x.quote,e.evidence?.quote].filter(Boolean)
        .map(q=>q.replace(/[\s\p{P}\p{S}]/gu,'')).filter(q=>q.length>=4);
})));
for (const t of rows) {
    assert.ok(!charts.has(t.chart)&&!ids.has(t.origin),t.id);
    charts.add(t.chart);ids.add(t.origin);
    for (const q of new Set(t.quotes)) {
        assert.ok(!quotes.has(q),t.id);
        quotes.add(q);
    }
    assert.ok(columns.every(k=>t.actual[k]&&t.target[k]&&t.target[k]!=='-'));
    assert.ok(t.target.核读);
}
const key=t=>[t.N,t.定位,t.D,t.L,t.正确,t.错误,t.可核缺项,t.不可核];
assert.deepEqual(key(s),[88,86,15,76,13,2,61,12]);
assert.deepEqual(key(r.固定背景),[88,86,17,76,12,5,59,12]);
assert.deepEqual(key(r.旧图),[32,32,2,29,1,1,27,3]);
assert.deepEqual(key(r.专题表),[56,54,13,47,12,1,34,9]);
assert.deepEqual(key(r.剔除已知重出),[78,76,14,68,12,2,54,10]);
assert.deepEqual(a.同段,['P17','P79']);
assert.deepEqual(key(a.再剔同段),[76,74,14,66,12,2,52,10]);
assert.deepEqual([a.旧维度判词.N,a.未见组合.N,a.未见组合.D],[59,17,0]);
assert.deepEqual([a.本案原局.N,a.本案原局.正确,a.其他语境.N,a.其他语境.正确],[48,12,28,1]);
assert.deepEqual([a.缺且有错.length,a.仅缺一项.length,s.未齐且有错],[25,9,33]);
assert.equal(a.忽略语境,14);
assert.deepEqual(a.背景变化,['P80','P81','P83']);
assert.deepEqual(rows.filter(t=>t.status==='错').map(t=>[t.id,t.errors]),[['P07',['维度','判词']],['P48',['语境']]]);
assert.deepEqual(rows.filter(t=>t.actual.进度!=='已读').map(t=>t.id),['P53','P57']);
assert.deepEqual(['对','异','缺','不可核'].map(k=>r.字段.reduce((n,t)=>n+t[k],0)),[374,55,165,22]);
const target=rows.find(t=>t.id==='P47').target;
assert.equal(target.判词,'未断');
assert.equal(grade({...target,判词:'未行'},target).status,'错');
assert.equal(grade({...target,判词:'-'},target).status,'缺项');
assert.equal(grade(target,{...target,主体:'?'}).status,'不可核');
assert.deepEqual(grade({...target,对象:'年甲',动作:'-'},target).errors,['对象']);
assert.equal(totals([]).明确正确,'不适用');
if (process.argv[2]) {
    const blocks=scan(process.argv[2]);
    const d=rows.filter(t=>/^D\d+$/.test(t.origin));
    assert.equal(d.length,66);
    for(const t of d) assert.equal(blocks.find(b=>'D'+b.number===t.origin)?.chart,t.chart,t.id);
    assert.equal(blocks.find(b=>b.number===4782).chart,rows.find(t=>t.id==='P17').chart);
    assert.ok(blocks.find(b=>b.number===4802).passage.includes('日主坚固'));
}
console.log('R81: frozen R80 reader, 22 strata / 88 charts. 13 exact, 2 mismatches, 61 incomplete, 12 not fully scorable. Historical data only.');
