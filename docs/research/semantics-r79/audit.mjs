// Documentary synthesis only. No chart evaluator, timing engine or rule promotion.
import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { table,links } from '../relation-evidence-r47/graph.mjs';
import { build } from '../receiving-support-r65/graph.mjs';
import { paired,matrix } from '../theory-synthesis-r66/audit.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { ratio } from '../decision-metrics.mjs';
import { exposed as r78 } from '../role-transitions-r78/audit.mjs';
import { exposed as r77 } from '../reinforcement-r77/audit.mjs';
import { exposed as r76 } from '../partial-protection-r76/audit.mjs';
import { known,exposed as r75 } from '../continuity-r75/audit.mjs';

const folders=new Map(readdirSync(new URL('../',import.meta.url)).filter(f=>/-r\d+$/.test(f))
    .map(f=>[f.split('-r').at(-1),f]));
const read=name=>table('../semantics-r79/'+name+'.tsv');
const graph=build(), prefix=matrix(graph);
const cache=new Map();
export const sources=read('sources'), assertions=read('assertions'), differences=read('differences');
export const contrasts=read('contrasts');
export const exposed=new Set(sources.map(r=>r.四柱).filter(c=>c!=='-'));
const prior=new Set([...known,...r75,...r76,...r77,...r78]);
const unique=(rows,key)=>{
    const map=new Map(rows.map(t=>[t[key],t]));
    if (map.size!==rows.length) throw Error('Duplicate '+key);
    return map;
};
const bySource=unique(sources,'见证'), byId=unique(assertions,'号');
const unit=t=>bySource.get(t.号.replace(/\d+$/,''));
const fieldKeys=['阶段','语境','维度','主体','动作','对象'];
const identity=t=>JSON.stringify([unit(t).见证,...fieldKeys.map(k=>t[k])]);

// A selector matches exact cells, including dotted observation IDs like F998.a.
export function locate(ref,source) {
    if (ref.startsWith('R')) {
        const nodes=source.四柱==='-'?graph.statements[source.案]:graph.charts[source.四柱];
        const node=nodes?.[ref];
        const evidence=node?.kind==='evidence'?node:nodes?.[node?.refs.evidence];
        if (!evidence?.quote) throw Error('Missing graph evidence '+ref);
        return {ref,node,evidence};
    }
    const [,round,name,selector]=ref.match(/^(\d+)\.(\w+)\.(.+)$/)??[];
    if (!folders.has(round)||+round<66||+round>78) throw Error('Unknown study '+ref);
    const file=folders.get(round)+'/'+name+'.tsv';
    if (!cache.has(file)) cache.set(file,table('../'+file));
    const keys=selector.split('~'), rows=cache.get(file).filter(r=>{
        const values=Object.values(r);
        return values[0]===keys[0]&&keys.every(k=>values.includes(k));
    });
    if (rows.length!==1) throw Error('Missing or ambiguous '+ref);
    const row=rows[0], chart=row.四柱??row.原造??row.四柱或设式;
    if (source&&chart&&chart!==source.四柱) throw Error('Wrong chart '+ref);
    if (source&&!chart) {
        const [first,second]=Object.values(row);
        const id={'67.claims':'D'+first,'69.evidence':'D'+second,'71.pairs':'D'+second,
            '78.timeline':first,'78.readings':second}[round+'.'+name];
        if (id!==source.案) throw Error('Wrong case '+ref);
    }
    return {ref,file,row};
}

export const topics=read('topics').map(r=>{
    const number=+r.题;
    return {...r,目录:folders.get(r.题),record:locate(r.证据索引),
        original:number<=65?prefix.find(t=>t.专题==='R'+number)?.evidence:undefined};
});

const states={
    形式:'候选 成立 无对象',关系:'成立 复引 可解 未行 未断',合化:'成化 不化 未断',
    作用:'行 未行 受阻 免克 未断 表象 待校 让步 分工',能力:'能 不能',承接:'受 不受',根气:'有根 不载',
    干预:'明指 可解',损益:'受损 免伤',取用:'喜 忌 取 拟取 可用 不可用',承载:'两停 弱',时序:'受扶 共攻',
    通路:'不通',程度:'太过'
};
export function validate(rows=assertions) {
    const ids=unique(rows,'号');
    const products=new Map();
    for (const t of rows) {
        const s=unit(t);
        if (!s||!states[t.维度]?.split(' ').includes(t.判词)||Object.values(t).includes(''))
            throw Error('Invalid claim '+t.号);
        for (const ref of t.来源.split(',')) locate(ref,s);
        for (const v of [t.主体,t.对象]) {
            if (v.startsWith('@')) {
                const edge=ids.get(v.slice(1));
                if (!edge||unit(edge)!==s||edge.阶段!==t.阶段||edge.语境!==t.语境||
                    !['作用','关系'].includes(edge.维度)||!['合化','干预'].includes(t.维度))
                    throw Error('Wrong edge '+t.号);
            } else if (/^[年月日时].$/.test(v)) {
                const p=s.四柱.split('|')['年月日时'.indexOf(v[0])];
                if (!p?.includes(v[1])) throw Error('Wrong position '+t.号);
            } else if (!/^(职|组|类|藏|运|岁|产|缺):.+$/.test(v)) throw Error('Untyped endpoint '+t.号);
        }
        if (t.维度==='干预'&&(!t.主体.startsWith('@')||!t.对象.startsWith('@')||t.主体===t.对象))
            throw Error('Expected two edges '+t.号);
        if ((t.判词==='无对象')!==t.对象.startsWith('缺:')) throw Error('Absent endpoint '+t.号);
        if (t.维度==='合化') {
            const pair=ids.get(t.主体.slice(1));
            if (!t.主体.startsWith('@')||pair?.维度!=='关系'||pair.动作!=='合'||pair.判词!=='成立'||
                (t.判词==='成化')!==t.对象.startsWith('产:'))
                throw Error('Invalid product '+t.号);
            if (t.判词==='成化') {
                const key=[s.见证,t.阶段,t.语境,t.对象].join('/');
                if (products.has(key)) throw Error('Ambiguous product '+t.号);
                products.set(key,t.号);
            }
        }
    }
    for (const t of rows) if (t.主体.startsWith('产:')&&!products.has([unit(t).见证,t.阶段,t.语境,t.主体].join('/')))
        throw Error('Unbound product '+t.号);
    return products;
}
const products=validate();

// Retrieve the original claim and each linked argument. No last-write-wins on competing readings.
export function trace(id) {
    const t=byId.get(id);
    if (!t) return null;
    const refs=[t.主体,t.对象].filter(s=>s.startsWith('@')).map(s=>s.slice(1));
    if (t.主体.startsWith('产:')) refs.push(products.get([unit(t).见证,t.阶段,t.语境,t.主体].join('/')));
    return {source:unit(t),claim:t,authority:'既见研究对读',independentEligible:false,
        evidence:t.来源.split(',').map(ref=>locate(ref,unit(t))),links:refs.map(trace)};
}
export function lookup(witness,...fields) {
    if (fields.length!==fieldKeys.length) throw Error('Full identity required');
    const matches=assertions.filter(t=>identity(t)===JSON.stringify([witness,...fields]));
    if (!matches.length) return null;
    return {状态:new Set(matches.map(t=>t.判词)).size>1?'并存异读':matches[0].判词,记录:matches.map(t=>t.号)};
}
export function dossier(caseId) {
    return assertions.filter(t=>unit(t).案===caseId).map(t=>({见证:unit(t).见证,...t}));
}
export function contrast(id) {
    const c=contrasts.find(t=>t.号===id);
    return c?{...c,entries:c.判读.split(',').map(trace)}:null;
}

// Remove one distinction at a time inside a case. Count merged questions, not errors.
export function collisions() {
    const keys=['见证',...fieldKeys];
    const rows=sources.flatMap(s=>assertions.filter(t=>unit(t)===s).map(t=>({...t,案:s.案,见证:s.见证})));
    return Object.fromEntries(keys.map(k=>{
        const kept=['案',...keys.filter(f=>f!==k)];
        const groups=Object.values(Object.groupBy(rows,t=>JSON.stringify(kept.map(f=>t[f]))));
        return [k,groups.filter(g=>new Set(g.map(t=>t[k])).size>1).map(g=>g.map(t=>t.号))];
    }));
}

// Only R58–65 share this claim shape. Preserve exact witness, typed endpoints,
// quotation and reading. A bucket is a review queue, not a reliability vote.
export function compare() {
    const rows=[];
    let nodes=0,edges=0;
    for (const domain of ['charts','statements']) for (const [key,d] of Object.entries(graph[domain])) {
        nodes+=Object.keys(d).length;
        for (const edge of links(d)) {
            if (!Object.hasOwn(d,edge.to)) throw Error('Broken graph link '+edge.to);
            edges++;
        }
        const actor=id=>{
            const t=d[id];
            if(t.kind==='participant') return [t.kind,t.scope,t.index,t.symbol];
            if(t.kind==='source-target') return [t.kind,t.scope,t.wording];
            throw Error('Unknown binding '+id);
        };
        for (const t of Object.values(d)) {
            if (!/^R(5[89]|6[0-5])-/.test(t.id)||!t.kind.endsWith('-claim')) continue;
            const e=d[t.refs.evidence];
            const signature=[domain,key,e.work,e.voice,e.edition,e.locator,t.stage,actor(t.refs.from),t.action,actor(t.refs.to)];
            rows.push({signature,id:t.id,state:t.state,layer:t.layer,quote:t.quote,evidence:e.id});
        }
    }
    const groups=Object.values(Object.groupBy(rows,t=>JSON.stringify(t.signature)));
    const repeats=groups.filter(g=>g.length>1);
    const changed=repeats.filter(g=>new Set(g.map(t=>t.state)).size>1);
    return {nodes,edges,claims:rows.length,groups:groups.length,repeats:repeats.length,changed};
}
export function reconcile() {
    const {changed}=compare();
    const result=differences.map(t=>{
        const group=changed.find(g=>g.some(c=>c.id===t.索引));
        if (!group||group.map(c=>c.state).sort().join('/')!==t.判词.split('/').sort().join('/'))
            throw Error('Check difference '+t.索引);
        return {...t,group};
    });
    if (new Set(result.map(r=>r.group)).size!==changed.length||result.length!==changed.length)
        throw Error('Incomplete difference review');
    return result;
}
export function scores() {
    return [45,46].flatMap(n=>{
        const p=paired(n);
        return ['baseline','hypothesis'].map(method=>{
            const {N,D,L,d,c}=p[method];
            return {题:n,method,正确:c,错误:d-c,待定:L-d,无原判:N-L,覆盖:ratio(D,N),
                可核覆盖:ratio(d,L),明确正确:ratio(c,d),有效命中:ratio(c,L)};
        });
    });
}
export function checkCharts(file) {
    const blocks=scan(file);
    for (const s of sources.filter(s=>/^D\d+$/.test(s.案))) {
        const block=blocks.find(t=>'D'+t.number===s.案);
        if (block?.chart!==(s.案==='D10507'?'丁亥|壬寅|甲戌|甲子':s.四柱)) throw Error('Check '+s.案);
    }
    return blocks.length;
}
export function summary() {
    const {changed,...counts}=compare();
    return {...counts,异词:changed.length,分类:Object.fromEntries(Object.entries(Object.groupBy(differences,r=>r.类别)).map(([k,g])=>[k,g.length])),
        专题:topics.length,见证:sources.length,案例含设式:new Set(sources.map(t=>t.案)).size,
        四柱:exposed.size,未见簿:[...exposed].filter(c=>!prior.has(c)),判读:assertions.length,
        问题:new Set(assertions.map(identity)).size,引用:assertions.flatMap(t=>t.来源.split(',')).length};
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const [mode='summary',arg]=process.argv.slice(2);
    const reports={summary,scores,reconcile,collisions,trace:()=>trace(arg),case:()=>dossier(arg),
        contrast:()=>contrast(arg),topics:()=>topics};
    if (!Object.hasOwn(reports,mode)) throw Error('Unknown report');
    validate();
    console.log(JSON.stringify(reports[mode](),null,2));
}
