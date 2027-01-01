import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { decisionCounts,ratio } from '../decision-metrics.mjs';
import { difference,top } from './frame.mjs';

export const read=name=>table('../contrasts-r87/'+name+'.tsv');
export const frame=read('frame'), readings=read('readings'), links=read('links'), extra=read('other');
export const families=frame.filter(r=>r.同干==='是');
export const questions=['合','化','宜'];
export function comparisons() {
    const charts=new Map(extra.filter(r=>r.四柱或设式.includes('|')).map(r=>[r.号,r.四柱或设式]));
    for (const t of frame) for (const [ids,chart] of [[t.左,t.甲造],[t.右,t.乙造]])
        for (const id of ids.split('/')) charts.set('D'+id,chart);
    for (const t of read('outside')) charts.set(t.号,t.四柱);
    const pairs=links.filter(t=>['一字','一时','二字','自比'].includes(t.类型));
    return [...pairs,{号:'F733',对读:'F730',类型:'时柱'},{号:'X06',对读:'X05',类型:'同字'}].map(r=>{
        const a=charts.get(r.对读), b=charts.get(r.号);
        return {左:r.对读,右:r.号,类型:r.类型,甲造:a,乙造:b,...difference(a,b)};
    });
}
const byId=new Map(readings.map(r=>[r.行,r]));
function resolve(ids,k,bindings) {
    const values=ids.split('/').map(id=>byId.get(id)[k]);
    if (new Set(values).size!==1) throw Error('Conflicting readings '+ids);
    if (bindings>1 && values[0]!=='?') throw Error('Specify the actual pair first');
    return values[0];
}
export function pairs() {
    return families.filter(t=>t.同干五合!=='无').flatMap(t=>{
        const candidates=t.同干五合.split('/');
        const group=top(t.甲造);
        return candidates.map(pair=>{
            const repeated=[pair[1],pair[3]].some(c=>group.split(c).length>2);
            const row={号:t.左+'~'+t.右+'·'+pair,干序:group,对象:pair,端点重见:repeated?'是':'否',异位:t.异位};
            for (const k of questions) {
                row['左'+k]=resolve(t.左,k,candidates.length);
                row['右'+k]=resolve(t.右,k,candidates.length);
            }
            return row;
        });
    });
}
export function verdict(v) {
    if (v==='?') return null;
    if (v!=='+' && v!=='-') throw Error(v);
    return v==='+';
}
export function evaluate(rows) {
    const tests={全肯:()=>true,全否:()=>false,照搬:x=>x,避重:(x,r)=>r.端点重见==='是'?null:x};
    return ['正','反'].flatMap(向=>questions.flatMap(层=>Object.entries(tests).map(([法,fn])=>{
        const obs=rows.map(r=>({id:r.号,verdict:verdict(r[(向==='正'?'右':'左')+层]),
            prediction:fn(verdict(r[(向==='正'?'左':'右')+层]),r)}));
        const {N,D,L,d,c}=decisionCounts(obs);
        return {向,层,法,N,D,L,对:c,错:d-c,核内待:L-d,出判无标:D-d,总覆盖:ratio(D,N),
            核内覆盖:ratio(d,L),明确正确:ratio(c,d),有效命中:ratio(c,L),
            错例:obs.filter(t=>t.verdict!==null && t.prediction!==null && t.prediction!==t.verdict)
                .map(t=>t.id).join('、')||'无'};
    })));
}
export function cross(rows) {
    return questions.map(层=>{
        const cells={'++':0,'+-':0,'+?':0,'-+':0,'--':0,'-?':0,'?+':0,'?-':0,'??':0};
        const known=[];
        for (const r of rows) {
            const key=r['左'+层]+r['右'+层];
            cells[key]++;
            if (!key.includes('?')) known.push(r);
        }
        return {层,...cells,双判:known.length,干序组:new Set(known.map(t=>t.干序)).size,
            同:known.filter(t=>t['左'+层]===t['右'+层]).length,双判问:known.map(t=>t.号).join('、')||'无'};
    });
}
// These are sensitivity checks, not additions to the fixed single-pair sample.
export function variants(rows) {
    const versions={
        原表:rows,
        仅异一位:rows.filter(t=>t.异位==='1'),
        不校错栏:rows.filter(t=>!t.号.startsWith('10467~10487·')),
        喜嫌含后果:rows.map(t=>t.号.startsWith('4968~4992·')?{...t,右宜:'-'}:t),
        回指从严:rows.map(t=>t.号.startsWith('5012~5032·')?{...t,左合:'?',左宜:'?'}:t),
        去除直接只换:rows.filter(t=>!links.some(r=>['一字','二字','一时'].includes(r.类型) &&
            t.号.startsWith(r.对读.slice(1)+'~'+r.号.slice(1)+'·')))
    };
    return Object.entries(versions).flatMap(([方案,data])=>cross(data).map(t=>({方案,N:data.length,...t})));
}
export function outputs() {
    const ledger=pairs();
    return {swaps:comparisons(),ledger,cross:cross(ledger),scores:evaluate(ledger),variants:variants(ledger)};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const rows=outputs()[process.argv[2]||'cross'];
    console.log(Object.keys(rows[0]).join('\t'));
    for (const row of rows) console.log(Object.values(row).join('\t'));
}
