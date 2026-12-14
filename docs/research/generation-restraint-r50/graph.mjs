import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { pairedGraph } from '../paired-path-evidence-r49/graph.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json', import.meta.url), 'utf8'));
export const contexts = JSON.parse(readFileSync(new URL('context.json', import.meta.url), 'utf8'));
export const seen = table('../generation-restraint-r50/seen.tsv');
const provenance = { ...register.books.ren, study: 'R50', file: '../generation-restraint-r50/readings.json',
    route: '证据优先', group: '既见', independentEligible: false };

// The commentary here gives a conditional illustration, without a full chart.
function illustration(statements) {
    const key = 'R50-7573';
    const w = relationWriter(statements[key] = {}, key);
    const evidence = w.put(key, 'evidence', { ...provenance, file: '../generation-restraint-r50/graph.mjs',
        voice: '任氏曰·喜神为辅弼设例', locator: '五、何知章@7573',
        quote: '日主元神厚者，以壬癸亥子为喜神，则金见水而贪生，不来克木矣',
        basis: '戊土寅月，用寅中甲，忌金。元神薄一段有水火异文，不据以补判。' });
    const target = wording => w.put(wording, 'source-target', { wording, scope: '设例' }, { evidence });
    const cause = w.path(target('金'), target('水'), '生');
    const affectedPath = w.path(target('金'), target('寅中甲木'), '克');
    w.put('生水', 'function-reading', { state: '设例已行', attribution: '贪生' }, { path: cause, evidence });
    w.put('不克木', 'function-reading', { state: '设例未行', attribution: '贪生' }, { path: affectedPath, evidence });
    w.put('贪生', 'intervention', { attribution: '设例贪生' }, { cause, affectedPath, evidence });
}

export function competitionGraph() {
    const { charts, statements } = pairedGraph();
    illustration(statements);
    for (const r of readings) {
        const w = chartWriter(charts, r.chart);
        const prefix = 'R50-' + r.line;
        const evidence = w.put(prefix + '-e', 'evidence', { ...provenance,
            locator: r.chapter + '@' + r.line, quote: r.quote, basis: r.basis });
        function endpoint(name, scope = '原文受者') {
            const i = '年月日时'.indexOf(name[0]);
            if (i >= 0) {
                const level = w.pillars[i].indexOf(name[1]);
                if (name.length !== 2 || level < 0) throw Error(prefix + ': invalid endpoint ' + name);
                return w.actor(i, level ? 'surface-branch' : 'visible-stem');
            }
            if (name === '化金') return 'R45-metal';
            const refs = { evidence };
            if (r.members && name === r.from) refs.members = r.members.map(m => endpoint(m));
            return w.put(prefix + '-' + name, 'source-target', { wording: name, scope }, refs);
        }
        const from = endpoint(r.from, r.scope);
        function record(side) {
            const [predicate, name, state] = r[side];
            const path = w.path(from, endpoint(name), predicate);
            return w.put(prefix + '-' + side, 'function-reading', { state, attribution: r.basis }, { path, evidence });
        }
        const refs = { generation: record('generation'), restraint: record('restraint'), evidence };
        if (from === 'R45-metal') refs.outcome = 'R45-outcome';
        w.put(prefix, 'path-comparison', { scope: r.scope, category: r.category }, refs);
    }
    // Reference prior judgments directly. Do not infer causal edges from the pair of states.
    for (const [line, scope, category] of [
        [12567, '原局单支', '明指贪生'], [2402, '原局单干', '明指贪生'],
        [8185, '角色', '一行一止未归因'], [4648, '五行', '一行一止未归因'],
        [8661, '原局单干', '反向位置对照']
    ]) {
        const chart = seen.find(r => +r.评语行 === line).四柱;
        const prefix = 'R49-' + line;
        const refs = line === 8661 ? { generation: 'CF-SRPR-02-P03', restraint: 'CF-SRPR-02-P01' } :
            { generation: prefix + '-已行', restraint: prefix + '-未行', evidence: prefix + '-e' };
        if (category === '明指贪生') refs.intervention = prefix + '-intervention';
        chartWriter(charts, chart).put('R50-' + line, 'path-comparison', { scope, category }, refs);
    }
    // Related wording need not identify the very same endpoints of a third path.
    for (const r of contexts) {
        const row = seen.find(s => +s.评语行 === r.line);
        const id = 'R50-' + r.line;
        const w = chartWriter(charts, row.四柱);
        const evidence = w.put(id + '-context', 'evidence', { ...provenance,
            file: '../generation-restraint-r50/context.json', locator: row.篇目 + '@' + r.line,
            quote: r.quote, basis: r.basis });
        charts[row.四柱][id].refs.context = evidence;
    }
    return { version: 'R50.1', charts, statements };
}

export function comparisons(graph) {
    const result = [];
    for (const [chart, nodes] of Object.entries(graph.charts)) {
        function label(id) {
            const node = nodes[id];
            if (node.kind === 'participant') return '年月日时'[node.index] + node.symbol;
            if (node.kind === 'product') return '化' + node.element;
            return node.wording;
        }
        function read(id) {
            const row = nodes[id], path = nodes[row.refs.path], e = nodes[row.refs.evidence];
            return { from: label(path.refs.from), predicate: path.predicate, to: label(path.refs.to),
                state: row.state, locator: e.locator, quote: e.quote, basis: row.attribution.span ?? row.attribution };
        }
        for (const n of Object.values(nodes).filter(n => n.kind === 'path-comparison')) {
            result.push({ chart, id: n.id, scope: n.scope, category: n.category,
                generation: read(n.refs.generation), restraint: read(n.refs.restraint),
                intervention: nodes[n.refs.intervention]?.attribution ?? null, context: nodes[n.refs.context] });
        }
    }
    return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const graph = competitionGraph();
    const [command = 'compare', key, id] = process.argv.slice(2);
    let result;
    if (command === 'compare') result = comparisons(graph).filter(r => !key || r.id === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key], id);
    else if (command === 'export') result = graph;
    else throw Error('Use compare [ID], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result, null, 2));
}
