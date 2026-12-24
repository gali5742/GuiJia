import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { decisionCounts, ratio } from '../decision-metrics.mjs';
import { seen } from '../support-paths-r68/audit.mjs';
import { exposed as r72 } from '../injury-function-r72/audit.mjs';
import { exposed as r73 } from '../protection-r73/audit.mjs';
import { exposed as r74 } from '../multi-source-r74/audit.mjs';

const read=name=>table('../continuity-r75/'+name+'.tsv');
export const repeats=read('repeat'), guards=read('guard'), paths=read('paths'), groups=read('groups');
export const shenfeng=read('shenfeng'), wei=read('wei');
export const variant='庚子|己卯|癸卯|辛酉';
export const exposed=new Set([variant,...[...repeats,...guards,...paths,...shenfeng,...wei].map(t=>t.四柱)]);
export const known=new Set([...seen().keys(),...r72,...r73,...r74]);
export const lookup=(id,stage,source,target)=>paths.find(t=>t.号===id&&t.后段===stage&&
    t.后源===source&&t.后受===target)??null;

export function retrieve(file) {
    const blocks=scan(file);
    const id=t=>({号:'D'+t.number,四柱:t.chart});
    const guard=blocks.filter(t=>t.passage.includes('卫')&&t.passage.includes('运')).map(id);
    const repeat=blocks.flatMap(t=>{
        const branches=t.chart.split('|').map(p=>p[1]);
        const dates=[...t.passage.matchAll(/([子丑寅卯辰巳午未申酉戌亥])(?:运|岁|年)/g)].map(m=>m[1]);
        return ['子午','丑未','寅申','卯酉','辰戌','巳亥'].flatMap(pair=>{
            const again=[...pair].filter(b=>dates.includes(b)).join('');
            return again&&[...pair].every(b=>branches.includes(b))?[{...id(t),支对:pair,再见:again}]:[];
        });
    });
    return {blocks,guard,repeat};
}

// This target is explicit mention in the text. Absence never labels a dormant relation.
export function trials(scope='strict') {
    if (!['strict','wide'].includes(scope)) throw Error('Unknown scope');
    return repeats.flatMap(t=>{
        const b=t.四柱.split('|').map(p=>p[1]);
        const adjacent=b.some((x,i)=>i>0&&x!==b[i-1]&&t.支对.includes(x)&&t.支对.includes(b[i-1]));
        const unique=b.filter(x=>t.支对.includes(x)).length===2;
        const verdict=t.后冲==='指明'||(scope==='wide'&&t.后冲==='泛称');
        return Object.entries({全报:true,不报:false,相邻:adjacent,两端单见:unique,仅报相邻:adjacent||null})
            .map(([name,prediction])=>({...t,name,prediction,verdict,
                核对:prediction===null?'待定':prediction===verdict?'对':'错'}));
    });
}
export function scores(scope='strict') {
    const rows=trials(scope);
    return [...new Set(rows.map(t=>t.name))].map(name=>{
        const ts=rows.filter(t=>t.name===name);
        const {N,D,L,d,c}=decisionCounts(ts);
        const ids=(p,v)=>ts.filter(t=>t.prediction===p&&t.verdict===v).map(t=>t.号);
        return {name,覆盖:ratio(D,N),可核覆盖:ratio(d,L),明确正确:ratio(c,d),全体命中:ratio(c,L),
            对:c,错:d-c,待定:N-D,报中:ids(true,true),误报:ids(true,false),漏报:ids(false,true),
            弃正:ids(null,true),弃负:ids(null,false)};
    });
}

const subsets=items=>items.reduce((sets,x)=>sets.concat(sets.map(s=>[...s,x])),[[]]).slice(1);
// A result is a pair of participant sets, never their Cartesian product of causal edges.
export function bindings(t,mode='named') {
    if (!['named','count','ignore','new'].includes(mode)) throw Error('Unknown mode');
    const early=t.早源.split('+'), added=t.后增.split('+'), targets=t.受域.split('+');
    const all=[...early,...added];
    if (new Set(all).size!==all.length || !['名','施','两可','无'].includes(t.数在) ||
        (t.数在==='无')!==(t.数读==='—')) throw Error('Invalid group');
    // Counting named participants is stronger evidence than counting events.
    const useNumber=mode==='named'?t.数在==='名':mode!=='ignore'&&t.数在!=='无';
    const choices=[];
    for (const src of subsets(all)) for (const dst of subsets(targets)) {
        if (useNumber&&src.length!==Number(t.数读)&&
            !(t.数在==='两可'&&dst.length===Number(t.数读))) continue;
        const old=src.some(x=>early.includes(x)), fresh=src.some(x=>added.includes(x));
        if (mode==='new'&&!fresh) continue;
        choices.push({src,dst,来源:old?(fresh?'并见':'仅旧'):'仅新'});
    }
    if (!choices.length) throw Error('No binding for '+t.号);
    return {号:t.号,可容:[...new Set(choices.map(c=>c.来源))],choices};
}
const counts=(rows,k)=>rows.reduce((a,t)=>({...a,[t[k]]:(a[t[k]]??0)+1}),{});
export function summary() {
    return {后冲:counts(repeats,'后冲'),卫运:counts(guards,'后证'),时序:counts(paths,'叙法'),
        对象:counts(paths,'对象'),组数:groups.length,定向:paths.length,神峰连续:shenfeng.length,
        韦例:wei.length,既见:exposed.size,新增:[...exposed].filter(x=>!known.has(x)).length};
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
    const [, ,action='summary',scope]=process.argv;
    const report={summary,scores:()=>scores(scope),trials:()=>trials(scope),
        groups:()=>groups.map(t=>bindings(t,scope)),seen:()=>[...exposed].sort()};
    if (!Object.hasOwn(report,action)) throw Error('Unknown report');
    console.log(JSON.stringify(report[action](),null,2));
}
