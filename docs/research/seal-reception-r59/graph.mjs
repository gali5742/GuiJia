import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../control-mediation-r58/graph.mjs';
import { adjacent } from './screen.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../seal-reception-r59/seen.tsv');
const positions = '年月日时';
const voices = { original:'原注',theory:'任铁樵阐微论述','z-shen':'沈孝瞻原文','z-xu':'徐乐吾评注' };
function book(source) {
    if (source === 'ren') return register.books.ren;
    const voice = voices[source];
    if (!voice) throw Error(source);
    if (source.startsWith('z-')) return { work:'子平真诠评注',voice,edition:'Taoly 论印绶原文栏',
        url:'https://taoly.app/library/bazi/zi-ping-zhen-quan/037/' };
    return { ...register.books.ren,voice };
}

// Claims follow the direction of support even when the grammatical subject is the recipient.
// No edge is generated from the pillar inventory or a preceding edge.
export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R59-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r.source),study:'R59',group:'既见',
            route:'证据优先',independentEligible:false,file:'../seal-reception-r59/readings.json',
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
            w.put(id + '-c' + i,'seal-reception-claim',{ stage,action,state,layer,quote },
                { from:bind(a,stage),to:bind(b,stage),evidence }));
        w.put(id,'seal-reception-review',{ scope:r.scope },refs);
    }
    return { ...graph,version:'R59.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const name = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'seal-reception-review')) {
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

const receiverTerms = new Set(['受生','纳','得生','逢生']);
export function recipients(graph) {
    return review(graph).filter(r => r.chart).flatMap(r => r.claims.flatMap((claim,i) => {
        if (!receiverTerms.has(claim[5])) return [];
        const id = 'R59-' + r.id + '-c' + i;
        const node = graph.charts[r.chart][id];
        return [{ id:r.id,chart:r.chart,node:id,recipient:node.refs.to === 's2' ? '日主' : '他者',claim }];
    }));
}

// Report mentions, including negatives and conditional claims. Empty arrays mean no indexed wording.
export function chain(graph) {
    return review(graph).filter(r => r.source === 'ren' && adjacent(r.chart)).map(r => ({
        id:r.id,chart:r.chart,scope:r.scope,
        upstream:r.claims.filter(c => c[5] === '上游'),
        supply:r.claims.filter(c => c[5] === '供给'),
        reception:r.claims.filter(c => receiverTerms.has(c[5]) && c[3] === '日' + r.chart.split('|')[2][0]),
        basis:r.basis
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
    else if (command === 'chain') result = chain(graph);
    else if (command === 'recipients') result = recipients(graph).filter(r => !key || r.recipient === key);
    else if (command === 'group') {
        const ids = new Set(seen.filter(s => s.入口.split('+').includes(key)).flatMap(s => s.记录.split(',')));
        result = review(graph).filter(r => ids.has(r.id));
    } else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], compare [CHART], chain, recipients [日主|他者], group TAG, trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
