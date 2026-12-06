import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { pathToFileURL } from 'node:url';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const r45 = '../yi-geng-r45/';
const r46 = '../stem-combination-functions-r46/';
const r32 = '../../../js/bazi-contextual-force-party-source-relation-path-review-source.js';
const edition = 'https://zh.wikisource.org/w/index.php?title=滴天髓闡微&oldid=2600158';
const positions = '年月日时';

export function table(path) {
    const [header, ...lines] = read(path).trimEnd().split(/\r?\n/);
    const keys = header.replace(/^\uFEFF/, '').split('\t');
    return lines.map(line => {
        const cells = line.split('\t');
        if (cells.length !== keys.length) throw Error('Invalid TSV row in ' + path);
        return Object.fromEntries(keys.map((k, i) => [k, cells[i]]));
    });
}

export function reviewedPaths() {
    // Load only the repository's frozen case definitions. No chart engine is started.
    const GuiJia = { baziContextualForcePartySourceHiddenSealTargetReviewContract:
        { freeze: Object.freeze, SOURCE_CASE: { sourceUrl: null } } };
    runInNewContext(read(r32), { GuiJia }, { filename: r32 });
    return GuiJia.baziContextualForcePartySourceRelationPathReviewSource.CASES;
}

export function relationWriter(nodes, key) {
    function put(id, kind, data = {}, refs = {}) {
        const node = { id, kind, ...data, refs };
        if (nodes[id] && JSON.stringify(nodes[id]) !== JSON.stringify(node))
            throw Error('Conflicting node ' + key + '/' + id);
        nodes[id] = node;
        return id;
    }
    function pairOf(a, b) {
        const members = [a, b].sort();
        return put(members.join('+'), 'formal-pair', {}, { members });
    }
    function path(from, to, predicate) {
        return put([from, predicate, to].join('-'), 'path', { predicate }, { from, to });
    }
    return { put, pairOf, path };
}

export function chartWriter(charts, key) {
    const { put, pairOf, path } = relationWriter(charts[key] ??= {}, key);
    const pillars = key.split('|');
    function actor(index, scope = 'visible-stem') {
        const symbol = pillars[index][scope === 'visible-stem' ? 0 : 1];
        return put((scope === 'visible-stem' ? 's' : 'b') + index, 'participant',
            { index: Number(index), symbol, scope });
    }
    function pair(left, right) {
        return pairOf(actor(left), actor(right));
    }
    return { put, actor, pair, path, pillars };
}

function prediction(w, id, rule, refs, record, group) {
    w.put(id, 'hypothesis-prediction', { rule, status: '候选假设', prediction: record.预测,
        basis: record.预测依据, protocol: (rule === 'R45-H1' ? r45 : r46) + 'protocol.md',
        frozenTable: (rule === 'R45-H1' ? r45 : r46) + 'blind.tsv', frozenGroup: record.分组,
        priorExposure: record.已见位置 ?? record.既见依据, reviewedGroup: group }, refs);
}

function project45(charts) {
    const blind = new Map(table(r45 + 'blind.tsv').map(row => [row.四柱, row]));
    for (const row of table(r45 + 'adjudication.tsv')) {
        const key = row.四柱, frozen = blind.get(key), w = chartWriter(charts, key);
        const pairs = [];
        w.pillars.forEach(([yi], i) => {
            if (yi === '乙') w.pillars.forEach(([geng], j) => {
                if (geng === '庚') pairs.push(w.pair(i, j));
            });
        });
        const field = w.put('乙庚候选', 'candidate-set', { binding: row.指认对象 }, { alternatives: pairs });
        const named = /^([年月日时])乙、([年月日时])庚$/.exec(row.指认对象);
        const subject = named ? w.pair(positions.indexOf(named[1]), positions.indexOf(named[2])) : field;
        if (named && !pairs.includes(subject)) throw Error('R45 binding outside formal pairs: ' + key);
        const source = w.put('R45-e', 'evidence', { study: 'R45', file: r45 + 'adjudication.tsv',
            locator: frozen.篇目及底稿行号, url: edition, quote: row.核对短引, basis: row.判读理由,
            route: frozen.分组 === '归纳' ? '证据优先归纳，后由结构检索重遇' : '结构优先冻结表', group: frozen.分组 });
        const refs = { subject, evidence: source };
        w.put('R45-reading', 'transformation-review', { verdict: row.原文判读, binding: row.指认对象 }, refs);
        prediction(w, 'R45-H1', 'R45-H1', { subject: field }, frozen, frozen.分组);
        // Named readings only. An unresolved candidate set never lends a verdict to its members.
        if (named && ['化金', '不化', '仅相合'].includes(row.原文判读))
            w.put('R45-combined', 'combination-reading', { state: '明断合' }, refs);
        if (named && ['化金', '不化'].includes(row.原文判读)) {
            const products = row.原文判读 === '化金'
                ? [w.put('R45-metal', 'product', { element: '金' }, { evidence: source })] : [];
            w.put('R45-transform', 'transformation', { state: row.原文判读 }, { ...refs, products });
        }
        const effects = { '乙亥|庚辰|丙申|壬辰': '生杀坏印', '乙亥|庚辰|甲戌|壬申': '反助其暴' };
        if (effects[key]) {
            const quote = row.核对短引 + '，' + effects[key];
            const evidence = w.put('R45-outcome-e', 'evidence', { study: 'R45', file: r45 + 'README.md',
                locator: frozen.篇目及底稿行号, url: edition, quote, route: '证据优先补录', group: '原例再引' });
            w.put('R45-outcome', 'consequence', { wording: effects[key] },
                { transformation: 'R45-transform', evidence });
        }
    }
}

const pathKey = r => [r.四柱, r.施者柱, r.合伴柱, r.受者柱, r.原功能].join('/');
function project46(charts) {
    const blind = new Map(table(r46 + 'blind.tsv').map(row => [pathKey(row), row]));
    for (const row of table(r46 + 'adjudication.tsv')) {
        const frozen = blind.get(pathKey(row)), w = chartWriter(charts, row.四柱);
        const subject = w.pair(row.施者柱, row.合伴柱);
        const path = w.path(w.actor(row.施者柱), w.actor(row.受者柱), row.原功能);
        const id = 'R46-' + [row.施者柱, row.合伴柱, row.受者柱].join('');
        const evidence = w.put(id + '-e', 'evidence', { study: 'R46', file: r46 + 'adjudication.tsv',
            locator: frozen.篇目 + '@' + frozen.命例起行, url: edition, quote: row.原文定位短引,
            basis: row.判读理由, route: '结构优先冻结表', group: row.复核分组 });
        const combination = w.put(id + '-pair', 'combination-reading', { state: row.相合证据 }, { subject, evidence });
        w.put(id, 'function-reading', { state: row.原功能判读, attribution: row.归因于合 },
            { path, combination, evidence });
        if (row.归因于合 === '明言因合')
            w.put(id + '-intervention', 'intervention', { attribution: '明言因合' },
                { cause: combination, affectedPath: path, evidence });
        prediction(w, id + '-H2', 'R46-H2', { subject: path, formalPair: subject }, frozen, row.复核分组);
    }
}

function project32(charts) {
    for (const record of reviewedPaths()) {
        const w = chartWriter(charts, record.chartKey);
        for (const p of record.paths) {
            const actor = a => w.actor(a.pillarIndex, a.scope);
            const predicates = { generation: '生', restraint: '克', 'source-asserted-damage': '伤',
                'source-asserted-support': '助' };
            if (!predicates[p.functionType]) throw Error('Unmapped reviewed path ' + p.id);
            const path = w.path(actor(p.source), actor(p.target), predicates[p.functionType]);
            const evidence = w.put(p.id + '-e', 'evidence', { study: 'R32', file: r32, locator: record.locator, url: edition,
                quote: p.span, passage: record.sourceText, antecedent: p.antecedentSpan, basis: p.basis,
                wording: [p.from, p.predicate, p.to], route: '证据优先', group: '既有原典个案' });
            w.put(p.id, 'function-reading', { state: p.realized ? '已行' : '未行', attribution: p.attribution,
                sourceFunction: p.functionType },
                { path, evidence, contextActors: p.contextActors.map(actor) });
            if (p.attribution.kind !== 'source-asserted-prevention') continue;
            let cause;
            if (p.id === 'CF-SRPR-01-P02') {
                cause = w.put(p.id + '-combined', 'combination-reading', { state: '明断合' },
                    { subject: w.pair(0, 1), evidence });
            } else if (p.id === 'CF-SRPR-01-P01') {
                cause = w.put(p.id + '-context', 'context-relation', { wording: p.attribution.span,
                    binding: '施者未指认' }, { evidence });
            } else throw Error('Unreviewed intervention ' + p.id);
            w.put(p.id + '-intervention', 'intervention', { attribution: p.attribution.span },
                { cause, affectedPath: path, evidence });
        }
    }
}

// Case-specific readings with explicit locators. These do not extend either frozen cohort.
function addPriorReadings(charts) {
    function source(w, study, locator, quote) {
        return w.put(study + '-supplement', 'evidence', { study, file: (study === 'R46' ? r46 : r45) + 'README.md',
            locator, url: edition, quote, route: '证据优先补录', group: '已见材料' });
    }
    {
        const w = chartWriter(charts, '癸卯|乙丑|庚申|丁丑');
        const evidence = source(w, 'R46', '一、夫妻@6907',
            '全赖月干乙木通根，泄水生火，此喜神即是财星也。更喜财星逢合');
        const fire = w.put('火', 'source-target', { wording: '火', scope: '原文五行' }, { evidence });
        w.put('R46-fire-binding', 'reviewed-binding', { basis: '同段先点丁；四支皆不藏火，时丁是此造唯一原局火。' },
            { wording: fire, participant: w.actor(3), evidence });
        w.put('R46-development', 'function-reading', { state: '已行', attribution: '并见，因合未定' },
            { path: w.path(w.actor(1), fire, '生'), combination: 'R45-combined', evidence });
    }
    {
        const w = chartWriter(charts, '丁亥|庚戌|甲辰|壬申');
        const evidence = source(w, 'R46', '五、理气@1808', '九月甲木进气，壬水贴身相生，不伤丁火');
        const combination = w.put('R46-formal', 'combination-reading', { state: '形式' },
            { subject: w.pair(0, 3), evidence });
        w.put('R46-development', 'function-reading', { state: '已行', attribution: '未定' },
            { path: w.path(w.actor(3), w.actor(2), '生'), combination, evidence });
    }
    {
        const w = chartWriter(charts, '乙亥|庚辰|戊戌|丁巳');
        const evidence = source(w, 'R46', '二十四、浊气@6002', '若邀庚金生助，贪合忘生，且遥隔无情');
        const wealth = w.put('财', 'source-target', { wording: '财', scope: '财承亥，受者未细分至藏干' }, { evidence });
        const path = w.path(w.actor(1), wealth, '生');
        w.put('R46-development', 'function-reading', { state: '受阻', attribution: '贪合与遥隔并述' },
            { path, combination: 'R45-combined', evidence });
        const context = w.put('R46-distance', 'context-relation', { wording: '遥隔无情' }, { evidence });
        w.put('R46-joint-context', 'intervention', { attribution: '合与遥隔并述，各自作用未分' },
            { cause: ['R45-combined', context], affectedPath: path, evidence });
    }
    {
        const w = chartWriter(charts, '乙亥|庚辰|丙子|庚寅');
        w.put('R45-unbound', 'unbound-reading', { combination: '明断合', transformation: '不化',
            binding: '月庚或时庚' }, { candidates: '乙庚候选', evidence: 'R45-e' });
    }
    {
        const w = chartWriter(charts, '庚申|乙酉|庚戌|庚辰');
        const evidence = source(w, 'R45', '十、形象@3260', '天干乙庚化合，地支申酉戌全，格成从革');
        w.put('R45-unbound', 'unbound-reading', { transformation: '乙庚化合', binding: '三庚未分' },
            { candidates: '乙庚候选', evidence });
        w.put('R45-pattern', 'chart-pattern-reading', { wording: '格成从革', scope: '全造' }, { evidence });
    }
}

export function buildGraph() {
    const charts = {};
    project45(charts);
    project46(charts);
    project32(charts);
    addPriorReadings(charts);
    return { version: 'R47.1', charts };
}

export function links(nodes) {
    return Object.values(nodes).flatMap(n => Object.entries(n.refs).flatMap(([role, targets]) =>
        [targets].flat().map(to => ({ from: n.id, role, to }))));
}

// Return the selected node, both directions of each incident edge, and its immediate neighbours.
export function trace(nodes, id) {
    if (!Object.hasOwn(nodes, id)) throw Error('Unknown node: ' + id);
    const incident = links(nodes).filter(e => e.from === id || e.to === id);
    const ids = new Set(incident.flatMap(e => [e.from, e.to]));
    ids.delete(id);
    return { node: nodes[id], links: incident, neighbours: [...ids].map(key => nodes[key]) };
}

export function pathReadings(nodes) {
    function label(id) {
        const n = nodes[id];
        return n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
    }
    return Object.values(nodes).filter(n => n.kind === 'function-reading').map(n => {
        const p = nodes[n.refs.path], e = nodes[n.refs.evidence];
        const causes = Object.values(nodes).filter(other =>
            other.kind === 'intervention' && other.refs.affectedPath === p.id && other.refs.evidence === e.id);
        return { 路径: label(p.refs.from) + ' → ' + label(p.refs.to), 功能: p.predicate, 判读: n.state,
            归因: n.attribution.span ?? n.attribution, 干预记录: causes.map(c => c.id),
            原句: e.quote, 篇目定位: e.locator, 记录: n.id };
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { charts } = buildGraph();
    const [command = 'list', key, id] = process.argv.slice(2);
    let result;
    if (command === 'list') result = Object.keys(charts);
    else if (command === 'export') result = { version: 'R47.1', charts };
    else if (command === 'show' && Object.hasOwn(charts, key)) result = charts[key];
    else if (command === 'paths' && Object.hasOwn(charts, key)) result = pathReadings(charts[key]);
    else if (command === 'trace' && Object.hasOwn(charts, key)) result = trace(charts[key], id);
    else throw Error('Use list, export, paths <chart>, show <chart>, or trace <chart> <node>');
    console.log(JSON.stringify(result, null, 2));
}
