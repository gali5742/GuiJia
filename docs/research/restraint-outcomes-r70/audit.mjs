import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { paths } from '../support-paths-r68/design.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';

function table(name) {
    const [header,...rows] = readFileSync(new URL(name+'.tsv',import.meta.url),'utf8')
        .trimEnd().split(/\r?\n/).map(s=>s.split('\t'));
    return rows.map((cells,i)=>{
        if (cells.length!==header.length || cells.includes('')) throw Error(name+' row '+(i+2));
        return Object.fromEntries(header.map((key,j)=>[key,cells[j]]));
    });
}
export const frame = table('frame'), contrasts = table('contrasts');
export const exposed = new Set([...frame.map(t=>t.四柱),...contrasts.map(t=>t.原造)].filter(c=>c!=='-'));

// Use only the structural endpoints from R68. No prediction about whether either leg operates.
export function triples(chart) {
    const edges = paths(chart).map(p=>p.edge.split('→'));
    return edges.filter(([a])=>a[0]==='年').flatMap(([A,B])=>
        edges.filter(([u])=>u===B).map(([,C])=>({A,B,C})));
}
export function select(file) {
    return scan(file).flatMap(t=>triples(t.chart).map(edge=>({行:String(t.number),四柱:t.chart,...edge})));
}
export const affirmative = state=>['直','位'].includes(state);
export const complete = row=>affirmative(row.入) && affirmative(row.出);

// Labels describe the assessed operation. An initial complaint before intervention is not a final label.
export function trials(wide=false) {
    return frame.map(t=>{
        const between='年月日时'.indexOf(t.B[0]) < '年月日时'.indexOf(t.C[0]);
        const y = t.原克==='行' || (wide && t.原克==='语行') ? '行' :
            wide && t.原克==='语止' ? '止' : null;
        return {...t, y, predictions:{恒行:'行',恒止:'止',居间即止:between?'止':'行',
            首段即止:affirmative(t.入)?'止':null,双生即止:complete(t)?'止':null}};
    });
}
export function scores(rows) {
    return Object.fromEntries(Object.keys(rows[0].predictions).map(k=>{
        const out = {总数:rows.length,出判:0,可核:0,正确:[],错误:[],待定:[],无标签:0};
        for (const t of rows) {
            const p=t.predictions[k];
            if (p!==null) out.出判++;
            if (t.y===null) {out.无标签++; continue;}
            out.可核++;
            out[p===null?'待定':p===t.y?'正确':'错误'].push(t.行);
        }
        return [k,out];
    }));
}

// Keys include the original reading, so a theory example, alternate voice or counterfactual
// cannot contribute a missing leg. A missing record and an unanswered question remain distinct.
export function relation(id,from,action,to) {
    const r=contrasts.find(t=>t.编号===id);
    if (!r) return '无记录';
    if (from===r.A && to===r.C && action==='克') return r.克辞;
    if (from===r.B && to===r.A && action==='泄' && r.入==='泄') return '泄';
    if (from===r.B && to===r.A && action==='克' && r.入.startsWith('反制')) return r.入;
    if (action==='生' && r.B!=='-' && !r.入.startsWith('反制')) {
        if (from===r.A && to===r.B) return r.入==='泄'?'未断':r.入;
        if (from===r.B && to===r.C) return r.出==='能生火'?'未断':r.出;
        if (from===r.B && to==='火' && r.出==='能生火') return r.出;
    }
    return '无记录';
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    const cmd=process.argv[2]??'summary';
    if (cmd==='summary') {
        console.log('四柱去重',exposed.size,'双生',frame.filter(complete).map(t=>t.行));
        for (const wide of [false,true]) console.log(wide?'宽':'严',JSON.stringify(scores(trials(wide))));
    } else if (cmd==='rows') {
        for (const row of trials(true)) console.log(JSON.stringify(row));
    } else if (cmd==='seen') console.log([...exposed].sort().join('\n'));
    else {
        const rows=[...frame.filter(t=>t.行===cmd),...contrasts.filter(t=>[cmd,'D'+cmd,'X'+cmd].includes(t.编号))];
        if (!rows.length) throw Error('Unknown reading '+cmd);
        for (const t of rows) console.log(t);
    }
}
