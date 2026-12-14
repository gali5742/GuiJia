import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, pathReadings, table, trace } from '../relation-evidence-r47/graph.mjs';
import { evidenceGraph, register } from '../intervention-evidence-r48/graph.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json', import.meta.url), 'utf8'));

export function pairedGraph() {
    const { charts, statements } = evidenceGraph();
    // These two reviewed year-month pairs lack the corresponding R46 path records.
    const screened = table('../paired-path-evidence-r49/screen.tsv');
    for (const line of ['8991','9069']) {
        const r = screened.find(row => row.评语行 === line);
        const w = chartWriter(charts, r.四柱);
        const prefix = 'R49-' + r.评语行;
        const evidence = w.put(prefix + '-e', 'evidence', { ...register.books.ren, study: 'R49',
            file: '../paired-path-evidence-r49/screen.tsv', locator: r.篇目 + '@' + r.评语行,
            quote: r.定位短引, basis: r.排除理由, group: '既见', route: '证据优先', independentEligible: false });
        const combination = w.put(prefix + '-pair', 'combination-reading', { state: '明断合' },
            { subject: w.pair(0, 1), evidence });
        for (const [target, predicate] of [[2,'克'],[3,'生']]) {
            const path = w.path(w.actor(0), w.actor(target), predicate);
            w.put(prefix + '-' + path, 'function-reading', { state: '未断', attribution: '未定' },
                { path, combination, evidence });
        }
    }
    for (const r of readings) {
        const w = chartWriter(charts, r.chart);
        const prefix = 'R49-' + r.line;
        const common = { study: 'R49', file: '../paired-path-evidence-r49/readings.json',
            route: '证据优先', group: '既见', independentEligible: false };
        const evidence = w.put(prefix + '-e', 'evidence', { ...common, ...register.books.ren,
            locator: r.chapter + '@' + r.line, quote: r.quote, basis: r.basis, parallel: r.parallel });
        function endpoint(name) {
            const index = '年月日时'.indexOf(name[0]);
            if (index === -1) return w.put(prefix + '-' + name, 'source-target',
                { wording: name, scope: '原文角色或五行' }, { evidence });
            const level = w.pillars[index].indexOf(name[1]);
            if (level < 0 || name.length !== 2) throw Error(prefix + ' invalid endpoint ' + name);
            return w.actor(index, level === 0 ? 'visible-stem' : 'surface-branch');
        }
        if (r.xuQuote) {
            const subject = w.pair(...r.pair.map(name => '年月日时'.indexOf(name[0])));
            const xu = w.put(prefix + '-xu', 'evidence', { ...common, work: '子平真诠评注',
                original: '沈孝瞻《子平真诠》', voice: '徐乐吾评注', edition: '简体电子录文，2026-12-14 核读',
                locator: '论生克先后分吉凶 · 42–47', url: r.parallel, quote: r.xuQuote, basis: r.xuBasis });
            for (const [source, criticism] of [[evidence, '化木'], [xu, '去火']]) {
                const combination = w.put(source + '-pair', 'combination-reading', { state: '明断合' },
                    { subject, evidence: source });
                w.put(source + '-use', 'use-reading', { favorable: '去水', unfavorable: criticism },
                    { combination, evidence: source });
            }
            continue;
        }
        const from = endpoint(r.from);
        function record([predicate, target], state, extra = {}) {
            const path = w.path(from, endpoint(target), predicate);
            w.put(prefix + '-' + state, 'function-reading', { state, attribution: r.basis },
                { path, evidence, ...extra });
            return path;
        }
        let combination;
        if (r.partner) {
            const subject = w.pair(...[r.from, r.partner].map(name => '年月日时'.indexOf(name[0])));
            combination = w.put(prefix + '-pair', 'combination-reading', { state: '明断合' }, { subject, evidence });
        }
        const affirmative = r.positive && record(r.positive, '已行');
        const affectedPath = record(r.negative, '未行', combination ? { combination } : {});
        if (r.reason) w.put(prefix + '-intervention', 'intervention', { attribution: r.reason },
            { cause: combination ?? affirmative, affectedPath, evidence });
    }
    return { version: 'R49.1', charts, statements };
}

// Inspect coexisting judgments without deriving an intervention from opposite states.
export function pairedReadings(charts) {
    const pairs = [];
    for (const [chart,nodes] of Object.entries(charts)) {
        const rows = Object.values(nodes).filter(n => n.kind === 'function-reading');
        for (const yes of rows.filter(n => n.state === '已行')) {
            const a = nodes[yes.refs.path];
            for (const no of rows.filter(n => n.state === '未行')) {
                const b = nodes[no.refs.path];
                if (a.refs.from !== b.refs.from || a.refs.to === b.refs.to) continue;
                const e = nodes[yes.refs.evidence], f = nodes[no.refs.evidence];
                if (e.id !== f.id && !(e.passage && e.passage === f.passage && e.file === f.file)) continue;
                const intervention = Object.values(nodes).find(n => n.kind === 'intervention' &&
                    n.refs.affectedPath === b.id && n.refs.evidence === f.id);
                pairs.push({ chart, source: a.refs.from, retained: a.id, blocked: b.id,
                    attribution: intervention?.attribution ?? '未单列干预', locator: e.locator,
                    quotes: [...new Set([e.quote, f.quote])] });
            }
        }
    }
    return pairs;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const graph = pairedGraph();
    const [command = 'pairs', key, id] = process.argv.slice(2);
    const nodes = graph.charts[key];
    let result;
    if (command === 'pairs') result = pairedReadings(graph.charts);
    else if (command === 'export') result = graph;
    else if (nodes && command === 'paths') result = pathReadings(nodes);
    else if (nodes && command === 'trace') result = trace(nodes, id);
    else throw Error('Use pairs, export, paths CHART, or trace CHART NODE');
    console.log(JSON.stringify(result, null, 2));
}
