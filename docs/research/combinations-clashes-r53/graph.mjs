import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { clashGraph, oppositions } from '../clash-paths-r52/graph.mjs';

const folder = '../combinations-clashes-r53/';
export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table(folder + 'seen.tsv');
const positions = '年月日时';
const common = { study: 'R53', group: '既见', route: '证据优先', independentEligible: false };
const book = { work: '子平真诠评注', original: '沈孝瞻《子平真诠》', voice: '徐乐吾评注',
    edition: '简体电子录文，按页面段号', url: 'https://getziwei.com/library/ziping-zhenquan/6',
    parallel: 'https://simplelits.com/books/classical/classical-08669-子平真诠评注/10' };
const statements = [
    ['double','沈氏原文',7,'68','一合而一刑','二卯合一余一，不能绑定同一卯。'],
    ['return','沈氏原文',7,'80–82','卯复刑子','戌另会的设例，与子复冲午同段，不补四柱。'],
    ['weak','沈氏原文',25,'100–101','则冲无力','冲无力与不冲分开。'],
    ['count','沈氏原文',25,'106','两申并而不冲一寅','运再逢寅引起两冲的设例。'],
    ['dispute','徐乐吾评注',25,'107–109','未可尽信','徐注质疑两申一寅必不冲，以气不专解释。'],
    ['product','徐乐吾评注',9,'论用神成败救应','反生寅木','子申合化水后生寅，产物作用与原申功能分开。']
];

export function build() {
    const graph = clashGraph();
    for (const [key,voice,chapter,section,quote,basis] of statements) {
        const id = 'R53-' + key;
        const w = relationWriter(graph.statements[id] = {},id);
        w.put(id,'evidence',{ ...common,work: book.work,edition: book.edition,
            file: folder + 'graph.mjs',voice,locator: '第' + chapter + '章 ' + section,
            url: 'https://getziwei.com/library/ziping-zhenquan/' + ({7:6,9:9,25:24})[chapter],quote,basis });
    }
    for (const r of readings) {
        const w = chartWriter(graph.charts,r.chart);
        const id = 'R53-' + r.id;
        const evidence = w.put(id + '-e','evidence',{ ...common,...(r.source === 'xu' ? book : register.books.ren),
            file: folder + 'readings.json',locator: r.locator,quote: r.quotes.join('……'),basis: r.basis });
        const refs = { evidence };
        if (r.prior) refs.prior = r.prior;
        function endpoint(name,slot) {
            const i = positions.indexOf(name[0]);
            if (i >= 0) {
                if (w.pillars[i][1] !== name[1]) throw Error(id + ': branch mismatch ' + name);
                const branch = w.actor(i,'surface-branch');
                if (name.length === 2) return branch;
                if (!/^..藏[甲乙丙丁戊己庚辛壬癸]$/.test(name)) throw Error(id + ': invalid endpoint ' + name);
                return w.put(id + '-' + name,'source-target',{ wording: name,scope: '藏干' },{ branch,evidence });
            }
            if (name.endsWith('未定位')) {
                // Keep each mention separate, even if the two candidate sets coincide.
                const candidates = w.pillars.flatMap((p,j) => p[1] === name[0] ? [w.actor(j,'surface-branch')] : []);
                if (candidates.length < 2) throw Error(id + ': expected multiple matches');
                return w.put(id + '-' + slot + '-' + name,'source-target',
                    { wording: name,scope: '同字待定' },{ candidates,evidence });
            }
            return w.put(id + '-' + name,'source-target',{ wording: name,scope: r.stage },{ evidence });
        }
        for (const slot of ['focus','partner','trigger']) {
            if (!r[slot]) continue;
            const [wording,state,...names] = r[slot];
            const members = names.map(name => endpoint(name,slot));
            const relation = { members,evidence };
            if (wording === '冲' && members.every(m => /^b[0-3]$/.test(m))) {
                const pair = oppositions(r.chart).find(p => p.every(name => names.includes(name)));
                if (!pair) throw Error(id + ': unexpected opposition');
                const ordered = pair.map(name => endpoint(name,slot));
                relation.form = w.put('R52-form-' + ordered.join('-'),'formal-opposition',{}, { members: ordered });
            }
            refs[slot] = w.put(id + '-' + slot,'context-relation',{ wording,state,stage: r.stage },relation);
        }
        refs.links = r.links.map(([source,wording,target],i) => {
            if (!refs[source] || !refs[target] || source === target) throw Error(id + ': invalid reference');
            return w.put(id + '-link-' + i,'relation-intervention',{ wording },
                { cause: refs[source],affectedRelation: refs[target],evidence });
        });
        if (r.path) {
            const [a,p,b,state] = r.path;
            const path = w.path(endpoint(a,'from'),endpoint(b,'to'),p);
            refs.function = w.put(id + '-function','function-reading',
                { state,stage: r.stage,attribution: r.basis },{ path,evidence });
        }
        w.put(id,'relation-review',{ stage: r.stage },refs);
    }
    return { ...graph,version: 'R53.1' };
}

export function reviews(graph) {
    const result = [];
    for (const [chart,nodes] of Object.entries(graph.charts)) {
        const label = key => {
            const n = nodes[key];
            return n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
        };
        for (const n of Object.values(nodes).filter(n => n.kind === 'relation-review')) {
            const { id,stage,refs } = n, e = nodes[refs.evidence];
            const row = { id,chart,stage,voice: e.voice,locator: e.locator,quote: e.quote,basis: e.basis };
            const roles = {};
            for (const slot of ['focus','partner','trigger']) {
                if (!refs[slot]) continue;
                const rel = nodes[refs[slot]];
                row[slot] = [rel.wording,rel.state,...rel.refs.members.map(label)];
                roles[rel.id] = slot;
            }
            row.links = refs.links.map(key => {
                const link = nodes[key];
                return [roles[link.refs.cause],link.wording,roles[link.refs.affectedRelation]];
            });
            if (refs.function) {
                const f = nodes[refs.function], p = nodes[f.refs.path];
                row.path = [label(p.refs.from),p.predicate,label(p.refs.to),f.state];
            }
            if (refs.prior) row.prior = refs.prior;
            result.push(row);
        }
    }
    return result;
}

// Query only attested links. Never infer an earlier cessation or a restored function.
export function returns(graph) {
    const result = [];
    for (const [chart,nodes] of Object.entries(graph.charts)) {
        for (const n of Object.values(nodes).filter(n => n.kind === 'relation-review')) {
            const links = n.refs.links.map(id => nodes[id]);
            const rise = links.find(l => l.wording === '复引');
            if (!rise) continue;
            const possible = links.find(l => l.wording === '可解' &&
                l.refs.affectedRelation === rise.refs.affectedRelation);
            const members = id => nodes[id].refs.members;
            const target = members(rise.refs.affectedRelation), cause = members(rise.refs.cause);
            const relief = possible ? members(possible.refs.cause) : null;
            if (![...target,...cause,...(relief ?? [])].every(k => nodes[k].kind === 'participant')) continue;
            const label = key => positions[nodes[key].index] + nodes[key].symbol;
            result.push({ chart,id: n.id,target: target.map(label),relief: relief?.map(label) ?? null,
                cause: cause.map(label),sharedWithTarget: relief?.filter(a => target.includes(a)).map(label) ?? [],
                sharedWithCause: relief?.filter(a => cause.includes(a)).map(label) ?? [],
                locator: nodes[n.refs.evidence].locator });
        }
    }
    return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = reviews(graph).filter(r => !key || r.chart === key || r.id === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'returns') result = returns(graph);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], returns, trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
