import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { decisionCounts,ratio } from '../decision-metrics.mjs';
import { print } from './frame.mjs';

export const read=name=>table('../transformation-r88/'+name+'.tsv');
const flag=v=>{
    if (v==='?') return null;
    if (v==='+'||v==='-') return v==='+';
    throw Error('Invalid state '+v);
};
export function ledger(rows=read('frame'),readings=read('readings'),actions=read('actions')) {
    const sources=new Map(readings.map(t=>[t.行,t]));
    const acts=new Map(actions.map(t=>[t.号+t.层,t]));
    if (sources.size!==readings.length || acts.size!==actions.length) throw Error('Duplicate reading');
    const ids=new Set(rows.map(t=>t.号));
    for (const a of actions) {
        if (!ids.has(a.号)||!['O','P'].includes(a.层)||flag(a.判)===null) throw Error(a.号);
    }
    return rows.map(t=>{
        const parts=t.行.split('/').map(n=>sources.get(n));
        const combine=k=>{
            const s=new Set(parts.map(p=>p[k]));
            if(s.size!==1) throw Error('Conflicting readings '+t.行);
            const v=parts[0][k];
            flag(v);
            return v;
        };
        const 合=combine('合'),化=combine('化');
        if (化==='+' && 合!=='+') throw Error('Missing pair '+t.号);
        const o=acts.get(t.号+'O'),p=acts.get(t.号+'P');
        return {号:t.号,方向:t.方向,合,化,O:o?.判??'?',P:p?.判??'?',O据:o?.方式??'-',P据:p?.方式??'-'};
    });
}
// Inputs are author judgments. No prediction reads O or P from the target.
export function predict(row,k) {
    const swap=v=>v===null?null:k==='P'?v:!v;
    const h=flag(row.合),c=flag(row.化);
    return {全肯:true,全否:false,合即换:swap(h===true?true:null),按化换:swap(c),仅化换:swap(c===true?true:null)};
}
export function score(rows,scope='全窗') {
    return ['O','P'].flatMap(k=>Object.keys(predict({合:'?',化:'?'},k)).map(法=>{
        const obs=rows.map(r=>({id:r.号,verdict:flag(r[k]),prediction:predict(r,k)[法]}));
        const {N,D,L,d,c}=decisionCounts(obs);
        const cases=(fn)=>obs.filter(fn).map(t=>t.id).join('/')||'-';
        return {范围:scope,层:k,法,N,出判:D,可核:L,对:c,错:d-c,核内待:L-d,出判无标:D-d,
            总覆盖:ratio(D,N),核内覆盖:ratio(d,L),明确正确:ratio(c,d),有效命中:ratio(c,L),
            错例:cases(t=>t.verdict!==null&&t.prediction!==null&&t.verdict!==t.prediction),
            待例:cases(t=>t.verdict!==null&&t.prediction===null)};
    }));
}
export function outputs() {
    const rows=ledger();
    const scopes={全窗:rows,实合:rows.filter(t=>t.合==='+'),异向:rows.filter(t=>t.方向==='异'),
        双判:rows.filter(t=>t.O!=='?'&&t.P!=='?'),
        不含回指:rows.map(t=>({...t,O:t.O据==='指'?'?':t.O,P:t.P据==='指'?'?':t.P})),
        化木不宜按实化:rows.map(t=>t.号==='8611年丁时己'?{...t,化:'+'}:t)};
    return {ledger:rows,scores:Object.entries(scopes).flatMap(([name,data])=>score(data,name))};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    print(outputs()[process.argv[2]||'scores']);
}
