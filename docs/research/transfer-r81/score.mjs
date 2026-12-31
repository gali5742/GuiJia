// Score the sealed first pass. The reading side never imports this module.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { read } from './frame.mjs';
import { attempt,checked } from './run.mjs';
import { columns } from '../evidence-graph-r80/project.mjs';
import { reconcile,topics,assertions } from '../semantics-r79/audit.mjs';

const targets=read('reference'),first=read('first');
const panel=checked();
assert.deepEqual(panel.map(attempt),first);
assert.deepEqual(panel.map(t=>t.id),targets.map(t=>t.号));
const prior=new Set([...reconcile().map(t=>t.group[0].signature[1]),
    ...topics.flatMap(t=>t.original?.map(o=>o.key)??[t.record.row.四柱??t.record.row.原造??t.record.row.四柱或设式])]);

export function grade(actual,target) {
    const missing=columns.filter(k=>actual[k]==='-');
    const unknown=columns.filter(k=>target[k]==='?');
    const errors=columns.filter(k=>!missing.includes(k)&&!unknown.includes(k)&&actual[k]!==target[k]);
    const audit=unknown.length===0,complete=missing.length===0;
    return {missing,unknown,errors,audit,complete,
        status:!audit?'不可核':!complete?'缺项':errors.length?'错':'对'};
}

export function entries(baseline=false) {
    return panel.map((t,i)=>{
        const target=targets[i],raw=first[i];
        const actual=baseline&&raw.进度==='已读'?{...raw,阶段:'原局',语境:'本案'}:raw;
        return {...t,prior:prior.has(t.chart),actual,target,...grade(actual,target)};
    });
}
const fraction=(x,n)=>n?x+'/'+n+' ('+(100*x/n).toFixed(1)+'%)':'不适用';
const count=(rows,f)=>rows.filter(f).length;
export function totals(rows) {
    const N=rows.length,D=count(rows,r=>r.complete),L=count(rows,r=>r.audit),
        d=count(rows,r=>r.audit&&r.complete),c=count(rows,r=>r.status==='对');
    return {N,定位:count(rows,r=>r.actual.进度!=='定位'),D,L,d,正确:c,错误:d-c,可核缺项:L-d,不可核:N-L,
        未齐且有错:count(rows,r=>!r.complete&&r.errors.length),覆盖:fraction(D,N),
        可核覆盖:fraction(d,L),明确正确:fraction(c,d),有效命中:fraction(c,L),全组命中:fraction(c,N)};
}
export function cells(rows) {
    const fields=columns.map(k=>{
        const eligible=rows.filter(t=>t.target[k]!=='?');
        const filled=eligible.filter(t=>t.actual[k]!=='-');
        const correct=count(filled,t=>t.actual[k]===t.target[k]);
        return {字段:k,对:correct,异:filled.length-correct,缺:eligible.length-filled.length,不可核:rows.length-eligible.length};
    });
    return fields;
}
export function report() {
    const rows=entries(),base=entries(true);
    const sub=f=>totals(rows.filter(f));
    const groups=Object.groupBy(rows,t=>t.group);
    const oldPairs=new Set(assertions.map(t=>t.维度+'/'+t.判词));
    const known=t=>oldPairs.has(t.target.维度+'/'+t.target.判词);
    const context=t=>t.target.阶段==='原局'&&t.target.语境==='本案';
    const partial=rows.filter(t=>t.audit&&!t.complete);
    // Two different charts share the paragraph at 4802 via a backward reference.
    const shared=rows.filter(t=>t.locator.endsWith('@4802')||t.origin==='D4802');
    return {主结果:totals(rows),固定背景:totals(base),旧图:sub(t=>!t.group.includes('.')),
        专题表:sub(t=>t.group.includes('.')),剔除已知重出:sub(t=>!t.prior),
        重出:rows.filter(t=>t.prior).map(t=>t.id),字段:cells(rows),
        探索性复核:{同段:shared.map(t=>t.id),再剔同段:sub(t=>!t.prior&&!shared.includes(t)),
            旧维度判词:sub(t=>t.audit&&known(t)),未见组合:sub(t=>t.audit&&!known(t)),
            本案原局:sub(t=>t.audit&&context(t)),其他语境:sub(t=>t.audit&&!context(t)),
            缺且有错:partial.filter(t=>t.errors.length).map(t=>t.id),
            仅缺一项:partial.filter(t=>!t.errors.length&&t.missing.length===1).map(t=>[t.id,t.missing[0]]),
            忽略语境:count(rows,t=>t.audit&&t.complete&&t.errors.every(k=>k==='语境')),
            背景变化:rows.filter((t,i)=>t.status!==base[i].status).map(t=>t.id)},
        两种背景可核字段差异:cells(base).slice(0,2),
        完整:rows.filter(t=>t.complete).map(t=>[t.id,t.status]),
        不可核:rows.filter(t=>!t.audit).map(t=>t.id),
        逐组:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,totals(v)]))};
}
export function ledger() {
    return entries().map(t=>({号:t.id,判定:t.status,缺项:t.missing.join('/')||'-',不符:t.errors.join('/')||'-',
        不可核:t.unknown.join('/')||'-',首次:columns.map(k=>t.actual[k]).join('·'),核读:columns.map(k=>t.target[k]).join('·'),
        限定:t.target.核读,出处:t.source}));
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
    const mode=process.argv[2];
    if (mode==='ledger') {
        const rows=ledger();
        console.log(Object.keys(rows[0]).join('\t'));
        for (const t of rows) console.log(Object.values(t).join('\t'));
    } else if (mode) {
        const row=entries().find(t=>t.id===mode);
        if (!row) throw Error('Unknown reading');
        console.log(JSON.stringify(row,null,2));
    } else console.log(JSON.stringify(report(),null,2));
}
