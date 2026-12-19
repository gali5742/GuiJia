import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../multiple-remedies-r54/graph.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../period-transitions-r55/seen.tsv');
const positions = '年月日时';
const pillar = /^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/;
const sourceBook = source => {
    if (source === 'ren') return { ...register.books.ren,voice:'任铁樵阐微，命例或论说' };
    if (['wei','weiTheory'].includes(source)) return { work:'千里命稿',voice:'韦千里',
        edition:'算准网电子录文',url:'https://www.suanzhun.net/dianji/qianliminggao/' +
            (source === 'wei' ? '248' : '222') + '.html' };
    if (!['shen','xu'].includes(source)) throw Error('Unknown source');
    return { work:'子平真诠评注',voice:source === 'shen' ? '沈孝瞻原文' : '徐乐吾评注',
        edition:'简体电子录文，按页面段号',url:'https://getziwei.com/library/ziping-zhenquan/24' };
};

export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R55-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...sourceBook(r.source),study:'R55',group:'既见',
            route:'证据优先',independentEligible:false,file:'../period-transitions-r55/readings.json',
            source:r.source,locator:r.locator,basis:r.basis,quote:r.obs.map(o => o[4]).join('……') });
        const refs = { evidence };
        if (r.prior) refs.prior = r.prior;
        // Periods are local to one reading. A missing parent stays absent.
        function period(layer,label,parent) {
            if (!label) return;
            const key = (parent ?? id) + '-' + layer + label;
            return w.put(key,'period-context',{ layer,label },parent ? { parent,evidence } : { evidence });
        }
        refs.observations = r.obs.map(([luck,year,level,wording,quote,...names],i) => {
            const run = period('运',luck);
            const annual = period('岁',year,run);
            const context = annual ?? run;
            const members = names.map(name => {
                const [layer,symbol] = name;
                if (name.length !== 2) throw Error(name);
                if (layer === '运' || layer === '岁') {
                    const scope = layer === '运' ? run : annual;
                    const label = layer === '运' ? luck : year;
                    if (!scope || !(pillar.test(label) || label.length === 1) || !label.includes(symbol))
                        throw Error(id + ': ambiguous period actor ' + name);
                    return w.put(scope + '-' + symbol,'period-participant',{ layer,symbol },{ context:scope });
                }
                const j = positions.indexOf(layer);
                const k = w.pillars?.[j]?.indexOf(symbol) ?? -1;
                if (k < 0) throw Error(id + ': invalid natal participant ' + name);
                return w.actor(j,k === 0 ? 'visible-stem' : 'surface-branch');
            });
            const refs = { evidence,members };
            if (context) refs.context = context;
            return w.put(id + '-' + i,'period-observation',{ level,wording,quote },refs);
        });
        if (r.paths) refs.paths = r.paths.map(([i,predicate,confidence]) => {
            const observation = refs.observations[i];
            const [, ,level,,,from,to,...extra] = r.obs[i];
            if (level !== '作用' || !to || from === to || extra.length ||
                !['明指','据位'].includes(confidence)) throw Error(id + ': invalid path binding');
            const nodes = graph.charts[r.chart];
            const [a,b] = nodes[observation].refs.members;
            return w.put(id + '-path-' + i,'period-path',{ confidence },
                { observation,path:w.path(a,b,predicate),evidence });
        });
        w.put(id,'period-review',{ topic:r.topic },refs);
    }
    return { ...graph,version:'R55.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            for (const n of Object.values(nodes).filter(x => x.kind === 'period-review')) {
                const { source,locator,basis } = nodes[n.refs.evidence];
                const obs = n.refs.observations.map(id => {
                    const o = nodes[id], context = nodes[o.refs.context];
                    const annual = context?.layer === '岁' ? context : null;
                    const run = annual ? nodes[annual.refs.parent] : context;
                    const members = o.refs.members.map(k => {
                        const m = nodes[k];
                        return (m.layer ?? positions[m.index]) + m.symbol;
                    });
                    return [run?.label ?? '',annual?.label ?? '',o.level,o.wording,o.quote,...members];
                });
                const row = { id:n.id.slice(4),source,locator,topic:n.topic,basis,obs };
                if (domain === 'charts') row.chart = key;
                if (n.refs.prior) row.prior = n.refs.prior;
                if (n.refs.paths) row.paths = n.refs.paths.map(key => {
                    const p = nodes[key];
                    return [n.refs.observations.indexOf(p.refs.observation),nodes[p.refs.path].predicate,p.confidence];
                });
                result.push(row);
            }
        }
    }
    return result;
}

// Retrieval of comparable passages only. Even two named years need not have the same target.
export function comparisons(graph) {
    return review(graph).flatMap(r => {
        const events = r.obs.filter(([,year,level]) => pillar.test(year) && level !== '预断');
        const years = [...new Set(events.map(o => o[1]))];
        if (years.length < 2) return [];
        const groups = years.map(year => {
            const rows = events.filter(o => o[1] === year);
            return { year, periods:[...new Set(rows.map(o => o[0]))], levels:[...new Set(rows.map(o => o[2]))] };
        });
        const luck = groups[0].periods[0];
        const shared = (pillar.test(luck) || /^[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]$/.test(luck))
            && groups.every(g => g.periods.length === 1 && g.periods[0] === luck);
        return [{ id:r.id,chart:r.chart,groups,sharedLabel:shared ? luck : null,basis:r.basis }];
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = review(graph).filter(r => !key || [r.id,r.chart,r.topic].includes(key));
    else if (command === 'years') result = comparisons(graph);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART_OR_TOPIC], years, trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
