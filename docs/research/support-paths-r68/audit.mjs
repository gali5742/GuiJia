import { pathToFileURL } from 'node:url';
import { decisionCounts, ratio } from '../decision-metrics.mjs';
import { paths, table, predictBatch } from './design.mjs';
import { build } from '../receiving-support-r65/graph.mjs';
import { exposure } from '../theory-synthesis-r66/audit.mjs';

const kind = {金:'庚辛',水:'壬癸',木:'甲乙',火:'丙丁',土:'戊己'};
const at = (chart,k) => chart.split('|').flatMap(([s],i)=>kind[k].includes(s)?['年月日时'[i]+s]:[]);
export function windowOf(chart) {
    return ['金水木','火土水'].find(pattern=>[...pattern].every(k=>at(chart,k).length===1));
}

// Preserve unresolved rows even if the input model gives a definite answer.
export function external() {
    const frame = table('frame.tsv'), decisions = table('review.tsv');
    const batch = predictBatch(frame);
    const sets = {};
    for (const [name,items] of Object.entries(batch)) {
        const all = items.map(({id,edge,...predictions})=>{
            const review = decisions.find(t=>t.id===id);
            if (!review?.未断路径.split('/').includes(edge) || !review.未计入原因)
                throw Error('Unreviewed '+id+' '+edge);
            return {id,edge,predictions,verdict:null,reason:review.未计入原因,group:review.处理};
        });
        sets[name+'原表'] = all;
        sets[name+'前段'] = all.filter(r=>r.group==='保留');
        sets[name+'含尾段'] = all.filter(r=>r.group!=='隔离');
    }
    return sets;
}

// Development only. Soil controlling water is recorded separately from supply.
export function development(wide=false) {
    const edges = [], pairs = [];
    for (const t of table('development.tsv')) {
        const [a,b,c] = [...t.结构].map(k=>at(t.四柱,k)[0]);
        const row = (edge,label,action) => {
            const match = paths(t.四柱).find(r=>r.edge===edge);
            if (action==='生' && !match) throw Error(String(t.id));
            const {edge:_,...predictions} = match ?? {};
            const verdict = label==='+' || (wide && label==='宽能') ? true :
                label==='-' || (wide && label==='宽否') ? false : null;
            return {id:t.id,edge,action,label,verdict,predictions,reason:t.裁定依据};
        };
        const first = row(a+'→'+b,t.前段,'生');
        const second = row(b+'→'+c,t.后段,c[1].match(/[甲乙]/)?'生':'制伤');
        edges.push(first);
        if (second.action==='生') edges.push(second);
        pairs.push({first,second});
    }
    return {edges,pairs};
}

export function scores(rows) {
    return Object.fromEntries(Object.keys(rows[0].predictions).map(k=>{
        const buckets = [[],[],[],[],[],[]], families = new Map();
        for (const r of rows.filter(t=>t.verdict!==null)) {
            const p = r.predictions[k], good = p===r.verdict;
            buckets[(r.verdict?0:3)+(p===null?2:good?0:1)].push(r.id+'/'+r.edge);
            families.set(r.id,(families.get(r.id)??true) && good);
        }
        const counts = decisionCounts(rows.map(t=>({prediction:t.predictions[k],verdict:t.verdict})));
        return [k,{...counts,buckets,families:families.size,allRight:[...families.values()].filter(Boolean).length}];
    }));
}

export function compare(rows,base,alt) {
    const known = rows.filter(r=>r.verdict!==null);
    const bins = Array.from({length:9},()=>[]);
    const delta = new Map();
    for (const r of known) {
        const grade = k=>r.predictions[k]===null?2:r.predictions[k]===r.verdict?0:1;
        bins[3*grade(base)+grade(alt)].push(r.id+'/'+r.edge);
        delta.set(r.id,(delta.get(r.id)??0)+Number(!grade(alt))-Number(!grade(base)));
    }
    const net = [...delta.values()].reduce((a,b)=>a+b,0);
    return {bins,net:known.length?net:null,without:Object.fromEntries([...delta].map(([id,d])=>[id,net-d]))};
}

export function seen() {
    const idx = exposure(build()).index;
    for (const t of [...table('frame.tsv'),...table('additional.tsv')]) {
        const chart = t.chart ?? t.四柱;
        if (!idx.has(chart)) idx.set(chart,new Set());
        idx.get(chart).add('R68/'+t.id);
    }
    return idx;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    const sets = {...external(),开发:development().edges,开发宽读:development(true).edges};
    const [, ,name,first,second] = process.argv;
    if (name && !Object.hasOwn(sets,name)) throw Error('Unknown set');
    for (const [key,rows] of Object.entries(sets)) {
        if (name && key!==name) continue;
        console.log(key,'案例',new Set(rows.map(r=>r.id)).size);
        if (first==='rows') {
            for (const r of rows) console.log(JSON.stringify(r));
        } else if (first) {
            for (const k of [first,second]) if (!Object.hasOwn(rows[0].predictions,k)) throw Error('Unknown model');
            console.log(JSON.stringify(compare(rows,first,second)));
        } else {
            console.log('明断 出判 可核出判 明确正确 全可核正确 可核案例全对 正负各对错待');
            for (const [k,{N,D,L,d,c,buckets,families,allRight}] of Object.entries(scores(rows)))
                console.log(k,ratio(L,N),ratio(D,N),ratio(d,L),ratio(c,d),ratio(c,L),ratio(allRight,families),JSON.stringify(buckets));
        }
    }
}
