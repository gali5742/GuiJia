import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../food-control-r57/graph.mjs';
import { inventory } from '../food-control-r57/screen.mjs';
import { triple } from './screen.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../control-mediation-r58/seen.tsv');
const positions = '年月日时';
const voices = { shen:'沈孝瞻原文',xu:'徐乐吾评注' };
const urls = {
    z37:'https://taoly.app/library/bazi/zi-ping-zhen-quan/039/',
    z39:'https://taoly.app/library/bazi/zi-ping-zhen-quan/041/',
    x40:'https://getziwei.com/library/ziping-zhenquan/39',
    x9:'https://getziwei.com/library/ziping-zhenquan/9'
};
function book(source) {
    if (source === 'ren') return register.books.ren;
    if (source === 'sm') return { work:'三命通会',voice:'万民英辑，卷五正文',
        edition:'辰枢古籍，繁体录文',url:'https://www.chenshupaipan.com/books/2/874.html' };
    const [key,voice] = source.split('-');
    if (!urls[key] || !voices[voice]) throw Error(source);
    return { work:'子平真诠评注',voice:voices[voice],url:urls[key],
        edition:key.startsWith('z') ? 'Taoly 原文栏' : '简体电子录文，按段号及命名定位' };
}

export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R58-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r.source),study:'R58',group:'既见',
            route:'证据优先',independentEligible:false,file:'../control-mediation-r58/readings.json',
            source:r.source,locator:r.locator,basis:r.basis,quote:r.claims.map(c => c[5]).join('……') });
        const refs = { evidence };
        if (r.prior) refs.prior = r.prior;
        // Only a reviewed, explicit position binds to a pillar. Collective terms stay whole.
        function bind(name,stage) {
            if (r.chart && /^[年月日时][甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]$/.test(name)) {
                const i = positions.indexOf(name[0]), k = w.pillars[i].indexOf(name[1]);
                if (k < 0) throw Error(id + ': ' + name);
                return w.actor(i,k === 0 ? 'visible-stem' : 'surface-branch');
            }
            return w.put(id + '-' + stage + '-' + name,'source-target',{ wording:name,scope:stage },{ evidence });
        }
        refs.claims = r.claims.map(([stage,a,action,b,state,quote],i) =>
            w.put(id + '-c' + i,'control-mediation-claim',{ stage,action,state,quote },
                { from:bind(a,stage),to:bind(b,stage),evidence }));
        w.put(id,'control-mediation-review',{ scope:r.scope },refs);
    }
    return { ...graph,version:'R58.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const name = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'control-mediation-review')) {
                const { source,locator,basis } = nodes[n.refs.evidence];
                const claims = n.refs.claims.map(k => {
                    const c = nodes[k];
                    return [c.stage,name(nodes[c.refs.from]),c.action,name(nodes[c.refs.to]),c.state,c.quote];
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

// This projection reports transcribed statements only. Even a rejected initial reading stays visible.
export function visible(graph) {
    return review(graph).filter(r => r.source === 'ren' && triple(r.chart)).map(r => ({
        id:r.id,chart:r.chart,scope:r.scope,
        stems:Object.fromEntries(Object.entries(inventory(r.chart)).filter(([a]) => a.length === 2)),
        control:r.claims.filter(c => c[2] === '制煞'),
        capacity:r.claims.filter(c => c[2] === '承当'),basis:r.basis
    }));
}

export function compare(graph) {
    const groups = new Map();
    for (const row of review(graph).filter(r => r.chart)) {
        if (!groups.has(row.chart)) groups.set(row.chart,[]);
        groups.get(row.chart).push(row);
    }
    return [...groups.values()].filter(group => group.length > 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = review(graph).filter(r => !key || [r.id,r.chart].includes(key));
    else if (command === 'compare') result = compare(graph).filter(g => !key || g[0].chart === key);
    else if (command === 'visible') result = visible(graph);
    else if (command === 'action') result = review(graph).flatMap(r => r.claims.filter(c => c[2] === key)
        .map(claim => ({ id:r.id,source:r.source,chart:r.chart,claim })));
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], compare [CHART], visible, action VERB, trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
