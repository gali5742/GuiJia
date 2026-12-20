import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../counter-intervention-r56/graph.mjs';
import { inventory, form } from './screen.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../food-control-r57/seen.tsv');
const positions = '年月日时';
const voices = { shen:'沈孝瞻原文',xu:'徐乐吾评注',lin:'录文署林注' };
const urls = {
    z37:'https://taoly.app/library/bazi/zi-ping-zhen-quan/039/',
    z39:'https://taoly.app/library/bazi/zi-ping-zhen-quan/041/',
    x40:'https://getziwei.com/library/ziping-zhenquan/39',
    x20:'https://getziwei.com/library/ziping-zhenquan/19'
};
function book(source) {
    if (source === 'ren') return register.books.ren;
    const [key,voice] = source.split('-');
    if (!urls[key] || !voices[voice]) throw Error(source);
    return { work:'子平真诠评注',voice:voices[voice],url:urls[key],
        edition:key.startsWith('z') ? 'Taoly 原文栏' : '简体电子录文，按段号' };
}

// The source's group wording is never expanded to individual actors by the role inventory.
export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R57-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r.source),study:'R57',group:'既见',
            route:'证据优先',independentEligible:false,file:'../food-control-r57/readings.json',
            source:r.source,locator:r.locator,basis:r.basis,quote:r.claims.map(c => c[6]).join('……') });
        const refs = { evidence };
        if (r.prior) refs.prior = r.prior;
        const roles = r.chart ? inventory(r.chart) : {};
        function bind(name,stage) {
            const i = positions.indexOf(name[0]);
            if (r.chart && i >= 0 && /^[年月日时][甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]/.test(name)) {
                const k = w.pillars[i].indexOf(name[1]);
                if (k < 0) throw Error(id + ': ' + name);
                if (name.length === 2) return w.actor(i,k === 0 ? 'visible-stem' : 'surface-branch');
                if (r.id !== 'R5238' || name !== '时亥藏壬' || roles[name] !== '七杀')
                    throw Error(id + ': no reviewed hidden binding');
                return w.put(id + '-' + name,'source-target',{ wording:name,scope:'藏干',role:roles[name],
                    sourceCase:'CF-RTLC-CASE-06',actorKey:'hidden:3:亥:壬:0' },
                    { evidence,branch:w.actor(i,'surface-branch') });
            }
            return w.put(id + '-' + stage + '-' + name,'source-target',{ wording:name,scope:stage },{ evidence });
        }
        refs.claims = r.claims.map(([stage,a,b,verdict,degree,use,quote],i) =>
            w.put(id + '-c' + i,'control-reading',{ stage,verdict,degree,use,quote },
                { from:bind(a,stage),to:bind(b,stage),evidence }));
        w.put(id,'control-review',{},refs);
    }
    return { ...graph,version:'R57.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const name = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'control-review')) {
                const { source,locator,basis } = nodes[n.refs.evidence];
                const claims = n.refs.claims.map(k => {
                    const c = nodes[k];
                    return [c.stage,name(nodes[c.refs.from]),name(nodes[c.refs.to]),c.verdict,c.degree,c.use,c.quote];
                });
                const row = { id:n.id.slice(4),source,locator,basis,claims };
                if (domain === 'charts') row.chart = key;
                if (n.refs.prior) row.prior = n.refs.prior;
                result.push(row);
            }
        }
    }
    return result;
}

// Multiple readings may come from a single author in different chapters. Do not vote or deduplicate them.
export function compare(graph) {
    const groups = new Map();
    for (const r of review(graph).filter(r => r.chart)) {
        if (!groups.has(r.chart)) groups.set(r.chart,[]);
        groups.get(r.chart).push(r);
    }
    return [...groups].filter(([,rows]) => rows.length > 1).map(([chart,rows]) =>
        ({ chart,roles:inventory(chart),readings:rows.map(r => ({ ...r,voice:book(r.source).voice })) }));
}

export const quantities = [
    ['R5238','四食相制'],['R5258','一杀逢四制'],['R5278','杀逢四制'],['R5298','五杀逢五制'],
    ['R5318','两杀逢四制'],['R10053','四杀当令'],['R11591','七杀五见']
];

export function counts(graph) {
    const rows = review(graph);
    return quantities.map(([id,wording]) => {
        const { chart,locator } = rows.find(r => r.id === id);
        const roles = Object.entries(inventory(chart));
        const names = role => roles.filter(([,r]) => r === role).map(([name]) => name);
        return { id,chart,locator,wording,food:names('食神'),hurting:names('伤官'),killer:names('七杀') };
    });
}

export function hiddenMonth() {
    return seen.filter(s => s.来源 === 'ren' && form(s.四柱).hourToMonth);
}

// A passage-level inventory of annotations, not a test of predicted outcomes.
export function visiblePairs(graph) {
    const rows = review(graph);
    return seen.filter(s => s.来源 === 'ren' && s.入口.includes('双透')).map(s => {
        const row = rows.find(r => r.id === 'R' + s.定位);
        if (!row || row.chart !== s.四柱) throw Error('Missing reading ' + s.定位);
        const claims = row.claims.filter(([stage,,,verdict]) =>
            ['原局','本造','终评','复评'].includes(stage) && verdict !== '旁路');
        const verdicts = [...new Set(claims.map(c => c[3]))];
        if (verdicts.length > 1) throw Error('Separate judgments required for ' + row.id);
        return { id:row.id,chart:row.chart,verdict:verdicts[0] ?? '未断',claims,basis:row.basis };
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = review(graph).filter(r => !key || [r.id,r.chart].includes(key));
    else if (command === 'compare') result = compare(graph).filter(r => !key || r.chart === key);
    else if (command === 'counts') result = counts(graph);
    else if (command === 'hidden') result = hiddenMonth();
    else if (command === 'visible') result = visiblePairs(graph).filter(r => !key || r.verdict === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], compare [CHART], counts, hidden, visible [VERDICT], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
