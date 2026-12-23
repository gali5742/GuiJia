// Read-only retrospective. Nothing from the previous studies is a new holdout.
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build, subjects } from '../receiving-support-r65/graph.mjs';
import { inventory } from '../food-control-r57/screen.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { decisionCounts } from '../decision-metrics.mjs';

const root = new URL('../',import.meta.url);
const folders = new Map(readdirSync(root).filter(x => /-r\d+$/.test(x)).map(x => [+x.slice(-2), x]));
const file = (n,name) => readFileSync(new URL(folders.get(n) + '/' + name,root),'utf8');
function table(n,name) {
    const [header,...lines] = file(n,name).trimEnd().split(/\r?\n/).map(l => l.split('\t'));
    return lines.map((values,i) => {
        if (values.length !== header.length) throw Error(name + ' row ' + (i+2));
        return Object.fromEntries(header.map((key,j) => [key,values[j]]));
    });
}

// Keep the old denominators and join R46 on full path identity, never just chart.
export function paired(n) {
    if (![45,46].includes(n)) throw Error('Expected 45 or 46');
    const key = r => n === 45 ? r.四柱 : [r.四柱,r.施者柱,r.合伴柱,r.受者柱,r.原功能].join('/');
    const labels = new Map(table(n,'adjudication.tsv').map(r => [key(r),r]));
    const all = [];
    for (const r of table(n,'blind.tsv').filter(r => r.分组 === '独立')) {
        const a = labels.get(key(r));
        if (!a) throw Error(key(r));
        if (n === 46 && a.复核分组 !== '独立') continue;
        const actual = n === 45 ? a.原文判读 : a.原功能判读;
        const valid = n === 45 ? ['化金','不化'] : ['已行','未行'];
        const stems = r.四柱.split('|').map(p => p[0]);
        const unique = ['乙','庚'].every(s => stems.filter(t => t === s).length === 1);
        const baseline = n === 46 ? '已行' : unique ? '化金' : '待定';
        const verdict = valid.includes(actual) ? actual : null;
        const grade = p => p === '待定' ? '待定' : p === verdict ? '对' : '错';
        all.push({key:key(r),verdict,baseline,hypothesis:r.预测,
            change:verdict && grade(baseline) + '→' + grade(r.预测),
            pair:a.相合证据,reason:a.归因于合,quote:a.核对短引 ?? a.原文定位短引});
    }
    const counts = method => decisionCounts(all.map(r => ({
        prediction:r[method] === '待定' ? null : r[method],verdict:r.verdict
    })));
    return {baseline:counts('baseline'),hypothesis:counts('hypothesis'),known:all.filter(r => r.verdict)};
}

const normal = chart => chart.replace(/[\s、，,｜|]/gu,'').match(/.{1,2}/gu)?.join('|');
const validChart = /^(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]\|){3}[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/;

// A collision bars automatic reuse. Absence only permits further review.
// Distinct versions in a possible family retain their separate textual claims.
export function exposure(graph) {
    const index = new Map();
    const add = (chart,tag) => {
        if (!validChart.test(chart)) throw Error(tag + ': ' + chart);
        if (!index.has(chart)) index.set(chart,new Set());
        index.get(chart).add(tag);
    };
    const ledger = [];
    for (let n=45;n<=65;n++) {
        const files = n<47 ? ['blind.tsv','adjudication.tsv'] : n===47 ? [] :
            n===49 ? ['screen.tsv','additional-seen.tsv'] : ['seen.tsv'];
        const before = index.size;
        for (const name of files) for (const r of table(n,name)) add(r.四柱,'R'+n+'/'+name);
        ledger.push({n,files,added:index.size-before,total:index.size});
    }
    for (const [chart,nodes] of Object.entries(graph.charts)) {
        for (const e of Object.values(nodes).filter(x => x.kind === 'evidence'))
            add(chart,e.study + '/' + e.id);
        if (!index.has(chart)) add(chart,'图中四柱');
    }
    const priorSize = index.size;
    for (const r of table(66,'quarantine.tsv')) add(r.四柱,'R24@'+r.底稿行);
    return {index,ledger,priorSize};
}

export function check(index,input) {
    const chart = normal(input);
    if (!validChart.test(chart)) throw Error('Invalid four pillars: ' + input);
    const seen = [...(index.get(chart) ?? [])];
    const near = [...index.keys()].filter(k => k !== chart &&
        [...k].filter((s,i) => s !== chart[i]).length === 1);
    return {chart,seen,near,decision:seen.length ? '已见表，不入新验证' : '待核原书、命例及异表来源'};
}

// R59–65 is a separate, fixed window. A repeated chart can supply new claims.
export function overlap() {
    const previous = new Set(), passages = new Set(), result = [];
    for (let n=59;n<=65;n++) {
        const data = JSON.parse(file(n,'readings.json')).filter(r => r.chart);
        const charts = new Set(data.map(r => r.chart));
        const ren = new Set(data.filter(r => r.source === 'ren').map(r => r.locator.split('@').at(-1)));
        result.push({n,charts:charts.size,first:[...charts].filter(k => !previous.has(k)).length,
            passages:ren.size,firstPassages:[...ren].filter(k => !passages.has(k)).length});
        charts.forEach(k => previous.add(k));
        ren.forEach(k => passages.add(k));
    }
    return result;
}

// Post-hoc probes of deliberately strong claims, NOT rules for chart execution.
// Each function sees only the four pillars and the previously bound recipient.
export function probes(chart,position) {
    if (!validChart.test(chart) || !Number.isInteger(position) || position < 0 || position > 3)
        throw Error('Expected a chart and a visible recipient position');
    const pillars = chart.split('|'), stem = pillars[position][0];
    const element = s => Math.floor('甲乙丙丁戊己庚辛壬癸'.indexOf(s)/2);
    const hidden = Object.keys(inventory(chart)).filter(k => k.length===4 && element(k[3]) === element(stem));
    const wood = '甲乙'.includes(stem);
    return {
        一律拒:false, 一律受:true,
        同字: hidden.some(k => k[3] === stem),
        同类: hidden.length > 0,
        多处: hidden.length >= 2,
        本柱: hidden.some(k => k[0] === '年月日时'[position]),
        避寒: wood ? !'亥子丑寅'.includes(pillars[1][1]) : null
    };
}

export function trials(graph) {
    const rows = subjects(graph).filter(r => /^[年月日时][甲乙丙丁戊己庚辛壬癸]$/.test(r.from)).map(r => {
        const position = '年月日时'.indexOf(r.from[0]);
        if (r.from[1] !== r.chart.split('|')[position][0]) throw Error(r.id);
        if (!'甲乙戊'.includes(r.from[1])) throw Error('Review new recipient before grouping: ' + r.id);
        if (!['明受','足以','不能','不受'].includes(r.state)) throw Error(r.state);
        const group = r.from[1] === '戊' ? '跨元素' : position === 2 ? '木日' : '他位木';
        return {id:r.id,chart:r.chart,from:r.from,node:r.node,quote:r.quote,group,
            observed:['明受','足以'].includes(r.state),predictions:probes(r.chart,position)};
    });
    // Different response wording, displayed separately. Never relabel the main set.
    for (const [chart,nodes] of Object.entries(graph.charts)) {
        for (const node of ['R59-R5112-e','R65-R10557-e']) if (nodes[node]) {
            rows.push({id:node,chart,from:'日'+chart[6],node,quote:nodes[node].quote,
                group:'宽读',observed:true,predictions:probes(chart,2)});
        }
    }
    const scores = {};
    for (const group of new Set(rows.map(r => r.group))) {
        const block = rows.filter(r => r.group === group);
        scores[group] = {};
        for (const model of Object.keys(block[0].predictions)) {
            const bins = {受判受:[],拒判拒:[],拒判受:[],受判拒:[],不适用:[]};
            for (const r of block) {
                const p = r.predictions[model];
                bins[p === null ? '不适用' : (r.observed?'受':'拒')+'判'+(p?'受':'拒')].push(r.id);
            }
            scores[group][model] = bins;
        }
    }
    return {rows,scores};
}

// Structure-only sampling plan: each distinct chart contributes once, regardless
// of how many R24 passages share it. No passage content or outcome is scored.
export function design(path) {
    const blocks = scan(path);
    const charts = new Set(blocks.map(r => r.chart)), cells = {};
    for (const c of charts) {
        if (!'甲乙'.includes(c[6]) || !/[亥子]/.test(c)) continue;
        const p = probes(c,2);
        const key = [p.多处,p.本柱,p.避寒].map(Number).join('');
        cells[key] = (cells[key] ?? 0)+1;
    }
    return {blocks:blocks.length,unique:charts.size,cells};
}

export function matrix(graph) {
    const clauses = new Map();
    for (const [domain,groups] of Object.entries({charts:graph.charts,statements:graph.statements})) {
        for (const [k,nodes] of Object.entries(groups)) {
            for (const [id,node] of Object.entries(nodes)) {
                if (!clauses.has(id)) clauses.set(id,[]);
                clauses.get(id).push({domain,k,node});
            }
        }
    }
    return table(66,'synthesis.tsv').map(row => {
        const evidence = row.引证.split(' ').map(ref => {
            const [id,key] = ref.split('@');
            const matches = (clauses.get(id) ?? []).filter(x => !key || x.k === key);
            if (matches.length !== 1) throw Error('Missing or ambiguous ' + ref);
            const {domain,k,node} = matches[0];
            const e = node.kind === 'evidence' ? node : graph[domain][k][node.refs?.evidence];
            if (!e?.quote) throw Error('Missing provenance ' + ref);
            return {key:k,id,node,locator:e.locator,source:e.url,quote:e.quote};
        });
        return {...row,evidence};
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command='summary',key] = process.argv.slice(2);
    const graph = build(), {index,ledger,priorSize} = exposure(graph);
    const commands = {
        summary:() => ({overlap:overlap(),ledger,priorSize,all:index.size}),
        design:() => design(key),
        paired:() => [paired(45),paired(46)],
        trials:() => trials(graph),
        matrix:() => matrix(graph).filter(r => !key || r.专题 === key || r.问题 === key),
        check:() => check(index,key ?? '')
    };
    if (!Object.hasOwn(commands,command)) throw Error('Use summary, paired, trials, matrix [Rnn|问题], check CHART, design TRANSCRIPT');
    console.log(JSON.stringify(commands[command](),null,2));
}
