import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { mediationGraph } from '../mediation-evidence-r51/graph.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json', import.meta.url), 'utf8'));
export const seen = table('../clash-paths-r52/seen.tsv');
const common = { study: 'R52', group: '既见', route: '证据优先', independentEligible: false };
const folder = '../clash-paths-r52/';
const positions = '年月日时';
const branches = '子丑寅卯辰巳午未申酉戌亥';

// Enumerate only structural natal oppositions. No interpretation of 刑 or luck pillars.
export function oppositions(chart) {
    const symbols = chart.split('|').map(p => p[1]);
    const result = [];
    for (const [i,a] of symbols.entries()) {
        for (const [j,b] of symbols.entries()) {
            if (i < j && Math.abs(branches.indexOf(a) - branches.indexOf(b)) === 6)
                result.push([positions[i] + a,positions[j] + b]);
        }
    }
    return result;
}

export const statements = [
    ['2092','原注','至于刑穿之间，又有相生相合者存','刑穿另论，不能照搬冲的动静。'],
    ['2094','任氏曰','刑之义无所取','总论质疑刑，保留与7803个案用字的张力。'],
    ['2226','任氏曰','冲之者无力，则反激之','作者区分去与激，非本图力量算法。'],
    ['4628','任氏曰','或被合住，则冲开之','取证方向，须核实冲后原作用是否复行。'],
    ['shen-release','沈氏设例','又与酉冲不刑月令之官','丙生子月，卯酉冲解对月子之刑。'],
    ['shen-weak','沈氏设例','而月令官星，冲之无力','甲生酉月，卯日子时。减力未写消失。'],
    ['shen-return','沈氏设例','而子复冲午','丑转会巳酉后原冲再现。时逢巳酉有歧义，不补造四柱。']
];

export function clashGraph() {
    const graph = mediationGraph();
    for (const [key,voice,quote,basis] of statements) {
        const id = 'R52-' + key;
        const source = key.startsWith('shen') ? {
            work: '子平真诠', edition: '简体电子录文，2026-12-15 核读',
            locator: '论刑冲会合解法', url: 'https://www.chenshupaipan.com/books/5/3876.html'
        } : { ...register.books.ren, locator: (key === '4628' ? '通关' : '地支') + '@' + key };
        relationWriter(graph.statements[id] = {},id).put(id,'evidence',
            { ...common,...source,voice,quote,basis,file: folder + 'graph.mjs' });
    }
    for (const r of readings) {
        const w = chartWriter(graph.charts,r.chart), id = 'R52-' + r.id;
        const evidence = w.put(id + '-e','evidence',{ ...common,...register.books.ren,
            file: folder + 'readings.json', locator: r.chapter + '@' + r.line,
            quote: r.quotes.join('……'),basis: r.basis });
        function endpoint(label) {
            const i = positions.indexOf(label[0]);
            if (i < 0) return w.put(id + '-' + label,'source-target',
                { wording: label,scope: r.stage },{ evidence });
            const slot = w.pillars[i].indexOf(label[1]);
            if (slot < 0 || label.length !== 2) throw Error(id + ': invalid endpoint ' + label);
            return w.actor(i,slot ? 'surface-branch' : 'visible-stem');
        }
        const refs = { evidence };
        if (r.prior) refs.parallel = 'R51-' + r.prior;
        if (r.relation) {
            const [wording,a,b,state] = r.relation;
            const members = [endpoint(a),endpoint(b)];
            const relationRefs = { members,evidence };
            if (wording === '冲' && members.every(m => /^b[0-3]$/.test(m))) {
                const pair = oppositions(r.chart).find(p => p.includes(a) && p.includes(b));
                if (!pair || a === b) throw Error(id + ': invalid opposition');
                const ordered = pair.map(endpoint);
                relationRefs.form = w.put('R52-form-' + ordered.join('-'),'formal-opposition',{}, { members: ordered });
            }
            refs.relation = w.put(id + '-relation','context-relation',
                { wording,state,stage: r.stage },relationRefs);
        }
        if (r.path) {
            const [a,p,b,state,link] = r.path;
            const path = w.path(endpoint(a),endpoint(b),p);
            refs.reading = w.put(id + '-reading','function-reading',
                { state,stage: r.stage,attribution: r.basis,link },{ path,evidence });
            // Do not convert co-occurrence, another relation's effect, or later relief into causality.
            if (link === '明指') {
                if (!refs.relation) throw Error(id + ': missing cause');
                refs.intervention = w.put(id + '-intervention','intervention',
                    { attribution: r.basis },{ cause: refs.relation,affectedPath: path,evidence });
            }
        }
        w.put(id,'clash-review',{ stage: r.stage,scope: r.scope },refs);
    }
    // Explicit documentary comparisons only. A later episode does not replace a natal reading.
    for (const [earlier,later,limit] of [
        ['2652','2652-luck','两寅与运申不唯一'],
        ['4616-base','4616','去障后流向未断'],
        ['8353','8353-luck','同端破与伤，记录免伤'],
        ['10357','10357-luck','月巳与印粒度有别']
    ]) {
        const chart = readings.find(r => r.id === earlier).chart;
        chartWriter(graph.charts,chart).put('R52-stages-' + later,'stage-comparison',
            { limit },{ earlier: 'R52-' + earlier,later: 'R52-' + later });
    }
    return { ...graph,version: 'R52.1' };
}

export function reviews(graph) {
    const result = [];
    for (const [chart,nodes] of Object.entries(graph.charts)) {
        const label = id => {
            const n = nodes[id];
            return n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
        };
        for (const n of Object.values(nodes).filter(n => n.kind === 'clash-review')) {
            const e = nodes[n.refs.evidence], r = nodes[n.refs.relation];
            const leg = nodes[n.refs.reading], p = leg && nodes[leg.refs.path];
            result.push({ id: n.id,chart,stage: n.stage,scope: n.scope,
                relation: r ? [r.wording,...r.refs.members.map(label),r.state] : null,
                form: r?.refs.form ?? null,
                path: p ? [label(p.refs.from),p.predicate,label(p.refs.to),leg.state,leg.link] : null,
                intervention: n.refs.intervention ?? null,parallel: n.refs.parallel ?? null,
                locator: e.locator,quote: e.quote,basis: e.basis });
        }
    }
    return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review', key, id] = process.argv.slice(2);
    const graph = clashGraph();
    let result;
    if (command === 'review') result = reviews(graph).filter(r => !key || r.id === key || r.chart === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
