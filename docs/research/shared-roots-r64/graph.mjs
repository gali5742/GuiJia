import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../multiple-seals-r63/graph.mjs';
import { candidates } from './screen.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../shared-roots-r64/seen.tsv');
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
        const id = 'R64-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r),study:'R64',group:'既见',
            route:'证据优先',independentEligible:false,file:'../shared-roots-r64/readings.json',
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
            w.put(id + '-c' + i,'shared-roots-claim',{ stage,action,state,layer,quote },
                { from:bind(a,stage),to:bind(b,stage),evidence }));
        w.put(id,'shared-roots-review',{ scope:r.scope },refs);
    }
    return { ...graph,version:'R64.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const name = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'shared-roots-review')) {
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
    生地与来源:['R10141','R5618','R12441','R10427','R10101','R10121','R10081'],
    未明指根:['R2028','R2088','R3026','R3240','R4034','R5882','R7077','R7481','R7909','R9295','R12889'],
    单处候选:['R1728','R3720','R4414','R5740','R7149','R7501','R7889','R10833','R12235','R12415','R12955'],
    余气与坏印:['R8401','F339','PF','PB','PU'],
    共同指支:['R12783','F494','R6256','F252','HS','QS','R6164'],
    多印:['R3720','F152','R5678','R5932','R8281','BS','BX','R1728','R5740','R7617'],
    对象:['R3134','R9925','R9905','R4174','R5902','R6184','R7643','R9135','R9945','R10879','R12235'],
    异字:['R3558','R11703','R12149','R6506','R6526','F263','R6606'],
    仍通:['R4968','F209','R4992','F210','R5278'],
    四正:['R1656','LZ','PZ','R4648','SXW'],
    失根:['CY','CZ','R2428','F99','R3868','R5032','R5194','R8641','R8661','R9515'],
    复根:['R7849','R7501','R7869','R2672','R4688','R2220','R6396'],
    根义:['Z22','Z23','SS','SX','CT','YY','YW']
};

export function panel(graph,key) {
    if (!Object.hasOwn(panels,key)) throw Error('Unknown panel ' + key);
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return panels[key].map(id => {
        const row = rows.get(id);
        if (!row) throw Error('Missing reading ' + id);
        return row.chart ? { ...row,index:candidates(row.chart) } : row;
    });
}

// The question and gap are editorial. Clause IDs refer to a single account.
const questions = {
    R10141:['三壬同依','申为壬生地',[0,1,2],'原文有生地、拱水及不纳，未逐一判两子与一申的分配'],
    R3720:['两癸共根','一处藏癸',[0,1],'未明指辰及两癸各自所依'],
    R8281:['壬癸共根','合称通根制火',[0,1],'未逐配辰亥，未定共用或分用'],
    R5678:['两乙共根','并透根深',[0,1,2],'未分两未与辰，己运无根说土'],
    BS:['两壬共根','双申印深',[0],'不能合并年申与时申'],
    R12783:['共同指支','两煞通辰',[0],'未排除别根，非印例'],
    R6256:['共同受损','木火赖未',[2,3],'同支异藏，伤未判尽'],
    R3558:['同字必要','癸通亥',[0],'不得外推任意同五行皆通'],
    R7849:['两乙复根','不载后卫卯',[1,2,3,4,5,6],'未言辰复、卯重新载乙或两乙复职'],
    R2672:['寅根复立','拔后得生及去财',[0,1,2,3,6],'后有三冲不补中间复根'],
    R4688:['印根恢复','印可化杀',[0,1,2,3,4],'未定位哪一印、哪一根先失后复'],
    R7869:['又通','土重后又通',[0,1,2],'先失未证，未点旧位'],
    R6396:['运中生根','戌未异运',[1,2,3],'克去丙不等于戌根拔，未见原位复立'],
    R6606:['得地','乙无根后官得地',[0,1],'未明说回到辰'],
    R4968:['仍得根','壬癸分判',[0,1,2,3],'无先失事件'],
    R4992:['壬癸同受','癸绝壬通',[0,1,2,3],'无金滋助不能注销壬根'],
    R5278:['失根','冲动兼制',[1,2],'未见两辰全拔'],
    PZ:['两路受损','官不生与印根破',[0,1,2],'两冲并见，未分各自充分性'],
    LZ:['留根','不生、不破与仍通并存',[0,1,2,3],'官煞例未判根先拔']
};

export function contrasts(graph,key) {
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return Object.entries(questions).filter(([id]) => !key || key === id).map(([id,q]) => {
        const [task,finding,indices,gap] = q;
        const row = rows.get(id);
        const evidence = indices.map(i => {
            const claim = row.claims[i];
            if (!claim) throw Error('Unknown clause ' + id + '/' + i);
            return { node:'R64-' + id + '-c' + i,claim };
        });
        return { id,chart:row.chart,source:row.source,locator:row.locator,task,finding,gap,evidence };
    });
}

// A slot contains source claims, never a boolean. Do not join adjacent rows,
// even if the chart matches. A quoted denial and an empty slot differ.
export const channels = ['形位','根证','干预','根损','支持','作用','结果'];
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
            stages.get(stage).slots[slot].push({ node:'R64-' + r.id + '-c' + i,
                from,action,to,state,layer,quote });
        }
    }
    return result;
}

// Classification of the 18 multi-seal passages containing 根. A scope label
// concerns the quoted wording, not a prediction about other stems.
const scopes = {
    印组通根或根深:['R5678','R5932','R8281'],
    承接存疑:['R3720'],
    不载:['R7849'],
    运中土又通:['R7869'],
    托根未逐指:['R9905'],
    另有所指:['R3134','R4174','R5740','R5902','R6184','R7643','R9135','R9925','R9945','R10879','R12235']
};
export function inventoryPanel(graph) {
    const all = paths(graph);
    return seen.filter(s => s.入口.includes('多印')).map(s => {
        const id = 'R' + s.定位;
        const focus = Object.keys(scopes).find(k => scopes[k].includes(id)) ?? '无根字';
        return { id,chart:s.四柱,focus,prior:'R63-' + id,index:candidates(s.四柱),
            stages:all.filter(r => r.id === id) };
    });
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
    else if (command === 'inventory') result = inventoryPanel(graph).filter(r => !key || r.index.tag === key || r.focus === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], compare [CHART], panel [NAME], paths [ID_OR_CHART], contrasts [ID], inventory [两透同字|两透正偏|三透同字|三透正偏|FOCUS], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
