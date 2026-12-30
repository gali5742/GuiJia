import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { competitionGraph,comparisons } from '../generation-restraint-r50/graph.mjs';
import { paths,known,exposed as r75 } from '../continuity-r75/audit.mjs';
import { sequence,exposed as r76 } from '../partial-protection-r76/audit.mjs';
import { exposed as r77 } from '../reinforcement-r77/audit.mjs';
import { decisionCounts,ratio } from '../decision-metrics.mjs';

const read=name=>table('../role-transitions-r78/'+name+'.tsv');
export const roles=read('roles'), returning=read('returning'), readings=read('readings');
export const timeline=read('timeline').map(t=>{
    const old=paths.find(p=>p.号===t.号);
    if (!old) throw Error('No earlier record '+t.号);
    return {...old,...t};
});
export const corrected='丁亥|辛亥|辛未|壬辰';
export const exposed=new Set([...roles,...returning,...timeline,...pairs()].map(t=>t.四柱)
    .concat(corrected,readings.map(t=>t.设式).filter(s=>s.includes('|'))));
const previous=new Set([...known,...r75,...r76,...r77]);
export const getRole=(id,stage,actor)=>roles.find(t=>t.号===id&&t.层次===stage&&t.起点===actor)??null;

const base=t=>t.号.split('.')[0];
export function repeat(number,chart,passage) {
    const stems=chart.split('|').map(p=>p[0]);
    return [...passage.matchAll(/([甲乙丙丁戊己庚辛壬癸])(?:运|岁|年)/g)].flatMap(m=>{
        const positions=stems.flatMap((s,i)=>s===m[1]?['年月日时'[i]]:[]).join('');
        return positions?[['D'+number,chart,m[1],positions]]:[];
    });
}
export function retrieve(file) {
    const blocks=scan(file);
    // Keep the raw screen. Change only the commentary with the malformed pillar at 11723.
    const screen=fix=>blocks.flatMap(t=>repeat(t.number,fix&&t.number===11723?corrected:t.chart,t.passage));
    return {blocks,raw:screen(false),repair:screen(true)};
}
export function periods() {
    return [['D6346','顺',5],['D11703','顺',6],['D11723.b','逆',4],
        ['D13075','顺',3],['D13095','逆',3]].map(([id,direction,n])=>{
        const t=returning.find(r=>r.号===id);
        const chart=id==='D11723.b'?corrected:t.四柱;
        const order=sequence(chart,direction,n);
        const next=order.at(-1);
        if (t.运字!==next[0]) throw Error('Check period '+id);
        return {号:id,四柱:chart,运序:order,再见:next,原局同柱:chart.split('|').includes(next)};
    });
}

// Check documentary support only. Silence does not mean that action stopped.
export function gaps({dated,prior,off,sameAction,sameTarget,actor,oldNow}) {
    const need=[];
    if (!dated) need.push('实叙时序');
    if (!prior) need.push('原路明行');
    if (!sameAction) need.push('同一动作');
    if (!sameTarget) need.push('同一受者');
    const restore=[...need], replace=[...need];
    if (!off) restore.push('中段原路明停');
    if (actor!=='原' || oldNow!=='行') restore.push('原施者复行');
    if (actor!=='新') replace.push('异施者明行');
    if (oldNow!=='否') replace.push('原施者此时未行');
    return {恢复缺:restore,独接缺:replace};
}
export function review(t) {
    const repeated=t.后动===t.早断 || (t.后动==='冲'&&['冲克','两冲拔根','紧冲','冲去','冲激','逢冲'].includes(t.早断));
    const result=gaps({dated:['迭运','嵌套','倒叙'].includes(t.叙法),prior:t.初路==='行',
        off:t.中段==='明停',sameAction:repeated,sameTarget:t.后受==='同',
        actor:t.后施,oldNow:t.旧今});
    return {号:t.号,前:t.早断,后:t.后断,去或制:t.中段,依据:t.依据,...result};
}

// Sensitivity analysis only. Broad readings count renewed damage to a role,
// even if the subject of the later clause cannot be identified.
export function levels() {
    const gone=timeline.filter(t=>t.叙法==='迭运'&&['去病','去源'].includes(t.中段));
    const role=gone.filter(t=>['同职','同'].includes(t.后受));
    const act=role.filter(t=>t.初路==='行'&&t.后动!=='复病');
    return {去后再论:gone.map(t=>t.号),同职或同端:role.map(t=>t.号),
        早晚有动作:act.map(t=>t.号),仍同端:act.filter(t=>t.后受==='同').map(t=>t.号)};
}

// Compare the same 17 R50 observations with R70's single-stem counterexample
// and F719. The two additional examples are selected evidence, never a holdout.
export function pairs() {
    const data=comparisons(competitionGraph()).map(t=>({
        号:'D'+t.id.slice(4),四柱:t.chart,范围:t.scope,施者:t.generation.from,
        生向:t.generation.to,生判:t.generation.state,另动:t.restraint.predicate,
        另向:t.restraint.to,另判:t.restraint.state,依据:t.restraint.quote
    }));
    for (const id of ['D12627','F719']) {
        const t=roles.find(r=>r.号===id);
        data.push({号:id,四柱:t.四柱,范围:id==='F719'?'原局集合':'原局单干',施者:t.起点,
            生向:t.新路.slice(1),生判:'已行',另动:'克',另向:t.旧路.slice(1),
            另判:t.旧判==='行'?'已行':'未行',依据:t.锚});
    }
    return data;
}
export function trials(scope='actor') {
    if (!['actor','steps','broad'].includes(scope)) throw Error('Unknown scope');
    return pairs().filter(t=>t.生判==='已行').flatMap(t=>{
        const single=['原局单支','原局单干','运干','运支','流年支'].includes(t.范围);
        const exact=t.另动==='克'&&['已行','未行'].includes(t.另判);
        const eligible=scope==='broad'?['已行','未行'].includes(t.另判):
            exact&&(scope==='steps'||single);
        const verdict=eligible?t.另判==='已行':null;
        const predictions={生即不克:false,一律兼行:true,只断单体兼行:single?true:null};
        return Object.entries(predictions).map(([name,prediction])=>({...t,name,prediction,verdict,
            限定:eligible?'可核':!['已行','未行'].includes(t.另判)?'能力或程度':!exact?'动作不同':'施者非单体'}));
    });
}
export function scores(scope='actor') {
    return Object.entries(Object.groupBy(trials(scope),t=>t.name)).map(([name,rows])=>{
        const {N,D,L,d,c}=decisionCounts(rows);
        const ids=fn=>rows.filter(t=>t.verdict!==null&&fn(t)).map(t=>t.号);
        return {name,对:c,错:d-c,待定:L-d,来源不足:N-L,覆盖:ratio(D,N),明断覆盖:ratio(d,L),
            正确率:ratio(c,d),有效命中:ratio(c,L),判对:ids(t=>t.prediction===t.verdict),
            错例:ids(t=>t.prediction!==null&&t.prediction!==t.verdict),弃例:ids(t=>t.prediction===null)};
    });
}
const count=(rows,key)=>Object.fromEntries(Object.entries(Object.groupBy(rows,t=>t[key])).map(([k,g])=>[k,g.length]));
export function summary() {
    const reviewed=timeline.map(review);
    return {双路:pairs().length,分职:roles.length,设式:readings.length,时序:timeline.length,
        叙法:count(timeline,'叙法'),去病或去源:timeline.filter(t=>['去病','去源'].includes(t.中段)).map(t=>t.号),
        恢复:reviewed.filter(t=>!t.恢复缺.length).length,独接:reviewed.filter(t=>!t.独接缺.length).length,
        重干:count(returning,'对读'),段数:new Set(returning.map(base)).size,既见:exposed.size,
        另增:[...exposed].filter(c=>!previous.has(c)).length};
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const [mode='summary',scope]=process.argv.slice(2);
    const methods={summary,periods,levels,review:()=>timeline.map(review),pairs,trials,scores,seen:()=>[...exposed].sort()};
    if (!Object.hasOwn(methods,mode)) throw Error('Unknown report');
    console.log(JSON.stringify(methods[mode](scope),null,2));
}
