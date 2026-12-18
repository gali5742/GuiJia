import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as priorBuild, reviews } from '../combinations-clashes-r53/graph.mjs';
import { shapes } from './screen.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../multiple-remedies-r54/seen.tsv');
const positions = '年月日时';

function book(r) {
    if (r.source === 'ren') return register.books.ren;
    if (r.source === 'sm') return { work:'三命通會',voice:'万民英',edition:'四庫全書本卷五电子录文',
        url:'https://zh.wikisource.org/zh/三命通會_(四庫全書本)/卷05' };
    const page = { 5:4,9:9,20:19 }[r.locator.match(/^第(\d+)章/)[1]];
    if (!page || !['shen','xu'].includes(r.source)) throw Error(r.locator);
    return { work:'子平真诠评注',voice:r.source === 'shen' ? '沈孝瞻原文' : '徐乐吾评注',
        edition:'简体电子录文，按页面段号',url:'https://getziwei.com/library/ziping-zhenquan/' + page };
}

export function build() {
    const graph = priorBuild();
    for (const r of readings) {
        const id = 'R54-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r), study:'R54', group:'既见',
            route:'证据优先',independentEligible:false,file:'../multiple-remedies-r54/readings.json',
            source:r.source,locator:r.locator,quote:r.quotes.join('……'),basis:r.basis });
        const refs = { evidence };
        if (r.prior) refs.prior = r.prior;
        // These are named participants in a reading, not automatically paired subjects and objects.
        refs.claims = r.claims.map(([stage,wording,state,...names],j) => {
            const members = names.map(name => {
                const i = positions.indexOf(name[0]);
                const k = w.pillars?.[i]?.indexOf(name[1]) ?? -1;
                if (name.length !== 2 || k < 0) throw Error(id + ': invalid participant ' + name);
                return w.actor(i,k === 0 ? 'visible-stem' : 'surface-branch');
            });
            return w.put(id + '-' + j,'context-claim',{ stage,wording,state },{ members,evidence });
        });
        w.put(id,'remedy-review',{ topic:r.topic,target:r.target,outcome:r.outcome },refs);
    }
    return { ...graph,version:'R54.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            for (const n of Object.values(nodes).filter(x => x.kind === 'remedy-review')) {
                const { source,locator,quote,basis } = nodes[n.refs.evidence];
                const claims = n.refs.claims.map(id => {
                    const c = nodes[id];
                    const names = c.refs.members.map(m => positions[nodes[m].index] + nodes[m].symbol);
                    return [c.stage,c.wording,c.state,...names];
                });
                const row = { id:n.id.slice(4),source,locator,quotes:quote.split('……'),topic:n.topic,
                    target:n.target,claims,outcome:n.outcome,basis };
                if (domain === 'charts') row.chart = key;
                if (n.refs.prior) row.prior = n.refs.prior;
                result.push(row);
            }
        }
    }
    return result;
}

const same = (a,b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

// Join to the R53 link in its recorded direction. Never count a clash resolving a meeting as the reverse.
export function candidates(graph) {
    return reviews(graph).flatMap(r => shapes(r.chart).filter(s => s.groups.length >= 2).map(s => {
        const groups = s.groups.map(([form,...members]) => {
            const claims = r.links.flatMap(([from,word,to]) => {
                const cause = r[from], target = r[to];
                if (!['可解','解'].includes(word) || target[0] !== '冲' || !same(target.slice(2),s.pair)
                    || !same(cause.slice(2),members) || !['合','会','半会'].includes(cause[0])) return [];
                return [word];
            });
            return { form,members,claims };
        });
        return { id:r.id,chart:r.chart,pair:s.pair,groups };
    }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = review(graph).filter(r => !key || [r.id,r.chart,r.topic].includes(key));
    else if (command === 'candidates') result = candidates(graph).filter(r => !key || r.id === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART_OR_TOPIC], candidates [R53_ID], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
