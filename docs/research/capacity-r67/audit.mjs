import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { inventory } from '../food-control-r57/screen.mjs';
import { build } from '../receiving-support-r65/graph.mjs';
import { probes, trials } from '../theory-synthesis-r66/audit.mjs';
import { decisionCounts, ratio } from '../decision-metrics.mjs';

function table(file) {
    const [header,...rows] = readFileSync(new URL(file,import.meta.url),'utf8')
        .trimEnd().split(/\r?\n/).map(s => s.split('\t'));
    return rows.map(row => {
        if (header.length !== row.length || row.some(v => !v)) throw Error(file + ' ' + row[0]);
        return Object.fromEntries(header.map((k,i) => [k,i ? row[i] : Number(row[i])]));
    });
}

const cues = /制水|止水|蓄水|激水|砥|冲奔|汪洋|水之性|堤/;
const extra = [2088,2810,3482,6042,6556,6907,8761,10101,10357,12215,12461,12783];
export function water(chart) {
    if (!/[甲乙]/.test(chart[6])) return '';
    if (/[壬癸]/.test(chart)) return '透水';
    if (/[亥子]/.test(chart)) return '支见亥子';
    return Object.keys(inventory(chart)).some(k => k.length === 4 && /[壬癸]/.test(k[3])) ? '仅藏' : '';
}

export function screen(blocks) {
    return blocks.flatMap(({number:行,chart:四柱,chapter:篇,passage}) => {
        const 入口 = cues.test(passage) ? '词窗' : extra.includes(行) ? '补读' : '-';
        const 木日 = water(四柱) || '-';
        return 入口 === '-' && 木日 === '-' ? [] : [{行,篇,四柱,入口,木日}];
    });
}

// Visible presence, branch, month, and support from a generating element.
// The day stem does not count as its own peer in the reception experiment.
const form = {木:['甲乙','寅卯','水'],土:['戊己','辰戌丑未','火'],水:['壬癸','亥子','金'],
    火:['丙丁','巳午'],金:['庚辛','申酉']};
export function profile(chart,key) {
    const [s,b,parent] = form[key], [ps,pb] = form[parent];
    const p = chart.split('|');
    return [p.some(([v],i) => (key !== '木' || i !== 2) && s.includes(v)),
        p.some(v => b.includes(v[1])), b.includes(p[1][1]),
        p.some(v => ps.includes(v[0])),p.some(v => pb.includes(v[1]))].map(Number);
}

const covers = (a,b) => a.every((v,i) => v >= b[i]);
export function relative(a,b) {
    if (covers(a,b) === covers(b,a)) return null;
    return covers(a,b);
}

export function predict(chart,key) {
    const a = profile(chart,key), b = profile(chart,'水');
    const common = {相对:relative(a,b),去生源:relative(a.slice(0,3),b.slice(0,3))};
    if (key === '木') return {...probes(chart,2),见重根位:/[亥寅卯]/.test(chart),
        本柱重根位:/[亥寅卯]/.test(chart[7]),坐印:Object.keys(inventory(chart))
        .some(k => k.length === 4 && k[0] === '日' && /[壬癸]/.test(k[3])),
        透同类:!!a[0],月支木:!!a[2],时支木:/[寅卯]/.test(chart[10]),...common};
    return {一律能:true,一律否:false,透土:!!a[0],土月:!!a[2],
        有戌未:/[戌未]/.test(chart),有戌:chart.includes('戌'),无显金:!b[3] && !b[4],...common};
}

function row(r,key,verdict) {
    const own = profile(r.四柱,key), opposing = profile(r.四柱,'水');
    const reason = n => relative(own.slice(0,n),opposing.slice(0,n)) !== null ? null :
        own.slice(0,n).every((v,i) => v === opposing[i]) ? '相同' : '互有长短';
    return {...r,verdict,own,opposing,待定:{相对:reason(5),去生源:reason(3)},
        predictions:predict(r.四柱,key)};
}

export function panels(graph = build(),frame = table('frame.tsv'),claims = table('claims.tsv')) {
    const all = trials(graph).rows;
    const strict = all.filter(r => r.group === '木日');
    const migration = all.filter(t => t.group !== '木日').map(t => {
        const seat = t.chart.split('|')['年月日时'.indexOf(t.from[0])][1];
        return {id:t.id,四柱:t.chart,主体:t.from,入口:t.group,依据:t.quote,verdict:t.observed,
            predictions:{本柱:t.predictions.本柱,本柱重根位:t.group === '跨元素' ? null : /[亥寅卯]/.test(seat)}};
    });
    const wood = new Map();
    for (const r of frame.filter(r => r.木日 !== '-')) {
        const old = wood.get(r.四柱);
        if (old) { old.lines.push(r.行); continue; }
        const hit = strict.find(t => t.chart === r.四柱);
        wood.set(r.四柱,row({四柱:r.四柱,lines:[r.行],入口:r.木日,id:hit?.id,
            依据:hit?.quote ?? '未入R66严格集'},'木',hit?.observed ?? null));
    }
    const earth = frame.filter(r => r.入口 !== '-').map(r => {
        const lines = claims.filter(t => t.行 === r.行);
        const hit = lines.filter(t => t.阶段 === '原局' && t.作用 === '制' &&
            t.对象 === '水' && ['能','不能'].includes(t.判语) && t.主体 !== '火土');
        if (hit.length > 1) throw Error('Revisit multiple control subjects at ' + r.行);
        return row({...r,id:r.行,依据:hit[0]?.主体 ?? lines.map(t=>t.范围或限制).join('/')},
            '土',hit.length ? hit[0].判语 === '能' : null);
    });
    const main = earth.filter(r => r.入口 === '词窗');
    const revise = labels => main.map(r => Object.hasOwn(labels,r.id) ? {...r,verdict:labels[r.id]} : r);
    return {frame,claims,passages:table('passages.tsv'),木日:[...wood.values()],制水:main,
        ...Object.fromEntries(['他位木','跨元素','宽读'].map(k => [k,migration.filter(r => r.入口 === k)])),
        去组合:revise({1890:null,9905:null}),含火土:revise({11221:false}),
        含培木:revise({3134:true}),补两断:earth.filter(r => r.入口 === '词窗' || [8761,10357].includes(r.id))};
}

// A monotone classifier on just these coordinates cannot fit such a pair.
// Compare all opposite labels. Avoid inferring an effect from an incomparable pair.
export function conflicts(rows) {
    const out = [];
    for (const n of rows.filter(r => r.verdict === false))
        for (const y of rows.filter(r => r.verdict === true))
            if (covers(n.own,y.own) && covers(y.opposing,n.opposing)) out.push([n.id,y.id]);
    return out;
}

export function scores(rows) {
    return Object.fromEntries(Object.keys(rows[0].predictions).map(k => {
        const counts = decisionCounts(rows.map(r => ({prediction:r.predictions[k],verdict:r.verdict})));
        const buckets = [[],[],[],[],[],[]];
        for (const r of rows) if (r.verdict !== null) {
            const p = r.predictions[k];
            buckets[(r.verdict ? 0 : 3) + (p === null ? 2 : p === r.verdict ? 0 : 1)].push(r.id);
        }
        return [k,{...counts,buckets}];
    }));
}

export function paired(rows,base,alt) {
    for (const k of [base,alt]) if (!Object.hasOwn(rows[0].predictions,k)) throw Error('Unknown model: '+k);
    const cells = Array.from({length:9},()=>[]);
    for (const r of rows) if (r.verdict !== null) {
        const grade = k => r.predictions[k] === null ? 2 : +(r.predictions[k] !== r.verdict);
        cells[3*grade(base)+grade(alt)].push(r.id);
    }
    return cells;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const {frame,claims,passages,...sets} = panels();
    if (process.argv[2] && !Object.hasOwn(sets,process.argv[2])) throw Error('Unknown panel');
    for (const [name,rows] of Object.entries(sets)) {
        if (process.argv[2] && process.argv[2] !== name) continue;
        console.log(name,'逆序对',rows[0].own ? JSON.stringify(conflicts(rows)) : '不适用');
        if (process.argv[3] === 'rows') {
            for (const r of rows) console.log(JSON.stringify(r));
            continue;
        }
        if (process.argv[3]) {
            console.log('对错待 × 对错待',paired(rows,process.argv[3],process.argv[4]));
            continue;
        }
        console.log('原文可核 出判 可核出判 明确正确 全可核正确 正例与反例各对/错/待');
        for (const [k,{N,D,L,d,c,buckets}] of Object.entries(scores(rows)))
            console.log(k,ratio(L,N),ratio(D,N),ratio(d,L),ratio(c,d),ratio(c,L),JSON.stringify(buckets));
    }
}
