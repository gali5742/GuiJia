// R81 selection uses addresses, chart identity and citation equality, not output quality.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { build } from '../receiving-support-r65/graph.mjs';
import { collect,witnesses } from '../evidence-graph-r80/records.mjs';

export const hash=x=>createHash('sha256').update(x).digest('hex');
export const read=file=>table('../transfer-r81/'+file+'.tsv');
export function signature(files) {
    return hash(files.map(f=>readFileSync(new URL(f,import.meta.url),'utf8').replace(/\r\n/g,'\n')).join('\n---\n'));
}
const chartRE=/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥](?:\|[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]){3}$/;
const chartIndex=dir=>new Map(table('../'+dir+'.tsv').map(t=>[t.行,t.四柱]));
const indices={67:chartIndex('capacity-r67/frame'),69:chartIndex('source-collation-r69/collation'),
    71:chartIndex('dynamic-restraint-r71/screen')};
const tables=[
    ['capacity-r67/claims','本条'],['support-paths-r68/controls','本条'],
    ['source-collation-r69/evidence','本条'],['restraint-outcomes-r70/contrasts','本条'],
    ['dynamic-restraint-r71/pairs','前段','损益'],['injury-function-r72/routes','损益','能力'],
    ['protection-r73/routes','介入','下段'],['multi-source-r74/routes','介入','下段'],
    ['continuity-r75/paths','前段','后段'],['partial-protection-r76/routes','原路','损益'],
    ['reinforcement-r77/blocked','受阻'],['reinforcement-r77/routes','援助','下段'],
    ['role-transitions-r78/returning','同字','本条'],['role-transitions-r78/roles','旧路','新路']
];
function identity(n,r) {
    if (n===67) return 'D'+r.行;
    if (n===68) return 'D'+r.id;
    if (n===69) return r.本+r.定位;
    if (n===70) return r.编号;
    if (n===71) return /^\d+$/.test(r.案)?'D'+r.案:r.案;
    if (n===72) return /^\d+$/.test(r.定位)?'D'+r.定位:r.定位;
    if (n===73) return r.号[0]+r.定位;
    return r.号.split('.')[0];
}
function anchors(r) {
    return [r.短引,r.锚点,r.锚,r.核对词,r.证据一,r.证据二,r.录文,r.quote].filter(Boolean)
        .map(q=>q.replace(/[\s\p{P}\p{S}]/gu,'')).filter(q=>q.length>=4);
}
function candidates() {
    const all=[];
    for (const [chart,d] of Object.entries(build().charts)) {
        for (const t of Object.values(d)) {
            if (!/^R(5[89]|6[0-5])-/.test(t.id)||!t.kind.endsWith('-claim')) continue;
            const e=d[t.refs.evidence], number=t.id.match(/^R\d+-R(\d+)-/)?.[1];
            all.push({group:t.id.slice(0,3),chart,origin:number?'D'+number:'G'+chart,source:t.id,
                ref:t.id,slots:['本条'],quotes:[...anchors(t),...anchors(e)],raw:t,locator:e.locator});
        }
    }
    for (const [file,...slots] of tables) {
        const [dir,name]=file.split('/'),n=Number(dir.slice(-2)),list=table('../'+file+'.tsv');
        for (const [i,r] of list.entries()) {
            const origin=identity(n,r),chart=r.四柱??r.原造??r.四柱或设式??indices[n]?.get(origin.slice(1));
            const first=Object.values(r)[0];
            // Match R80's exact-cell selector. Only address fields are allowed as disambiguators.
            const keys=[first];
            const match=()=>list.filter(row=>Object.values(row)[0]===first&&keys.every(k=>Object.values(row).includes(k)));
            for (const cell of [r.定位,r.阶段,r.层次,r.主体,r.施者,r.作用,r.关系,r.对象,r.受者]) {
                if (match().length===1) break;
                if (cell&&!keys.includes(cell)) keys.push(cell);
            }
            all.push({group:'R'+n+'.'+name,chart,origin,source:file+':'+(i+2),
                ref:[n,name,keys.join('~')].join('.'),slots,quotes:anchors(r),raw:r,locator:first});
        }
    }
    return all;
}
export function sample() {
    const seen=collect();
    const charts=new Set(witnesses.map(w=>w.四柱)), cases=new Set(witnesses.map(w=>w.案));
    const quotes=new Set(seen.flatMap(t=>t.refs.flatMap(e=>e.node?[...anchors(e.node),...anchors(e.evidence)]:anchors(e.row))));
    const initial={charts:new Set(charts),cases:new Set(cases),quotes:new Set(quotes)};
    const pool=candidates(),selected=[],exclusions={};
    const reason=(x,s)=>!chartRE.test(x.chart)?'无完整四柱':
        x.origin==='D11723'?'已知异盘':s.cases.has(x.origin)||s.charts.has(x.chart)?'案或四柱重复':
        x.quotes.some(q=>s.quotes.has(q))?'引句重复':null;
    const groups=Object.groupBy(pool,x=>x.group);
    const order=Object.keys(groups).sort((a,b)=>groups[a].length-groups[b].length||(a<b?-1:1));
    for (const g of order) {
        exclusions[g]={总行:groups[g].length};
        for (const t of groups[g]) {
            const why=reason(t,initial)??'候选';
            exclusions[g][why]=(exclusions[g][why]??0)+1;
            t.rank=hash('R81-v1/'+g+'/'+t.source+'/'+t.chart);
        }
        groups[g].sort((a,b)=>a.rank<b.rank?-1:1);
    }
    for(let pass=0;pass<4;pass++) for(const g of order) {
        const eligible=groups[g].filter(t=>!reason(t,{charts,cases,quotes}));
        const t=(pass===0&&eligible.find(t=>!t.origin.startsWith('D')))||eligible[0];
        if (!t) continue;
        charts.add(t.chart);cases.add(t.origin);
        for(const q of t.quotes) quotes.add(q);
        const part=t.slots[pass%t.slots.length];
        selected.push({...t,part});
        exclusions[g].入选=(exclusions[g].入选??0)+1;
    }
    selected.sort((a,b)=>a.group===b.group?0:a.group<b.group?-1:1);
    const panel=selected.map((t,i)=>({...t,id:'P'+String(i+1).padStart(2,'0')}));
    return {panel,exclusions};
}
export function manifest(panel) {
    return panel.map(t=>({号:t.id,组:t.group,案:t.origin,四柱:t.chart,记录:t.source,取项:t.part,
        引用:t.ref,原行:hash(JSON.stringify(t.raw))}));
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
    const {panel,exclusions}=sample();
    if (process.argv[2]==='panel') {
        const rows=manifest(panel);
        console.log(Object.keys(rows[0]).join('\t'));
        for (const t of rows) console.log(Object.values(t).join('\t'));
    } else console.log(panel.length,exclusions);
}
