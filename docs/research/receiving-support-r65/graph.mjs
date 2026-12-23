import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chartWriter, relationWriter, table, trace } from '../relation-evidence-r47/graph.mjs';
import { register } from '../intervention-evidence-r48/graph.mjs';
import { build as previous } from '../shared-roots-r64/graph.mjs';

export const readings = JSON.parse(readFileSync(new URL('readings.json',import.meta.url),'utf8'));
export const seen = table('../receiving-support-r65/seen.tsv');
const positions = '年月日时';
function book(r) {
    if (r.source === 'ren') return register.books.ren;
    if (r.source === 'scan') return { work:'滴天髓阐微',voice:'任氏',edition:'任注影印本 SSID-11335994',
        url:'https://upload.wikimedia.org/wikipedia/commons/d/db/SSID-11335994_%E6%BB%B4%E5%A4%A9%E9%AB%93%E9%97%A1%E5%BE%AE.pdf#page=' + r.locator.match(/\d+/)[0] };
    if (r.source === 'qiong') return { work:'穷通宝鉴',voice:'通行录文',edition:'维基文库繁体显示',
        url:'https://zh.wikisource.org/zh-hant/%E7%A9%B7%E9%80%9A%E5%AE%9D%E9%89%B4' };
    if (r.source === 'article' || r.source === 'note')
        return { ...register.books.ren,voice:r.source === 'note' ? '原注' : '任氏论述' };
    throw Error(r.source);
}

// Authors and editions keep separate review nodes even for identical charts.
export function build() {
    const graph = previous();
    for (const r of readings) {
        const id = 'R65-' + r.id;
        const w = r.chart ? chartWriter(graph.charts,r.chart) : relationWriter(graph.statements[id] = {},id);
        const evidence = w.put(id + '-e','evidence',{ ...book(r),study:'R65',group:'既见',
            route:'证据优先',independentEligible:false,file:'../receiving-support-r65/readings.json',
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
            w.put(id + '-c' + i,'reception-claim',{ stage,action,state,layer,quote },
                { from:bind(a,stage),to:bind(b,stage),evidence }));
        w.put(id,'reception-review',{ scope:r.scope },refs);
    }
    return { ...graph,version:'R65.1' };
}

export function review(graph) {
    const result = [];
    for (const domain of ['charts','statements']) {
        for (const [key,nodes] of Object.entries(graph[domain])) {
            const name = n => n.kind === 'participant' ? positions[n.index] + n.symbol : n.wording;
            for (const n of Object.values(nodes).filter(v => v.kind === 'reception-review')) {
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
    清浊:['C','FC1','FC2','R3962','R10377','R9625','R4688'],
    止水:['B','FB','R9905','R9925','R3134','R2606','N','O'],
    日主:['R9625','F386','R10141','F403','R11819','FP','R11839','FN','R12375','F481'],
    他位:['R5154','R8493','R8741','R10905','F431A','R10925','F431B','R11063','R12743','F493','R12935','R13035','F501'],
    未定位:['R6346','F256','R11083'],
    条件:['J','G','M','A','W','T','FT','DH','FD','Q1','Q2','Q3','R3482','R3720','R10557','R9965','R11885'],
    生身:['R2928','R4034','R4556','R4648','R4668','R8185','R9023','R10647','R12235','R12315','R12521'],
    扶身:['R4740','R4906','R7461','R11537','R12355','R12567'],
    失路:['R6042','R6526','R7501','R7849','R8701','R8761','R12215'],
    后运:['R3430','R4926','R5298','R6022','R6346','R10081','R10165','R10205','R10357','R12889'],
    木日金水支:seen.filter(s => s.入口.includes('木日金水支')).map(s => s.记录)
};

export function panel(graph,key) {
    if (!Object.hasOwn(panels,key)) throw Error('Unknown panel ' + key);
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return panels[key].map(id => {
        const row = rows.get(id);
        if (!row) throw Error('Missing reading ' + id);
        return row;
    });
}

// Manual follow-up of possible restoration passages. No cross-chart or
// cross-version joins. A counterfactual cannot stand for a later event.
const questions = {
    B:['条件复受','设例两侧俱全',[0,1,2,3,4,5],'没有同造运序，末句还切换为官水印木'],
    DH:['解冻','受者切换',[0,1,2,3],'后来得生的是金，未说木纳水'],
    R10141:['日甲纳水','后运助子',[0,3,4,5,6],'未指原水重新被日甲承接'],
    R9625:['日甲受水','岁运另论克生',[1,2,3,5],'后段克木生土与甲复受水无对应句'],
    R11839:['日乙受水','先去后又遇',[2,4,5,6],'己亥未称复受，水无归不可充作复受'],
    R12375:['日戊纳火','底稿运字损坏',[1,2],'底稿只取去午，不猜阶段'],
    F481:['日戊纳火','去印',[0,1,2,3,4],'原火被冲去、冲尽，后段另论金生水'],
    R6346:['乙承原水','运中有纳',[0,1,2,3,4],'冲奔未必先拒，纳者及其气的范围未点明'],
    R11083:['木纳水','设想木运',[0,2,3],'无处与不能纳分开，未实行该木运'],
    R4688:['日辛受生','印可化杀',[0,1,2,3],'既未先判辛拒受，亦未明指复受'],
    R12889:['木再获生','换源且非日主',[0,1],'原亥与运癸分属不同参与者'],
    R3430:['丙受生','运木化杀',[0,1,2],'原局孤弱没有拒受判语'],
    R6022:['丙受生','运木生扶',[0,1,2],'前段泄晦并未明断日丙不受'],
    R5298:['壬受生','运中逢生',[0,1],'原来未断拒受，运中未定施者'],
    R12215:['庚受生','原局润养',[0,1,2],'本难属施方，后评仍在原局'],
    R10081:['丁受生','助起日元',[0,1,2],'原木之生与日丁再受均未见'],
    R10357:['戊受生','原印未伤',[0,1,2],'不能以先论不喜判作先失'],
    R10165:['甲受生','能任财官',[0,1],'后段任财官没有复受句']
};

export function contrasts(graph,key) {
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return Object.entries(questions).filter(([id]) => !key || key === id).map(([id,q]) => {
        const [task,finding,indices,gap] = q;
        const row = rows.get(id);
        const evidence = indices.map(i => {
            const claim = row.claims[i];
            if (!claim) throw Error('Unknown clause ' + id + '/' + i);
            return { node:'R65-' + id + '-c' + i,claim };
        });
        return { id,chart:row.chart,source:row.source,locator:row.locator,task,finding,gap,evidence };
    });
}

// A slot contains source claims, never a boolean. Do not join adjacent rows,
// even if the chart matches. A quoted denial and an empty slot differ.
export const channels = ['来源','施生','承接','条件','介入','取舍','后果'];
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
            stages.get(stage).slots[slot].push({ node:'R65-' + r.id + '-c' + i,
                from,action,to,state,layer,quote });
        }
    }
    return result;
}

// Explicit subject resolution for the two reception searches. References
// use the author's direction: e.g. a recipient takes water, not vice versa.
const recipients = {
    R5154:['他位',0], R6346:['未指',2], R8493:['他位',0], R8741:['他位',1],
    R9625:['日主',3], R10141:['日主',3], R10905:['他位',2], R10925:['他位',2],
    R11063:['他位',2], R11083:['无处',0], R11819:['日主',1], R11839:['日主',2],
    R12375:['日主',1], R12743:['他位',0], R12935:['他位',2], R13035:['他位',1]
};
export function subjects(graph) {
    const rows = new Map(review(graph).map(r => [r.id,r]));
    return Object.entries(recipients).map(([id,[subject,index]]) => {
        const row = rows.get(id), node = 'R65-' + id + '-c' + index;
        const { chart,source,locator,basis,claims } = row;
        const [stage,from,action,to,state,layer,quote] = claims[index];
        return { id,chart,source,locator,subject,node,stage,from,action,to,state,layer,quote,basis };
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
    else if (command === 'subjects') result = subjects(graph).filter(r => !key || r.subject === key);
    else if (command === 'trace') result = trace(graph.charts[key] ?? graph.statements[key],id);
    else if (command === 'export') result = graph;
    else throw Error('Use review [ID_OR_CHART], compare [CHART], panel [NAME], paths [ID_OR_CHART], contrasts [ID], subjects [日主|他位|未指|无处], trace CHART_OR_STATEMENT NODE, or export');
    console.log(JSON.stringify(result,null,2));
}
