import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../official-bridge-r62/graph.mjs';
import { form } from './screen.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../multiple-seals-r63/seen.tsv');
const positions = '年月日时';
const voices = { original:'原注',theory:'任铁樵阐微论述',shen:'沈孝瞻原文',xu:'徐乐吾评注',lin:'录文署林注',mixed:'原文栏署名待校' };
function book(r) {
    if (r.source === 'ren') return register.books.ren;
    if (r.source === 'scan') return { work:'滴天髓阐微',voice:'任氏',edition:'任注影印本 SSID-11335994',
        url:'https://upload.wikimedia.org/wikipedia/commons/d/db/SSID-11335994_%E6%BB%B4%E5%A4%A9%E9%AB%93%E9%97%A1%E5%BE%AE.pdf#page=' + r.locator.match(/\d+/)[0] };
    if (r.source === 'fac') return { work:'子平真诠',voice:'沈孝瞻原文',edition:'馆藏影印本 NLC416-11jh010455-35296',
        url:'https://upload.wikimedia.org/wikipedia/commons/f/fe/NLC416-11jh010455-35296_%E5%AD%90%E5%B9%B3%E7%9C%9F%E8%A9%AE.pdf#page=' + r.locator.match(/\d+/)[0] };
    const [part,author] = r.source.split('-');
    const voice = voices[author ?? part];
    if (!voice) throw Error(r.source);
    if (author) return { work:'子平真诠评注',voice,edition:'Taoly 原文栏',
        url:'https://taoly.app/library/bazi/zi-ping-zhen-quan/' + part.slice(1).padStart(3,'0') + '/' };
    return { ...register.books.ren,voice };
}

// Authors and editions keep separate review nodes even for identical charts.
export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R63-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r),study:'R63',group:'既见',
            route:'证据优先',independentEligible:false,file:'../multiple-seals-r63/readings.json',
            source:r.source,locator:r.locator,basis:r.basis,quote:r.claims.map(c => c[6]).join('……') });
        const refs = { evidence };
        if (r.prior) refs.prior = r.prior;
        function bind(name,stage) {
            if (r.chart && /^[年月日时][甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]$/.test(name)) {
                const i = positions.indexOf(name[0]), k = w.pillars[i].indexOf(name[1]);
                if (k < 0) throw Error(id + ': ' + name);
                return w.actor(i,k === 0 ? 'visible-stem' : 'surface-branch');
            }
            return w.put(id + '-' + stage + '-' + name,'source-target',{ wording:name,scope:stage },{ evidence });
        }
        refs.claims = r.claims.map(([stage,a,action,b,state,layer,quote],i) =>
            w.put(id + '-c' + i,'multiple-seals-claim',{ stage,action,state,layer,quote },
                { from:bind(a,stage),to:bind(b,stage),evidence }));
        w.put(id,'multiple-seals-review',{ scope:r.scope },refs);
    }
    return { ...graph,version:'R63.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const name = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'multiple-seals-review')) {
                const { source,locator,basis } = nodes[n.refs.evidence];
                const claims = n.refs.claims.map(k => {
                    const c = nodes[k];
                    return [c.stage,name(nodes[c.refs.from]),c.action,name(nodes[c.refs.to]),c.state,c.layer,c.quote];
                });
                const row = { id:n.id.slice(4),source,locator,scope:n.scope,basis,claims };
                if (domain === 'charts') row.chart = key;
                if (n.refs.prior) row.prior = n.refs.prior;
                result.push(row);
            }
        }
    }
    return result;
}

export function compare(graph) {
    const groups = new Map();
    for (const row of review(graph).filter(r => r.chart)) {
        if (!groups.has(row.chart)) groups.set(row.chart,[]);
        groups.get(row.chart).push(row);
    }
    return [...groups.values()].filter(group => group.length > 1);
}

export const panels = {
    分工:['XS','Z66','XX','XT','FS','Z67','FX','FT','R3720','R5618','R6184'],
    留一:['QG','QW','QL','R7501','F304','NS','NX','NT','LX','LG'],
    不及:['PD','LU','PS','PX','PF','PB','PU','R6276'],
    多位:['R7617','R7643','R7849','F319','R8353','F338','R8401','F339'],
    变期:['R12889','F497','R12955','F499','R5678','R7129'],
    恢复:['R4688','F200','R9135','F366','R5174','F215','R10225','F406','R10245','F407'],
    藏透:['R3410','R4864','R5952','R12255','R12909','R2088','R7869']
};

export function panel(graph,key) {
    if (!Object.hasOwn(panels,key)) throw Error('Unknown panel ' + key);
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return panels[key].map(id => {
        const row = rows.get(id);
        if (!row) throw Error('Missing reading ' + id);
        return row.chart ? { ...row,form:form(row.chart) } : row;
    });
}

// Manually adjudicated contrasts, not an inference from stem counts. Indices
// point to clauses within one reading; the last field records the missing link.
const questions = {
    XS:['制伤','合称',[0],'未分两辛，未说单留一辛的效果'],
    XT:['制伤滋身','合称',[0,1,2,3],'丁运后未分别判月辛与时辛'],
    FS:['制伤护官','同局分工',[0,1,2,3],'未见丁先制伤、失职后丙改任'],
    FT:['护官','分期受力',[0,1,3,4],'假设壬运未给丁接替丙护官的判语'],
    R7501:['生身','他印未断',[0,1,2,3],'未说明时乙在月乙从化后仍生身'],
    R6184:['止水生金卫火','取用受阻',[0,1,2,4],'己未定月时，所需不等于所成'],
    R7643:['甲乙取用','单点一印',[0,1],'甲为忌不决定乙之取舍'],
    R7849:['扶身','护卯',[0,2,3,4],'未说护卯后两乙重新得载或卯代乙扶身'],
    R8353:['保护印位','异位异期',[0,1,2,3,4],'子运护酉与丁亥克辛没有同职移交'],
    R12889:['分辨两印','异期干预',[1,3],'癸运克丁不能沿用到辛运合丙'],
    R12955:['分辨两印','同期干预',[0,1],'合与制不能推成两印全失'],
    R4688:['化杀','恢复未定位',[2,3,4,5,6],'印可化杀，未指原戊、丑或另一印'],
    R9135:['用申','原位再动',[0,1,2,6,7,8,9],'申被冲动，未见庚接替申或辛'],
    F215:['生火','上游仍行',[0,1,2],'卯生火不等于丁接巳之职'],
    F339:['余气辅用','残余支持',[0,1],'未指原职、受者和承接时点'],
    R10245:['保午印','原位获生',[0,1,2],'足以破非已灭，寅是支持者'],
    PX:['生身','仍生未定位',[0,1],'未指子、癸先后各自供给'],
    PF:['时印救应','有救不解',[0,1],'时位在后不自动补救'],
    NS:['生癸','原路否定',[0,1],'未点酉是否另生癸']
};

export function contrasts(graph,key) {
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return Object.entries(questions).filter(([id]) => !key || key === id).map(([id,q]) => {
        const [task,finding,indices,gap] = q;
        const row = rows.get(id);
        const evidence = indices.map(i => {
            const claim = row.claims[i];
            if (!claim) throw Error('Unknown clause ' + id + '/' + i);
            return { node:'R63-' + id + '-c' + i,claim };
        });
        return { id,chart:row.chart,source:row.source,locator:row.locator,task,finding,gap,evidence };
    });
}

// A slot contains source claims, never a boolean. Do not join adjacent rows,
// even if the chart matches. A quoted denial and an empty slot differ.
export const channels = ['合称','分工','取用','作用','干预','受损','局部','支持','变期','假设'];
export function paths(graph,key) {
    const result = [];
    for (const r of review(graph)) {
        if (key && r.id !== key && r.chart !== key) continue;
        const stages = new Map();
        for (const [i,c] of r.claims.entries()) {
            const [stage,from,action,to,state,layer,quote] = c;
            if (!stages.has(stage)) {
                const slots = Object.fromEntries([...channels,'其他'].map(k => [k,[]]));
                const row = { id:r.id,chart:r.chart,source:r.source,locator:r.locator,stage,slots };
                stages.set(stage,row);
                result.push(row);
            }
            const slot = channels.includes(layer) ? layer : '其他';
            stages.get(stage).slots[slot].push({ node:'R63-' + r.id + '-c' + i,
                from,action,to,state,layer,quote });
        }
    }
    return result;
}

export function inventoryPanel(graph) {
    const all = paths(graph);
    return seen.filter(s => s.入口.includes('透')).map(s => ({
        id:s.记录,chart:s.四柱,screen:s.入口,form:form(s.四柱),stages:all.filter(r => r.id === s.记录)
    }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [command = 'review',key,id] = process.argv.slice(2);
    const graph = build();
    let result;
    if (command === 'review') result = review(graph).filter(r => !key || [r.id,r.chart].includes(key));
    else if (command === 'compare') result = compare(graph).filter(g => !key || g[0].chart === key);
    else if (command === 'panel') result = key ? panel(graph,key) : panels;
    else if (command === 'paths') result = paths(graph,key);
    else if (command === 'contrasts') result = contrasts(graph,key);
    else if (command === 'inventory') result = inventoryPanel(graph).filter(r => !key || r.screen.split('+').includes(key));
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], compare [CHART], panel [NAME], paths [ID_OR_CHART], contrasts [ID], inventory [两透同字|两透正偏|三透同字|三透正偏], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
