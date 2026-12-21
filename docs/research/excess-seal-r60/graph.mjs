import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../seal-reception-r59/graph.mjs';
import { form } from './screen.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../excess-seal-r60/seen.tsv');
const positions = '年月日时';
const voices = { original:'原注',theory:'任铁樵阐微论述',shen:'沈孝瞻原文',xu:'徐乐吾评注',lin:'录文署林注' };
function book(r) {
    if (r.source === 'ren') return register.books.ren;
    if (r.source === 'scan') return { work:'滴天髓阐微',voice:'任氏',edition:'任注影印本 SSID-11335994',
        url:'https://upload.wikimedia.org/wikipedia/commons/d/db/SSID-11335994_%E6%BB%B4%E5%A4%A9%E9%AB%93%E9%97%A1%E5%BE%AE.pdf#page=' + r.locator.match(/\d+/)[0] };
    const [part,author] = r.source.split('-');
    const voice = voices[author ?? part];
    if (!voice) throw Error(r.source);
    if (author) return { work:'子平真诠评注',voice,edition:'Taoly 原文栏',
        url:'https://taoly.app/library/bazi/zi-ping-zhen-quan/' + ({z35:'037',z36:'038'})[part] + '/' };
    return { ...register.books.ren,voice };
}

// Authors and editions keep separate review nodes even for identical charts.
export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R60-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r),study:'R60',group:'既见',
            route:'证据优先',independentEligible:false,file:'../excess-seal-r60/readings.json',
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
            w.put(id + '-c' + i,'excess-seal-claim',{ stage,action,state,layer,quote },
                { from:bind(a,stage),to:bind(b,stage),evidence }));
        w.put(id,'excess-seal-review',{ scope:r.scope },refs);
    }
    return { ...graph,version:'R60.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const name = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'excess-seal-review')) {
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

// Named reading panels are study questions, not rules. Similar but incompatible tables
// appear side by side here without becoming same-chart evidence.
export const panels = {
    分界:['J','JT','MO','MT','F396','F401','PO','PT','R10695'],
    顺母:['R10081','F402A','R10101','F402B','R10121','F403A','R10141','F403B','R2296','R6346'],
    壬申:['R8701','F347A','R8721','F347B','R12521'],
    藏财:['R2088','R7869','F319','R9945','R10101','R10141','R2134','R2154'],
    止水:['JT','R9905','R9925','F397','R3134','R11201','R9625'],
    茅马:['MS','MX','MU','ML','PS','PX','PU'],
    损印:['WS','WX','WU','R7481','R8541','LH','LU','R7129','R4688','JU'],
    泄秀:['ZA','ZS','ZX','ZU','NU','CS','CU','SU','AX','AL','R8421'],
    异表:['BS','BU','FX','FU']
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

export function inventoryPanel(graph) {
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return seen.filter(s => s.来源 === 'ren' && s.入口.includes('支')).map(s => {
        const { id,chart,scope,claims } = rows.get(s.记录);
        const positions = form(chart);
        const wealth = positions.wealth.length ? '明透' : positions.hidden.length ? '仅藏' : '未见';
        return { id,chart,scope,positions,wealth,labels:claims.filter(c => c[5] === '定性') };
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = review(graph).filter(r => !key || [r.id,r.chart].includes(key));
    else if (command === 'compare') result = compare(graph).filter(g => !key || g[0].chart === key);
    else if (command === 'panel') result = key ? panel(graph,key) : panels;
    else if (command === 'inventory') result = inventoryPanel(graph).filter(r => !key || r.wealth === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], compare [CHART], panel [NAME], inventory [明透|仅藏|未见], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
