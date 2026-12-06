import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildGraph, chartWriter, relationWriter, pathReadings, trace } from '../relation-evidence-r47/graph.mjs';

export const register = JSON.parse(readFileSync(new URL('cases.json', import.meta.url), 'utf8'));

export function evidenceGraph() {
    const { charts } = buildGraph();
    for (const c of register.cases) {
        const w = chartWriter(charts, c.chart), book = register.books[c.book], prefix = 'R48-' + c.id;
        function index(name) {
            const i = '年月日时'.indexOf(name[0]);
            if (name.length !== 2 || w.pillars[i]?.[0] !== name[1])
                throw Error(c.id + ': pillar mismatch ' + name);
            return i;
        }
        const source = w.put(prefix + '-e', 'evidence', { study: 'R48', file: '../intervention-evidence-r48/cases.json',
            ...book, parallel: c.parallel ?? book.parallel, locator: c.locator, url: c.quoteUrl ?? book.url, quote: c.quote, basis: c.basis,
            anchors: c.anchors, route: register.route, group: register.group, independentEligible: register.independentEligible });
        const [left, right] = c.pair.map(index);
        const combination = w.put(prefix + '-pair', 'combination-reading', { state: c.combination },
            { subject: w.pair(left, right), evidence: source });
        if (c.transformation) w.put(prefix + '-transform', 'transformation', { state: c.transformation },
            { subject: w.pair(left, right), products: [], evidence: source });
        if (c.roleReading) {
            const { actor, ...reading } = c.roleReading;
            w.put(prefix + '-use', 'use-reading', reading,
                { actor: w.actor(index(actor)), combination, evidence: source });
        }
        for (const p of c.paths) {
            const from = w.actor(index(p.from));
            let to;
            if (p.to === '刃') to = w.put(prefix + '-blade', 'source-target',
                { wording: p.to, scope: '格局角色，未经单干绑定' }, { evidence: source });
            else if (p.to === '甲（未分柱）') to = w.put(prefix + '-targets', 'source-target',
                { wording: p.to, scope: '两甲未分' }, { alternatives: [w.actor(index('月甲')), w.actor(index('日甲'))], evidence: source });
            else to = w.actor(index(p.to));
            const path = w.path(from, to, p.predicate), id = prefix + '-' + path;
            w.put(id, 'function-reading', { state: p.state, attribution: p.attribution },
                { path, combination, evidence: source });
            if (!p.cause) continue;
            let cause;
            if (p.cause === '因合') cause = combination;
            else if (p.cause === '戊居中') cause = w.put(prefix + '-between', 'context-relation',
                { wording: '戊居中' }, { participant: w.actor(index('日戊')), evidence: source });
            else if (p.cause === '合伴遥隔') cause = w.put(prefix + '-distance', 'context-relation',
                { wording: p.cause }, { subject: w.pair(left, right), evidence: source });
            else throw Error(c.id + ': unknown cause ' + p.cause);
            w.put(id + '-intervention', 'intervention', { attribution: p.attribution },
                { cause, affectedPath: path, evidence: source });
        }
    }
    const statements = {};
    for (const s of register.statements) {
        const w = relationWriter(statements[s.id] = {}, s.id);
        const evidence = w.put(s.id, 'evidence', { study: 'R48', file: '../intervention-evidence-r48/cases.json',
            ...register.books[s.book], locator: s.locator, quote: s.quote, basis: s.basis, route: register.route,
            group: register.group, independentEligible: false });
        for (const name of s.actors) w.put(name, 'source-target', { wording: name, scope: '设例，柱位未给' }, { evidence });
        const subject = w.pairOf(...s.pair);
        const combination = w.put('合', 'combination-reading', { state: '设例相合' }, { subject, evidence });
        const path = w.path(s.from, s.to, s.predicate);
        w.put('判语', 'function-reading', { state: s.state, attribution: s.basis }, { path, evidence, combination });
        if (s.id === 'SZ-method') w.put('因合', 'intervention', { attribution: '设例因合' },
            { cause: combination, affectedPath: path, evidence });
    }
    return { version: 'R48.1', charts, statements };
}

// Absence is relative to this graph. Keep distinct readings, including disagreements.
export function inspectPath(nodes, from, predicate, to) {
    const path = Object.values(nodes).find(n => n.kind === 'path' && n.predicate === predicate &&
        n.refs.from === from && n.refs.to === to);
    if (!path) return { presence: '图中未收录', readings: [] };
    const readings = Object.values(nodes).filter(n => n.kind === 'function-reading' && n.refs.path === path.id);
    return { presence: '图中已收录', path: path.id, readings: readings.map(n => ({
        id: n.id, state: n.state, attribution: n.attribution, evidence: nodes[n.refs.evidence]
    })) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const graph = evidenceGraph();
    const [cmd = 'list', chart, ...args] = process.argv.slice(2);
    const nodes = graph.charts[chart] ?? graph.statements[chart];
    let result;
    if (cmd === 'list') result = register.cases.map(c => [c.chart, c.locator]);
    else if (cmd === 'export') result = graph;
    else if (nodes && cmd === 'paths') result = pathReadings(nodes);
    else if (nodes && cmd === 'trace') result = trace(nodes, args[0]);
    else if (nodes && cmd === 'lookup' && args.length === 3) result = inspectPath(nodes, ...args);
    else throw Error('Use list, export, paths CHART, trace CHART NODE, or lookup CHART FROM PREDICATE TO');
    console.log(JSON.stringify(result, null, 2));
}
