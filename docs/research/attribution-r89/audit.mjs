import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { decisionCounts,ratio } from '../decision-metrics.mjs';
import { print } from '../transformation-r88/frame.mjs';

export const read=name=>table('../attribution-r89/'+name+'.tsv');
export const prior=(topic,name)=>table('../'+topic+'/'+name+'.tsv');
export const frame=read('frame');
const notes=new Map(read('readings').map(t=>[t.号,t]));
const flags=['+','-','?'];
function flag(v) {
    if (!flags.includes(v)) throw Error('Unknown verdict '+v);
    return v==='?'?null:v==='+';
}
export function paths(rows=frame,labels=notes) {
    return rows.flatMap(r=>[...'甲乙丙'].map(k=>{
        const note=labels.get(r.号);
        const other=k==='甲'?'乙':'甲';
        const near=k==='丙'||r.较近==='等'?'?':k===r.较近?'+':'-';
        const copy=k!=='丙' && note[other]==='+';
        return {号:r.号+k,施:r[k+'源'],动:k==='丙'?r.异路:r.同路,受:r.受者,判:note[k],
            只近:near==='+'?'+':'?',近肯远否:near,复制:copy?'+':'?',排他:copy?'-':'?'};
    }));
}
export function score(rows,范围) {
    return ['全肯','全否','只近','近肯远否','复制','排他'].map(法=>{
        const obs=rows.map(t=>({id:t.号,verdict:flag(t.判),
            prediction:法==='全肯'?true:法==='全否'?false:flag(t[法])}));
        const {N,D,L,d,c}=decisionCounts(obs);
        const ids=fn=>obs.filter(fn).map(t=>t.id).join('/')||'-';
        return {范围,法,N,出判:D,可核:L,对:c,错:d-c,核内待:L-d,出判无标:D-d,
            总覆盖:ratio(D,N),核内覆盖:ratio(d,L),明确正确:ratio(c,d),有效命中:ratio(c,L),
            错例:ids(t=>t.verdict!==null&&t.prediction!==null&&t.prediction!==t.verdict),
            待例:ids(t=>t.verdict!==null&&t.prediction===null)};
    });
}
export function classify(r) {
    for(const k of ['原先','另后','原后','另先']) flag(r[k]);
    if(r.时序!=='是') return '非时序';
    if(r.另后!=='+') return '后行未证';
    if(r.来源==='含旧') return '群含旧';
    if(r.动作==='异'||r.受者==='异') return '对象或动作不等';
    if(!['同','另'].includes(r.来源)) return '来源未分';
    if(r.受者!=='同'||r.动作!=='同') return '同路未证';
    if(r.来源==='同') return r.原后==='-'?'冲突':r.原先==='+'?'原源再行':'原源后行';
    if(r.原先!=='+') return '原先未证';
    if(r.原后==='+') return '兼行';
    if(r.原后!=='-') return '另行旧未断';
    if(r.另先==='+') return '原并行者留行';
    return r.另先==='-'?'接替':'另行旧停';
}
export function timeline() {
    const links=new Map(read('time').map(t=>[t.号,t]));
    return prior('recovery-r86','routes').map(r=>{
        const t=links.get(r.号);
        const facts={原先:r.前==='行'?'+':'?',时序:['同局','复评'].includes(r.层)?'否':'是',
            来源:t.来源,动作:t.后动,受者:t.后受,另后:r.后==='行'?'+':'?',
            原后:r.旧在后==='行'?'+':r.旧在后==='停'?'-':'?',另先:t.另先};
        return {号:r.号,问:r.问,...facts,两段均行:facts.原先==='+'&&facts.另后==='+'?'是':'否',
            判:classify(facts),限定:t.限定};
    });
}
// R85 repeats the middle edge. R88 O can share that edge, P has a distinct origin.
export function overlap() {
    const byPath=new Map();
    for(const r of prior('downstream-r85','ledger')) {
        for(const [a,b,v] of [[r.施,r.中,r.前],[r.中,r.受,r.后]]) {
            const id=parseInt(r.号,10)+a+b;
            if(byPath.has(id)&&byPath.get(id)!==v) throw Error(id);
            byPath.set(id,v);
        }
    }
    const q=prior('transformation-r88','frame'),labels=prior('transformation-r88','ledger');
    const rows=[];
    for(const r of q) {
        const label=labels.find(t=>t.号===r.号);
        const base={问:r.号,原干:r.原干,原动:r.原向,受者:r.受者,O:label.O,P:label.P};
        if(r.原向==='生'&&byPath.has(r.号))
            rows.push({表:'R85',...base,比较:byPath.get(r.号),关系:'原干同问'});
        for(const t of frame.filter(t=>t.四柱===r.四柱))
            rows.push({表:'R89',...base,比较:t.受者,关系:t.受者===r.受者?'同受待核':'同造异受'});
    }
    return rows;
}
// Conditional on counting distinct active sources in a closed candidate set.
// A count of actions or recipients does not fix source membership.
export function bound(t) {
    const old=t.原候选.split('/'),added=t.新候选.split('/'),all=[...old,...added];
    if(new Set(all).size!==all.length) throw Error('Duplicate source');
    const n=Number(t.数词);
    if(t.读法!=='无数'&&(!Number.isInteger(n)||n<1||n>all.length)) throw Error('Invalid count');
    const readings=t.读法==='源受两读'?['数源','数受']:[t.读法];
    return readings.map(读=>{
        if (读==='数受'&&n!==t.受侧.split('/').length) throw Error('Invalid recipient count');
        const minimum=读==='数源'?n:1;
        const lower=Math.max(0,minimum-added.length);
        return {号:t.号,读,原至少:lower,新至少:Math.max(0,minimum-old.length),
            仅新足数:lower?'否':'可能',受侧数:t.受侧.split('/').length};
    });
}
export function outputs() {
    const ledger=paths();
    const two=ledger.filter(t=>!t.号.endsWith('丙'));
    const select=k=>two.filter(t=>frame.find(r=>r.号===t.号.slice(0,-1)).重字===k);
    const explicit=new Map(notes);
    explicit.set('D5534',{...notes.get('D5534'),甲:'?'});
    const scopes={全窗:ledger,同向:two,重字:select('是'),异字:select('否'),
        同向去劫回指:paths(frame,explicit).filter(t=>!t.号.endsWith('丙')),
        去甲制初看:ledger.map(t=>t.号==='D4034丙'?{...t,判:'?'}:t),
        另纳劫与无势:ledger.map(t=>({...t,判:t.号==='D11999丙'?'+':t.号==='D8209丙'?'-':t.判}))};
    return {ledger,scores:Object.entries(scopes).flatMap(([k,v])=>score(v,k)),timeline:timeline(),
        overlap:overlap(),counts:read('bounds').flatMap(bound)};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) print(outputs()[process.argv[2]||'scores']);
