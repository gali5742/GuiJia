import { pathToFileURL } from 'node:url';
import { decisionCounts, ratio } from '../decision-metrics.mjs';
import { table } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';

const read=name=>table('../injury-function-r72/'+name+'.tsv');
export const screen=read('screen'), pairs=read('zi-wei'), routes=read('routes');
const complete=c=>c.split('|').length===4 &&
    c.split('|').every(p=>/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/.test(p));
export const exposed=new Set([...screen.filter(r=>r.行!=='11723').map(r=>r.四柱),
    ...pairs.map(r=>r.四柱),...routes.map(r=>r.四柱或设式).filter(complete),
    '丁亥|辛亥|辛未|壬辰','己巳|甲戌|戊寅|丙辰']);

// Retain the original retrieval even when the scanned witness changes the alignment.
export function retrieve(file) {
    const blocks=scan(file);
    return {blocks,words:blocks.filter(t=>/受克|被克|受伤|被伤|有伤|未伤|无伤|不伤|不受其伤|伤尽|受创|受损/.test(t.passage)),
        branches:blocks.filter(t=>t.chart.includes('子')&&t.chart.includes('未'))};
}
export function lookup(id,source,recipient,task) {
    return routes.find(t=>t.号===id && t.施者===source && t.受者===recipient &&
        t.受者所涉功能===task) ?? null;
}

export function frame(wide=false,rows=pairs) {
    const groups=new Map();
    const codes=new Map([['未断',null],['不伤',false],['伤',true],['穿破',wide?true:null],['坏印',wide?true:null]]);
    for (const t of rows) {
        const c=t.四柱;
        if (!complete(c)||!c.includes('未')||!c.includes('子')||!codes.has(t.子受损))
            throw Error('Invalid 子未 observation at '+t.行);
        if (!groups.has(c)) groups.set(c,[]);
        groups.get(c).push(t);
    }
    return [...groups].map(([chart,items])=>{
        const labels=new Set(items.map(t=>codes.get(t.子受损)).filter(v=>v!==null));
        const verdict=labels.size===1 ? [...labels][0] : null;
        const pillars=chart.split('|'), branches=pillars.map(p=>p[1]).join('');
        const adjacent=/未子|子未/.test(branches);
        const maoNextToWei=/卯未|未卯/.test(branches);
        const stems=pillars.map(p=>p[0]).join('');
        const predictions={都伤:true,都不伤:false,贴则伤:adjacent?true:null,
            卯邻未免伤:!maoNextToWei,乙透免伤:!stems.includes('乙'),子月免伤:branches[1]!=='子'};
        return {chart,lines:items.map(t=>t.行),evidence:items.map(t=>t.子受损),verdict,predictions,
            reason:labels.size>1?'判语冲突':items.map(t=>t.判读).join(' / ')};
    });
}

export function trials(wide=false,rows=pairs) {
    return frame(wide,rows).flatMap(({predictions,...item})=>Object.entries(predictions).map(([model,prediction])=>({
        ...item,model,prediction,result:item.verdict===null?'原文不可核':prediction===null?'模型待定':
            item.verdict===prediction?'正确':'错误'
    })));
}
export function scores(wide=false,rows=pairs) {
    const all=trials(wide,rows);
    return [...new Set(all.map(t=>t.model))].map(model=>{
        const batch=all.filter(t=>t.model===model);
        const {N,D,L,d,c}=decisionCounts(batch);
        const split=v=>{const sub=decisionCounts(batch.filter(t=>t.verdict===v));return ratio(sub.c,sub.L);};
        return {model,全体覆盖:ratio(D,N),可核覆盖:ratio(d,L),明确正确:ratio(c,d),有效命中:ratio(c,L),
            对:c,错:d-c,待定:L-d,不可核:N-L,伤命中:split(true),不伤命中:split(false),
            反例:batch.filter(t=>t.result==='错误').map(t=>t.lines.join('/'))};
    });
}
export function summary() {
    const counts={};
    for (const row of screen) counts[row.损益]=(counts[row.损益]??0)+1;
    return {词检:screen.length,首项损益:counts,功能明断行:screen.filter(t=>t.本体功能!=='未断').map(t=>t.行),
        结构:pairs.length,重合:pairs.filter(t=>screen.some(a=>a.行===t.行)).length,
        结构去重:frame().length,对读:routes.length,既见四柱:exposed.size};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    const [, ,mode='summary',scope='strict']=process.argv;
    const wide=scope==='wide';
    if (!['strict','wide'].includes(scope)) throw Error('Use strict or wide');
    const data={summary,scores:()=>scores(wide),trials:()=>trials(wide),screen:()=>screen,
        frame:()=>frame(wide),routes:()=>routes,seen:()=>[...exposed]};
    if (!Object.hasOwn(data,mode)) throw Error('Unknown mode');
    console.log(JSON.stringify(data[mode](),null,2));
}
