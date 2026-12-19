import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../period-transitions-r55/graph.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../counter-intervention-r56/seen.tsv');
const positions = '年月日时';
const voices = { shen:'沈孝瞻原文',xu:'徐乐吾评注',lin:'录文署林注' };
function source(book) {
    if (book === 'ren') return register.books.ren;
    if (book === 'wei-wei') return { work:'千里命稿',voice:'韦千里',edition:'算准网电子录文',
        url:'https://www.suanzhun.net/dianji/qianliminggao/222.html' };
    if (book === 'yt-shen') return { work:'命理探原',voice:'袁树珊引沈孝瞻',edition:'观数卷下电子录文',
        url:'https://hexa.gavin.pub/mingli/tanyuan/88' };
    const [key,voice] = book.split('-');
    const page = { x9:9,x20:19,x25:24,x40:39 }[key];
    if (!voices[voice] || (!page && key !== 'x39a')) throw Error(book);
    return { work:'子平真诠评注',voice:voices[voice],edition:page ? '简体电子录文' : 'Taoly 原文栏',
        url:page ? 'https://getziwei.com/library/ziping-zhenquan/' + page :
            'https://taoly.app/library/bazi/zi-ping-zhen-quan/041/' };
}

// A comparison connects statements. It never changes the state of the compared path.
export function validateLink(a,role,b) {
    const x = a.refs, y = b.refs;
    if (a.id === b.id || x.evidence !== y.evidence) throw Error('Mixed or identical claims');
    const valid = {
        制干预者:x.to === y.from, 助干预者:x.to === y.from, 阻施者:x.to === y.from,
        护受者:x.to === y.to, 直取受者:x.to === y.to,
        同路对读:x.from === y.from && x.to === y.to && a.predicate === b.predicate,
        另路:x.from !== y.from || x.to !== y.to || a.predicate !== b.predicate
    };
    if (!Object.hasOwn(valid,role) || !valid[role]) throw Error('Mismatched link ' + role);
}

export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R56-' + r.id;
        const nodes = r.chart ? graph.charts[r.chart] ??= {} : graph.statements[id] = {};
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(nodes,id);
        const evidence = w.put(id + '-e','evidence',{ ...source(r.book),study:'R56',group:'既见',
            route:'证据优先',independentEligible:false,file:'../counter-intervention-r56/readings.json',
            book:r.book,locator:r.locator,quote:r.claims.map(c => c[5]).join('……'),basis:r.basis });
        const refs = { evidence };
        if (r.prior) refs.prior = r.prior;
        // Non-natal designations stay source-local, including generic objects and collective agents.
        function endpoint(name,stage) {
            if (r.chart && /^[年月日时][甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]$/.test(name)) {
                const j = positions.indexOf(name[0]), k = w.pillars[j].indexOf(name[1]);
                if (k < 0) throw Error(id + ': invalid participant ' + name);
                return w.actor(j,k === 0 ? 'visible-stem' : 'surface-branch');
            }
            const scope = /^[运岁]/.test(name) ? stage : '本条';
            return w.put(id + '-name-' + scope + '-' + name,'source-target',{ wording:name,scope },{ evidence });
        }
        refs.claims = r.claims.map(([stage,a,predicate,b,state,quote],i) =>
            w.put(id + '-c' + i,'counter-claim',{ stage,predicate,state,quote },
                { from:endpoint(a,stage),to:endpoint(b,stage),evidence }));
        refs.links = r.links.map(([i,role,j],k) => {
            const first = refs.claims[i], second = refs.claims[j];
            validateLink(nodes[first],role,nodes[second]);
            return w.put(id + '-l' + k,'claim-comparison',{ role },{ first,second,evidence });
        });
        w.put(id,'counter-review',{ scope:r.scope,focus:r.focus,result:r.result },refs);
    }
    return { ...graph,version:'R56.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const label = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'counter-review')) {
                const { book,locator,basis } = nodes[n.refs.evidence];
                const claims = n.refs.claims.map(k => {
                    const c = nodes[k];
                    return [c.stage,label(nodes[c.refs.from]),c.predicate,label(nodes[c.refs.to]),c.state,c.quote];
                });
                const links = n.refs.links.map(k => {
                    const l = nodes[k];
                    return [n.refs.claims.indexOf(l.refs.first),l.role,n.refs.claims.indexOf(l.refs.second)];
                });
                const row = { id:n.id.slice(4),book,locator,scope:n.scope,focus:n.focus,result:n.result,basis,claims,links };
                if (domain === 'charts') row.chart = key;
                if (n.refs.prior) row.prior = n.refs.prior;
                result.push(row);
            }
        }
    }
    return result;
}

// Include attempted but unsuccessful restraints. The role describes the target, not success.
export function interventions(graph) {
    return review(graph).flatMap(r => r.links.filter(([,role]) => ['制干预者','助干预者'].includes(role))
        .map(([i,role,j]) => ({ id:r.id,scope:r.scope,locator:r.locator,role,
            intervention:r.claims[j],response:r.claims[i],focus:r.focus,result:r.result,basis:r.basis })));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = review(graph).filter(r => !key || [r.id,r.chart,r.result].includes(key));
    else if (command === 'interventions') result = interventions(graph).filter(r => !key || [r.role,r.id].includes(key));
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART_OR_RESULT], interventions [ROLE_OR_ID], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
