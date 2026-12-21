import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../excess-seal-r60/graph.mjs';
import { form } from './screen.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../wealth-intervention-r61/seen.tsv');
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
        url:'https://taoly.app/library/bazi/zi-ping-zhen-quan/' + ({z18:'018',z19:'019',z35:'035',z36:'036',z37:'037',z38:'038'})[part] + '/' };
    return { ...register.books.ren,voice };
}

// Authors and editions keep separate review nodes even for identical charts.
export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R61-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r),study:'R61',group:'既见',
            route:'证据优先',independentEligible:false,file:'../wealth-intervention-r61/readings.json',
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
            w.put(id + '-c' + i,'wealth-intervention-claim',{ stage,action,state,layer,quote },
                { from:bind(a,stage),to:bind(b,stage),evidence }));
        w.put(id,'wealth-intervention-review',{ scope:r.scope },refs);
    }
    return { ...graph,version:'R61.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const name = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'wealth-intervention-review')) {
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

// Contrasts for manual review only. No inference or ordering of effects.
export const panels = {
    分界:['M','O','T','G','N','F300','D','R7421','R7461','R7481'],
    根气:['XZ','FX','R2134','R2154','F85B','R2850','R11703','R12149'],
    藏财:['KS','KX','R2088','R2580','R6576','R7869','ZX','ZU','MX','MU','R8541'],
    止水:['R1890','R2606','R2626','R3848','R11155'],
    冲印:['R2652','F108','R2672','F109','R6927','R6997','R7849','R9115','R11657'],
    盖隔:['R7219','F293','R7597','YS','YU','HS','HU','BX','LX'],
    食路:['R2850','R6214','R7269','R11703','R13115','AS','AU','WX','WU'],
    转期:['R2220','R2266','R7375','R7129','R7849','BX','WX','WU','QS','QU'],
    官路:['O','N','G','R8791','R10277','R4648','YU','QU','MU','ZU']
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

// Hand-coded answer to ONE question: what happens to the wood via the
// specified clash in the natal reading? Indices only reference evidence in that row.
// A mention or a reverse action alone does not answer the forward question.
const clash = {
    R2652:['冲弱',2], R2672:['拔根',0], R4648:['合论四冲',0], R6092:['评病',0],
    R6927:['冲去',0], R6997:['冲去',1], R7421:['未断'], R7849:['不冲',1],
    R8401:['合论干支',0,2], R8901:['未断'], R9115:['冲动',1], R9515:['紧贴相冲',0],
    R10277:['破局',1], R11379:['未断'], R11657:['仅断反向',1], R12501:['未断'],
    R12707:['未断'], R13115:['未断']
};

export function inventoryPanel(graph) {
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return seen.filter(s => ['火日财印冲','食财印三透'].includes(s.入口)).map(s => {
        const r = rows.get(s.记录);
        const layers = Object.fromEntries(['财力','制印','引财','干预','取舍','救应','旁路'].map(layer =>
            [layer,r.claims.filter(c => c[5] === layer)]));
        const result = { id:r.id,chart:r.chart,screen:s.入口,form:form(r.chart),layers };
        if (s.入口 === '火日财印冲') {
            const [reading,...indices] = clash[r.id];
            result.clash = { reading,evidence:indices.map(i => r.claims[i]) };
        }
        return result;
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = review(graph).filter(r => !key || [r.id,r.chart].includes(key));
    else if (command === 'compare') result = compare(graph).filter(g => !key || g[0].chart === key);
    else if (command === 'panel') result = key ? panel(graph,key) : panels;
    else if (command === 'inventory') result = inventoryPanel(graph).filter(r => !key || r.screen === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], compare [CHART], panel [NAME], inventory [火日财印冲|食财印三透], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
