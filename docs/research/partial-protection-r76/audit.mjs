import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { decisionCounts, ratio } from '../decision-metrics.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { exposed as prior, known, wei } from '../continuity-r75/audit.mjs';

const read=name=>table('../partial-protection-r76/'+name+'.tsv');
export const cover=read('cover'), routes=read('routes'), periods=read('periods');
export const branches=read('branches'), readings=read('readings'), remote=read('remote');
export const exposed=new Set([...cover,...routes,...periods,...branches,...remote].map(t=>t.四柱)
    .concat(readings.map(t=>t.设式或四柱).filter(s=>s.includes('|'))));
const gan='甲乙丙丁戊己庚辛壬癸', zhi='子丑寅卯辰巳午未申酉戌亥';
const signs=chart=>chart.split('|').map(x=>x[1]);

// Reconstruct candidate pillar order only. No age, half-period boundary or effect.
export function sequence(chart,direction,n) {
    const month=chart.split('|')[1];
    const g=gan.indexOf(month?.[0]), b=zhi.indexOf(month?.[1]);
    if (g<0||b<0||g%2!==b%2||!['顺','逆'].includes(direction)||!Number.isInteger(n)||n<1||n>60)
        throw Error('Invalid sequence input');
    const step=direction==='顺'?1:-1;
    return Array.from({length:n},(_,i)=>{
        const d=60+step*(i+1);
        return gan[(g+d)%10]+zhi[(b+d)%12];
    });
}
export function frames(chart) {
    const b=signs(chart);
    return ['辰酉卯','亥寅申'].filter(s=>[...s].every(x=>b.includes(x)));
}
export function retrieve(file) {
    const blocks=scan(file);
    const screen=list=>list.flatMap(t=>frames(t.四柱).map(三支=>({号:t.号,四柱:t.四柱,三支})));
    const data=blocks.map(t=>({号:'D'+t.number,四柱:t.chart,段:t.passage}));
    const remote=data.flatMap(({号,四柱})=>{
        const b=signs(四柱);
        return ['卯酉','寅申'].flatMap(支对=>{
            const [i,j]=[...支对].map(x=>b.indexOf(x));
            if (i<0||j<0||Math.abs(i-j)<2||b.filter(x=>支对.includes(x)).length!==2||
                b.includes(支对==='卯酉'?'辰':'亥')) return [];
            return [{号,四柱,支对}];
        });
    });
    return {blocks,remote,cover:data.filter(t=>/盖头|盖天干|盖之/.test(t.段)).map(t=>t.号),
        branches:screen([...data,...wei])};
}

function adjacent(chart,pair) {
    const b=signs(chart);
    return Math.abs(b.indexOf(pair[0])-b.indexOf(pair[1]))===1;
}
export function trials(scope='strict') {
    if (scope==='remote') return remote.map(t=>{
        const prediction=adjacent(t.四柱,t.支对);
        const verdict=t.冲判==='行'?true:t.冲判==='解'?false:null;
        return {...t,name:'冲邻则行',prediction,verdict,
            核对:verdict===null?'来源不足':prediction===verdict?'对':'错'};
    });
    if (!['strict','initial','wei'].includes(scope)) throw Error('Unknown scope');
    return branches.filter(t=>t.号.startsWith(scope==='wei'?'W':'D')).flatMap(t=>{
        // Compare the two neighbours of the shared branch. Keep ties and repeated positions distinct.
        const b=signs(t.四柱);
        const [A,B,C]=[...t.三支].map(x=>b.flatMap((y,i)=>x===y?[i]:[]));
        const unique=[A,B,C].every(xs=>xs.length===1);
        const gap=xs=>Math.abs(xs[0]-B[0]);
        const delta=unique?gap(A)-gap(C):null;
        const verdict=t.冲判==='行'||(scope==='initial'&&t.冲判==='初评')?true:t.冲判==='解'?false:null;
        const predictions={全行:true,全解:false,近者:!delta?null:delta>0,合邻则解:unique?gap(A)!==1:null,
            冲邻则行:unique?adjacent(t.四柱,t.三支.slice(1)):null};
        const layout=[A,B,C].map(is=>is.join('+')).join('/');
        return Object.entries(predictions).map(([name,prediction])=>({...t,name,layout,delta,prediction,verdict,
            弃判原因:prediction!==null?'—':!unique?'重支':'等距',
            核对:verdict===null?'来源不足':prediction===null?'待定':prediction===verdict?'对':'错'}));
    });
}
export function scores(scope='strict') {
    const rows=trials(scope);
    return [...new Set(rows.map(t=>t.name))].map(name=>{
        const ts=rows.filter(t=>t.name===name);
        const {N,D,L,d,c}=decisionCounts(ts);
        const ids=state=>ts.filter(t=>t.核对===state).map(t=>t.号);
        return {name,覆盖:ratio(D,N),明确覆盖:ratio(d,L),明确正确:ratio(c,d),可核判对:ratio(c,L),
            对:c,错:d-c,待定:L-d,来源不足:N-L,错例:ids('错'),弃例:ids('待定'),
            行中:ts.filter(t=>t.verdict===true&&t.prediction===true).length,
            解中:ts.filter(t=>t.verdict===false&&t.prediction===false).length};
    });
}

// Preserve the voice and time of each claim. Do not merge two observations of the same chart.
export const lookup=(chart,stage,edge,target)=>routes.find(t=>t.四柱===chart&&t.时段===stage&&
    t.原作用===edge&&t.受者===target)??null;
export function review(t,scope='strict') {
    if (!['strict','broad'].includes(scope)) throw Error('Unknown scope');
    const broad=scope==='broad';
    const aid=['及受','减轻'].includes(t.护证)||(broad&&['制成','称幸','有化'].includes(t.护证));
    const action=t.原路==='明行'||(broad&&['并述','让步'].includes(t.原路));
    const harm=t.损益==='损'||(broad&&['拟损','泄','同类损','同职损','力弱'].includes(t.损益));
    const missing=[!aid&&'护效',!action&&'原路行',!harm&&'原受损'].filter(Boolean);
    return {号:t.号,护证:t.护证,原路:t.原路,损益:t.损益,增援:t.增援,另路:t.另路,缺:missing};
}
// Negative control: show what a chart-only join would falsely add.
export function falseJoins(scope='strict') {
    const extra=[];
    for (const chart of new Set(routes.map(t=>t.四柱))) {
        const rows=routes.filter(t=>t.四柱===chart).map(t=>review(t,scope));
        if (rows.some(r=>!r.缺.length)) continue;
        if (rows[0].缺.every(k=>rows.some(r=>!r.缺.includes(k)))) extra.push(rows.map(r=>r.号));
    }
    return extra;
}
const countBy=(rows,k)=>rows.reduce((a,t)=>({...a,[t[k]]:(a[t[k]]??0)+1}),{});
export function summary() {
    const candidates=s=>routes.filter(t=>review(t,s).缺.length===0).map(t=>t.号);
    return {盖头:countBy(cover.map(t=>({书:t.号[0]})),'书'),
        冲判:countBy(branches.filter(t=>t.号.startsWith('D')),'冲判'),
        框外:countBy(remote,'冲判'),运序:periods.length,对读:routes.length,参照:readings.length,
        严读:candidates('strict'),宽读:candidates('broad'),
        既见:exposed.size,另增:[...exposed].filter(x=>!known.has(x)&&!prior.has(x)).length};
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
    const [, ,cmd='summary',scope]=process.argv;
    const reports={summary,seen:()=>[...exposed].sort(),trials:()=>trials(scope),scores:()=>scores(scope),
        review:()=>routes.map(t=>review(t,scope)),falseJoins:()=>falseJoins(scope),
        periods:()=>periods.map(t=>({...t,
            顺:sequence(t.四柱,'顺',7),逆:sequence(t.四柱,'逆',7)}))};
    if (!Object.hasOwn(reports,cmd)) throw Error('Unknown report');
    console.log(JSON.stringify(reports[cmd](),null,2));
}
