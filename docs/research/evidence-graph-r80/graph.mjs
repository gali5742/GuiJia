import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { collect, read } from './records.mjs';
import { columns, project } from './project.mjs';

const key=values=>JSON.stringify(values);
const unique=xs=>[...new Set(xs)];
const hash=x=>createHash('sha256').update(key(x)).digest('hex');
function freeze(x) {
    if (x&&typeof x==='object'&&!Object.isFrozen(x)) {
        Object.freeze(x);
        Object.values(x).forEach(freeze);
    }
    return x;
}
function index(rows) {
    const m=new Map(rows.map(t=>[t.号,t]));
    if (m.size!==rows.length) throw Error('Duplicate reading');
    return m;
}
function fields(t) {
    return Object.fromEntries(columns.map(k=>[k,t[k]??null]));
}
export const question=t=>key([t.见证,...columns.slice(0,-1).map(k=>t[k])]);
const context=t=>key([t.见证,t.阶段,t.语境]);
const productKey=(t,token)=>key([context(t),token]);
const endpoints=t=>[t.主体,t.对象];

// One source record can support several answers. Graph IDs are local to their chart.
export function assemble(input=collect(),annotations=read('annotations')) {
    const items=index(input), patches=index(annotations);
    for (const id of patches.keys()) if (!items.has(id)) throw Error('Orphan annotation '+id);
    return input.map(item=>{
        const {号,来源,s,refs,取项}=item;
        const raw=fields(project(item,input.filter(t=>t.s.见证===s.见证)));
        const claim={...raw}, patch=patches.get(号);
        const changes=[];
        if (patch) {
            const other=items.get(patch.旁证);
            if (!patch.校读依据||!patch.锚||!key(refs).includes(patch.锚)||
                (patch.旁证!=='-'&&(!other||other.s.见证!==s.见证||other===item)))
                throw Error('Unanchored annotation '+号);
            for (const k of columns) if (patch[k]!=='-') {
                if (claim[k]===patch[k]) throw Error('Redundant patch '+号+' '+k);
                changes.push({field:k,before:claim[k],after:patch[k]});
                claim[k]=patch[k];
            }
            if (!changes.length) throw Error('Empty patch '+号);
        }
        if (columns.some(k=>!claim[k])) throw Error('Incomplete reading '+号);
        return {号,见证:s.见证,案:s.案,...claim,来源,取项,source:s,refs,raw,changes,
            manual:patch?{锚:patch.锚,旁证:patch.旁证,依据:patch.校读依据}:null,
            authority:'既见研究对读',independentEligible:false};
    });
}

// Pin both the pre-R79 cells and the reviewed projection. A changed witness,
// selector, clause or annotation requires re-review, even with the same verdict.
export function signatures(rows) {
    return rows.map(t=>({号:t.号,原记录:hash([t.source,t.refs]),判读:hash([t.取项,fields(t),t.来源,t.manual,t.changes])}));
}
export function validate(rows) {
    const ids=index(rows), products=new Map();
    for (const t of rows) {
        if (t.维度==='合化'&&t.判词==='成化') {
            const k=productKey(t,t.对象);
            if (products.has(k)||!t.对象.startsWith('产:')) throw Error('Ambiguous product '+t.号);
            products.set(k,t.号);
        }
    }
    const edges=[];
    for (const t of rows) {
        const add=(kind,to)=>edges.push({from:t.号,kind,to});
        if (t.维度==='干预'&&(!endpoints(t).every(v=>v.startsWith('@'))||t.主体===t.对象))
            throw Error('Invalid intervention '+t.号);
        if (t.维度==='合化'&&!t.主体.startsWith('@')) throw Error('Missing pair '+t.号);
        for (const v of endpoints(t)) {
            if (v.startsWith('@')) {
                const e=ids.get(v.slice(1));
                if (!e||context(t)!==context(e)||!['作用','关系'].includes(e.维度)) throw Error('Invalid scope '+t.号);
                if (t.维度==='合化') {
                    if (v!==t.主体||e.维度!=='关系'||e.动作!=='合'||e.判词!=='成立') throw Error('Wrong pair '+t.号);
                    add('所合',e.号);
                } else if (t.维度==='干预') add(v===t.主体?'原因':'受干预',e.号);
                else throw Error('Unexpected path '+t.号);
            } else if (v.startsWith('产:')&&v===t.主体) {
                const id=products.get(productKey(t,v));
                if (!id) throw Error('Missing product '+t.号);
                add('源于',id);
            } else if (/^[年月日时].$/.test(v)) {
                if (!t.source.四柱.split('|')['年月日时'.indexOf(v[0])]?.includes(v[1])) throw Error('Wrong position '+t.号);
            } else if (!/^(职|岁|运|组|类|藏|缺|产):.+$/.test(v)) throw Error('Unknown endpoint '+v);
        }
        if ((t.判词==='无对象')!==t.对象.startsWith('缺:')) throw Error('Absent endpoint '+t.号);
        if (t.refs.map(e=>e.ref).join(',')!==t.来源) throw Error('Lost citation '+t.号);
    }
    const approved=index(read('review'));
    if (approved.size!==rows.length) throw Error('Incomplete panel');
    for (const r of signatures(rows)) {
        const check=approved.get(r.号);
        if (r.原记录!==check?.原记录) throw Error('Source changed '+r.号);
        if (r.判读!==check.判读) throw Error('Reading changed '+r.号);
    }
    return edges;
}

export function build() {
    const rows=assemble(), edges=validate(rows), ids=index(rows);
    const groups=Object.groupBy(rows,question);
    const citations=rows.flatMap(t=>t.refs.map(r=>({from:t.号,witness:t.见证,ref:r.ref})));
    const answer=group=>group?{状态:unique(group.map(r=>r.判词)).length>1?'并存异读':group[0].判词,
        记录:group.map(t=>t.号)}:null;
    function lookup(witness,...args) {
        if (args.length!==6||[witness,...args].some(v=>typeof v!=='string'||!v))
            throw Error('Full question required');
        return answer(groups[key([witness,...args])]);
    }
    function trace(id) {
        const t=ids.get(id);
        if (!t) return null;
        const extra=t.manual&&ids.get(t.manual.旁证);
        return {reading:t,also:extra?.refs??[],links:edges.filter(e=>e.from===id).map(e=>({kind:e.kind,trace:trace(e.to)}))};
    }
    function affected(id) {
        const t=ids.get(id);
        if (!t) return null;
        const interventions=edges.filter(e=>e.kind==='原因'&&e.to===id).map(e=>e.from);
        const targets=edges.filter(e=>e.kind==='受干预'&&interventions.includes(e.from)).map(e=>ids.get(e.to));
        const siblings=rows.filter(r=>context(t)===context(r)&&r.号!==id&&!targets.includes(r)&&
            r.维度==='作用'&&targets.some(v=>v.主体===r.主体));
        return {interventions,targets,未由本项指及:siblings};
    }
    function find(filters) {
        const pairs=Object.entries(filters);
        if (!pairs.length||pairs.some(([k])=>!['案','见证','号',...columns,'归因'].includes(k))) throw Error('Invalid filter');
        return rows.filter(t=>pairs.every(([k,v])=>k==='归因'?
            edges.some(e=>e.kind==='原因'&&e.to===v&&e.from===t.号):t[k]===v));
    }
    const citedBy=(witness,ref)=>citations.filter(e=>e.witness===witness&&e.ref===ref).map(e=>e.from);
    function reverse(id) {
        const t=ids.get(id);
        if (!t) return null;
        return {同问:answer(groups[question(t)]),同案出处:unique(rows.filter(r=>r.案===t.案).map(r=>r.见证)),
            各题引证:t.refs.map(r=>({来源:r.ref,引用:citedBy(t.见证,r.ref)})),
            被引用:edges.filter(e=>e.to===id),作为旁证:rows.filter(r=>r.manual?.旁证===id).map(r=>r.号)};
    }
    function summary() {
        const n=rows.filter(r=>r.manual).length;
        const changes=rows.flatMap(r=>r.changes);
        return {问题:Object.keys(groups).length,判读:rows.length,引证:citations.length,
            见证:unique(rows.map(t=>t.见证)).length,案:unique(rows.map(t=>t.案)).length,
            直接:rows.length-n,校读:n,填空:changes.filter(c=>c.before===null).length,
            改释:changes.filter(c=>c.before!==null).length,旁证:rows.filter(r=>r.manual&&r.manual.旁证!=='-').length,
            干预:rows.filter(t=>t.维度==='干预').length,成化:rows.filter(t=>t.判词==='成化').length,
            异读:Object.values(groups).filter(g=>answer(g).状态==='并存异读').map(g=>answer(g).记录)};
    }
    return freeze({rows,edges,citations,summary,find,lookup,trace,affected,citedBy,reverse});
}

if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
    const [mode='summary',...args]=process.argv.slice(2),g=build();
    const commands={summary:g.summary,trace:g.trace,lookup:g.lookup,affected:g.affected,citedBy:g.citedBy,reverse:g.reverse,
        case:id=>g.find({案:id}),find:str=>g.find(JSON.parse(str)),edges:()=>g.edges};
    if (!Object.hasOwn(commands,mode)) throw Error('Unknown query');
    console.log(JSON.stringify(commands[mode](...args),null,2));
}
