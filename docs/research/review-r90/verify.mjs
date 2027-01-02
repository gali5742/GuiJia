import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { rows, reports, render } from './audit.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { distinctCharts } from '../contrasts-r87/frame.mjs';

const t=reports();
for (const f of ['matrix','exclusions','overlap','retention','pairs','scores']) {
    const text=readFileSync(new URL(f+'.tsv',import.meta.url),'utf8').replaceAll('\r\n','\n');
    assert.equal(render(t[f]),text,f);
}
assert.deepEqual(t.topics.map(r=>+r.题),Array.from({length:45},(_,i)=>45+i));
for (const r of t.topics)
    assert.ok(existsSync(new URL('../'+r.报告,import.meta.url)) && Object.values(r).every(Boolean));
const index=rows(90,'index');
assert.equal(new Set(index.map(r=>r.评语行)).size,511);
assert.deepEqual(index.filter(v=>v.原录!==v.校后).map(v=>v.评语行),['10487','10507','11723']);
assert.deepEqual(t.variants,[]);
assert.equal(t.membership.length,503);
assert.deepEqual([0,1,2,3,4,5].map(n=>t.membership.filter(r=>r.窗数===n).length),[89,149,130,85,40,10]);
assert.equal(t.matrix.reduce((n,r)=>n+r.四柱,0),874);
assert.deepEqual([1,2,3,4].map(n=>t.all.filter(r=>r.表数===n).length),[547,169,50,4]);
assert.equal(t.all.length,770);
assert.equal(t.all.reduce((n,r)=>n+r.表数,0),1051);
assert.deepEqual([46,68,70,85,88,89].map(i=>t.all.filter(r=>r['R'+i]!=='·').length),[32,160,156,315,97,291]);
assert.deepEqual([0,1,2,3,4].map(n=>t.overlap.filter(r=>r.有词===n).length),[175,12,30,5,1]);
assert.ok(t.exclusions.every(x=>x.判==='未断'));
assert.equal(t.overlap.filter(x=>x.R89!=='·').length,0);
assert.equal(t.overlap.filter(x=>x.R85!=='·' && x.R88!=='·').length,28);
assert.equal(t.pairs.filter(x=>x.合87==='+' && x.合88==='+').length,2);
assert.equal(t.pairs.filter(x=>x.化87==='+' && x.化88==='+').length,1);
const stack=rows(90,'stack');
assert.equal(stack.length,57);
let branch='main', commit='605103f3e5d081f4a125a13f26cfb0c5b0dde58d';
for (const [i,r] of stack.entries()) {
    assert.deepEqual([+r.PR,r.草稿,r.基线,r.基线提交],[132+i,'True',branch,commit]);
    assert.match(r.提交,/^[0-9a-f]{40}$/);
    branch=r.分支;
    commit=r.提交;
}
assert.equal(commit,'a655f1fda7fe96fc824d7994ffcdef721fa83d19');
if (process.argv[2]) {
    const source=process.argv[2];
    const corrected=new Map([...distinctCharts(source)].flatMap(([chart,ns])=>ns.map(n=>[n,chart])));
    assert.deepEqual(index,scan(source).map(t=>({评语行:String(t.number),原录:t.chart,校后:corrected.get(t.number)})));
    const lines=readFileSync(source,'utf8').split(/\r?\n/);
    for (const [n,phrase] of [[3828,'真火土伤官生财格'],[7693,'辛生癸，癸生甲'],[3982,'金临绝地，不能生水'],
        [11155,'不制其水'],[2790,'癸水官星被己土贴身一伤'],[11703,'己土乃庚金嫡母']])
        assert.ok(lines[n-1].includes(phrase),String(n));
}
console.log('R90 passed: 45 topics, 57 PR snapshots, 414 chart keys in 8 windows, 770 path keys.'+
    (process.argv[2]?' D verified.':''));
