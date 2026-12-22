import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../wealth-intervention-r61/graph.mjs';
import { form } from './screen.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../official-bridge-r62/seen.tsv');
const positions = '年月日时';
const voices = { original:'原注',theory:'任铁樵阐微论述',shen:'沈孝瞻原文',xu:'徐乐吾评注',lin:'录文署林注',mixed:'原文栏署名待校' };
function book(r) {
    if (r.source === 'ren') return register.books.ren;
    if (r.source === 'scan') return { work:'滴天髓阐微',voice:'任氏',edition:'任注影印本 SSID-11335994',
        url:'https://upload.wikimedia.org/wikipedia/commons/d/db/SSID-11335994_%E6%BB%B4%E5%A4%A9%E9%AB%93%E9%97%A1%E5%BE%AE.pdf#page=' + r.locator.match(/\d+/)[0] };
    const [part,author] = r.source.split('-');
    const voice = voices[author ?? part];
    if (!voice) throw Error(r.source);
    if (author) return { work:'子平真诠评注',voice,edition:'Taoly 原文栏',
        url:'https://taoly.app/library/bazi/zi-ping-zhen-quan/' + part.slice(1).padStart(3,'0') + '/' };
    return { ...register.books.ren,voice };
}

// Authors and editions keep separate review nodes even for identical charts.
export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R62-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r),study:'R62',group:'既见',
            route:'证据优先',independentEligible:false,file:'../official-bridge-r62/readings.json',
            source:r.source,locator:r.locator,basis:r.basis,quote:r.claims.map(c => c[6]).join('……') });
        const refs = { evidence };
        if (r.prior) refs.prior = r.prior;
        function bind(name,stage) {
            if (r.chart && /^[年月日时][甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]$/.test(name)) {
                const i = positions.indexOf(name[0]), k = w.pillars[i].indexOf(name[1]);
                if (k < 0) throw Error(id + ': ' + name);
                return w.actor(i,k === 0 ? 'visible-stem' : 'surface-branch');
            }
            return w.put(id + '-' + stage + '-' + name,'source-target',{ wording:name,scope:stage },{ evidence });
        }
        refs.claims = r.claims.map(([stage,a,action,b,state,layer,quote],i) =>
            w.put(id + '-c' + i,'official-bridge-claim',{ stage,action,state,layer,quote },
                { from:bind(a,stage),to:bind(b,stage),evidence }));
        w.put(id,'official-bridge-review',{ scope:r.scope },refs);
    }
    return { ...graph,version:'R62.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const name = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'official-bridge-review')) {
                const { source,locator,basis } = nodes[n.refs.evidence];
                const claims = n.refs.claims.map(k => {
                    const c = nodes[k];
                    return [c.stage,name(nodes[c.refs.from]),c.action,name(nodes[c.refs.to]),c.state,c.layer,c.quote];
                });
                const row = { id:n.id.slice(4),source,locator,scope:n.scope,basis,claims };
                if (domain === 'charts') row.chart = key;
                if (n.refs.prior) row.prior = n.refs.prior;
                result.push(row);
            }
        }
    }
    return result;
}

export function compare(graph) {
    const groups = new Map();
    for (const row of review(graph).filter(r => r.chart)) {
        if (!groups.has(row.chart)) groups.set(row.chart,[]);
        groups.get(row.chart).push(row);
    }
    return [...groups.values()].filter(group => group.length > 1);
}

// Comparisons across voices, variants and hypothetical placements stay inspectable.
export const panels = {
    通关:['O','T','F198','C','F236','G','N'],
    何参政:['HS','HX','HT','YP','R12627','R6947','R10277'],
    官印:['R3962','R5952','F238','R8185','R8305','R8791','YU','HU','OP'],
    杀印:['R2672','R2744','R4740','R4760','R5214','R6276','F253','R7421','R9625'],
    受阻:['R4688','F200A','R4708','F200B','R3982','R6042','F242','R10297'],
    逢冲:['R4648','F199','R4668','R4782','F205A','BACK','F205R','R4802','F205B'],
    保印:['LP','XS','XX','XT','JS','JT','FS','FX','FT','R7219','R12109'],
    破用:['MX','MT','MU','QU','R7129','R8377','R12995','LU'],
    反例:['ZS','ZX','ZT','XD','XP','DX','DL','R9575','R12275']
};

export function panel(graph,key) {
    if (!Object.hasOwn(panels,key)) throw Error('Unknown panel ' + key);
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return panels[key].map(id => {
        const row = rows.get(id);
        if (!row) throw Error('Missing reading ' + id);
        return row.chart ? { ...row,form:form(row.chart) } : row;
    });
}

// A slot contains source claims, never a boolean. Do not join adjacent rows,
// even if the chart matches. A quoted denial and an empty slot differ.
export const channels = ['财官','官印','印身','财印','官身','印化','护官','通关','干预'];
export function paths(graph,key) {
    const result = [];
    for (const r of review(graph)) {
        if (key && r.id !== key && r.chart !== key) continue;
        const stages = new Map();
        for (const [i,c] of r.claims.entries()) {
            const [stage,from,action,to,state,layer,quote] = c;
            if (!stages.has(stage)) {
                const slots = Object.fromEntries([...channels,'其他'].map(k => [k,[]]));
                const row = { id:r.id,chart:r.chart,source:r.source,locator:r.locator,stage,slots };
                stages.set(stage,row);
                result.push(row);
            }
            const slot = channels.includes(layer) ? layer : '其他';
            stages.get(stage).slots[slot].push({ node:'R62-' + r.id + '-c' + i,
                from,action,to,state,layer,quote });
        }
    }
    return result;
}

export function inventoryPanel(graph) {
    const all = paths(graph);
    return seen.filter(s => s.入口.includes('三透')).map(s => ({
        id:s.记录,chart:s.四柱,screen:s.入口,form:form(s.四柱),stages:all.filter(r => r.id === s.记录)
    }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = review(graph).filter(r => !key || [r.id,r.chart].includes(key));
    else if (command === 'compare') result = compare(graph).filter(g => !key || g[0].chart === key);
    else if (command === 'panel') result = key ? panel(graph,key) : panels;
    else if (command === 'paths') result = paths(graph,key);
    else if (command === 'inventory') result = inventoryPanel(graph).filter(r => !key || r.screen.split('+').includes(key));
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], compare [CHART], panel [NAME], paths [ID_OR_CHART], inventory [财官印三透|财杀印三透], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
