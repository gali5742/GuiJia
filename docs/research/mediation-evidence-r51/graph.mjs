import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { competitionGraph } from '../generation-restraint-r50/graph.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json', import.meta.url), 'utf8'));
export const seen = table('../mediation-evidence-r51/seen.tsv');
const common = { study: 'R51', group: '既见', route: '证据优先', independentEligible: false };
const positions = '年月日时';
const sides = ['incoming','outgoing','direct'];

function provenance(r) {
    if (r.book === 'ren') return register.books.ren;
    const chapter = r.locator.split('.')[0];
    return { work: '子平真诠评注', original: '沈孝瞻《子平真诠》',
        voice: r.book === 'shen' ? '沈氏原文' : '徐乐吾评注',
        edition: '简体电子录文，2026-12-14 核读，段号随本页',
        url: 'https://getziwei.com/library/ziping-zhenquan/' + (Number(chapter) - 1) };
}

// A passage about the entire connection cannot settle an individual leg.
const connection = {
    '4596': ['不通','不能流至金'], '4668': ['通','通关无阻'],
    '4688': ['不通','远隔不通'], '4688-luck': ['可通','印可化杀而通'],
    '4708': ['不通','未得相通']
};

export function mediationGraph() {
    const { charts, statements } = competitionGraph();
    for (const [line,voice,quote] of [
        [4626,'原注','或被刑冲，或被劫占，或隔一物，皆谓之关也'],
        [4628,'任氏曰','通关者，引通克制之神也']
    ]) {
        const id = 'R51-' + line;
        const w = relationWriter(statements[id] = {}, id);
        w.put(id, 'evidence', { ...common, ...register.books.ren, voice, locator: '二十、通关@' + line,
            file: '../mediation-evidence-r51/graph.mjs', quote });
    }
    for (const r of readings) {
        const w = chartWriter(charts, r.chart), nodes = charts[r.chart];
        const key = 'R51-' + r.id;
        const evidence = w.put(key + '-e', 'evidence', { ...common, ...provenance(r), locator: r.locator,
            file: '../mediation-evidence-r51/readings.json', quote: r.quotes.join('……'), basis: r.basis });
        const refs = { evidence };
        const named = new Map();
        // Only share endpoints across studies for exact, previously reviewed readings.
        if (r.incoming === '旧') {
            const prior = 'R50-' + parseInt(r.id,10);
            refs.prior = prior;
            refs.incoming = nodes[prior].refs.generation;
            refs.direct = nodes[prior].refs.restraint;
            for (const id of [refs.incoming, refs.direct]) {
                const path = nodes[nodes[id].refs.path];
                const to = nodes[path.refs.to];
                if (to.wording) named.set(to.wording,to.id);
            }
        }
        function endpoint(name) {
            if (named.has(name)) return named.get(name);
            const pos = positions.indexOf(name[0]);
            if (pos >= 0) {
                const level = w.pillars[pos].indexOf(name[1]);
                if (level < 0 || name.length !== 2) throw Error(key + ' invalid position ' + name);
                return w.actor(pos, level ? 'surface-branch' : 'visible-stem');
            }
            return w.put(key + '-' + name, 'source-target', { wording: name, scope: r.scope }, { evidence });
        }
        for (const side of sides) {
            if (r[side] === null || r[side] === '旧') continue;
            const [a,p,b,state] = r[side];
            const path = w.path(endpoint(a),endpoint(b),p);
            refs[side] = w.put(key + '-' + side, 'function-reading',
                { state, attribution: state === '未断' ? '本段未单断此路' : r.basis }, { path,evidence });
        }
        if (r.clash) {
            const [a,b,state,affected] = r.clash;
            refs.clash = w.put(key + '-clash','context-relation',{ wording: '冲',state },
                { members: [endpoint(a),endpoint(b)],evidence });
            if (affected) refs.intervention = w.put(key + '-effect','intervention',
                { attribution: '本段以冲解释所指一路受阻' },
                { cause: refs.clash, affectedPath: nodes[refs[affected]].refs.path, evidence });
        }
        if (connection[r.id]) {
            const [state,wording] = connection[r.id];
            refs.connection = w.put(key + '-connection','context-relation',{ state,wording },{ evidence });
        }
        w.put(key,'mediation-review',{ scope: r.scope },refs);
    }
    return { version: 'R51.1', charts, statements };
}

export function reviews(graph) {
    const result = [];
    for (const [chart,nodes] of Object.entries(graph.charts)) {
        const label = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
        for (const { id,scope,refs } of Object.values(nodes).filter(n => n.kind === 'mediation-review')) {
            const evidence = nodes[refs.evidence];
            const row = { chart,id,scope,voice: evidence.voice,locator: evidence.locator,quote: evidence.quote,
                basis: evidence.basis, connection: nodes[refs.connection]?.state ?? '未单列' };
            for (const side of sides) {
                if (!refs[side]) { row[side] = null; continue; }
                const n = nodes[refs[side]], p = nodes[n.refs.path];
                row[side] = [label(nodes[p.refs.from]),p.predicate,label(nodes[p.refs.to]),n.state];
            }
            if (refs.clash) {
                const c = nodes[refs.clash];
                row.clash = [...c.refs.members.map(m => label(nodes[m])),c.state];
            }
            if (refs.prior) {
                row.prior = refs.prior;
                const source = nodes[nodes[refs.incoming].refs.evidence];
                row.priorQuote = source.quote;
            }
            result.push(row);
        }
    }
    return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const graph = mediationGraph();
    const [command = 'review', key, id] = process.argv.slice(2);
    let result;
    if (command === 'review') result = reviews(graph).filter(r => !key || r.chart === key || r.id === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [CHART_OR_ID], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
