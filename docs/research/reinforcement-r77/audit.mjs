import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { decisionCounts, ratio } from '../decision-metrics.mjs';
import { known, exposed as r75, shenfeng, wei } from '../continuity-r75/audit.mjs';
import { exposed as r76 } from '../partial-protection-r76/audit.mjs';

const read=name=>table('../reinforcement-r77/'+name+'.tsv');
export const blocked=read('blocked'), frames=read('frames'), changes=read('changes');
export const syntax=read('syntax'), routes=read('routes');
export const continuance=read('continuance');
export const exposed=new Set([...blocked,...frames,...changes,...syntax,...routes,...continuance].map(t=>t.四柱));
const prior=new Set([...known,...r75,...r76]);
export const lookup=(source,chart,stage,from,to,next)=>routes.find(t=>t.出处===source&&t.四柱===chart&&
    t.时段===stage&&t.援者===from&&t.援端===to&&t.下段===next)??null;

const stems='甲乙丙丁戊己庚辛壬癸';
export function layout(chart) {
    const e=chart.split('|').map(p=>Math.floor(stems.indexOf(p[0])/2));
    if (e.length!==4||e.some(k=>k<0)) throw Error('Invalid chart');
    return e.map(k=>'比食财官印'[(k+5-e[2])%5]).join('');
}
export const eligible=chart=>[...'财官食'].every(key=>layout(chart).includes(key));
export const extraFrames=[...shenfeng,...wei].filter(t=>eligible(t.四柱));

// Only the two marked clauses repeat the second actor explicitly.
export function form(s) {
    if (/^生[杀煞]坏印$/.test(s)) return '双职';
    if (/^.生(.)，\1克.$/.test(s)) return '复指';
    const m=s.match(/^[生助]([木火土金水])克([木火土金水])$/);
    if (!m) throw Error('Unknown clause');
    const e='木火土金水', gap=(e.indexOf(m[2])-e.indexOf(m[1])+5)%5;
    return gap===2?'可串':gap===1&&s.startsWith('生')?'可并':'分项';
}
export function retrieve(file) {
    const blocks=scan(file), deny=/(?:不能|不|何暇|焉能)(?:生|助)(?:远隔之|隔绝之)?[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥金木水火土官杀煞印财身]/g;
    const chain=/(?:生|助)[金木水火土][，、]?([金木水火土])?克[金木水火土]|生[杀煞]坏印|[金木水火土]生[金木水火土]，[金木水火土]克[金木水火土]/g;
    const cut=/(?:冲去|克去|合去|制去|去其|去尽|去掉|制住|克尽|破去)[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥金木水火土官杀煞印财身]/;
    const aid=/(?:生|助)[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥金木水火土官杀煞印财身]/;
    const id=t=>'D'+t.number;
    const still=/仍能|犹能|仍可|仍有|仍旧|仍然|依然|照常|依旧|尚能|终能|仍[生克助制破]|复[生克助制破]/;
    return {blocks,frames:blocks.filter(t=>eligible(t.chart)).map(id),
        continuance:blocks.filter(t=>still.test(t.passage)).map(id),
        blocked:blocks.flatMap(t=>Array.from(t.passage.matchAll(deny),m=>[id(t),m[0]])),
        syntax:blocks.flatMap(t=>Array.from(t.passage.matchAll(chain),m=>[id(t),m[0]])),
        changes:blocks.filter(({passage:p})=>p.includes('运')&&cut.test(p)&&aid.test(p)).map(id)};
}

// Curated earlier and later statements. Neither a change of source nor lost support
// is itself a verdict about the downstream action.
export function pairs() {
    return routes.filter(t=>['去源','部分'].includes(t.援判)).map(t=>{
        const before=routes.filter(r=>r.出处===t.出处&&r.四柱===t.四柱&&r.时段!==t.时段&&
            r.援者===t.援者&&r.援端===t.援端&&r.下段===t.下段&&r.援判==='行');
        if (before.length!==1) throw Error('Check earlier observation for '+t.号);
        const pre=before[0], missing=[];
        if (pre.下判!=='行') missing.push('原作用明行');
        if (t.援判==='部分') missing.push('全源去除');
        if (!['行','否'].includes(t.下判)) missing.push('下段复判');
        return {前:pre.号,后:t.号,援端:t.援端,下段:t.下段,缺:missing};
    });
}

export function trials(scope='strict') {
    if (!['strict','role','capacity','extra'].includes(scope)) throw Error('Unknown scope');
    const labels=new Map([['指行',true],['指否',false]]);
    if (scope==='role') for (const key of ['角色行','年干对组','年干对组否']) labels.set(key,!key.endsWith('否'));
    if (scope==='capacity') labels.set('能力',true);
    return frames.filter(t=>t.号.startsWith('D')!==(scope==='extra')).flatMap(t=>{
        const order=layout(t.四柱), w=order.indexOf('财'), g=order.indexOf('官'), f=order.indexOf('食');
        const near=Math.abs(w-g)===1, between=(w-f)*(g-f)<0;
        const predictions={全行:true,全否:false,邻行隔否:near,食伤居间则否:!between,仅断相邻:near?true:null,财先则行:w<g};
        return Object.entries(predictions).map(([name,prediction])=>({号:t.号,order,name,prediction,
            verdict:labels.get(t.判别)??null,判别:t.判别,依据:t.限定}));
    });
}
export function scores(scope='strict') {
    return Object.entries(Object.groupBy(trials(scope),t=>t.name)).map(([name,rows])=>{
        const {N,D,L,d,c}=decisionCounts(rows);
        const ids=fn=>rows.filter(t=>t.verdict!==null&&fn(t)).map(t=>t.号);
        return {name,对:c,错:d-c,待定:L-d,来源不足:N-L,覆盖:ratio(D,N),明断覆盖:ratio(d,L),
            正确率:ratio(c,d),有效命中:ratio(c,L),判对:ids(t=>t.prediction===t.verdict),
            错例:ids(t=>t.prediction!==null&&t.prediction!==t.verdict),弃例:ids(t=>t.prediction===null)};
    });
}
const count=(rows,key)=>Object.fromEntries(Object.entries(Object.groupBy(rows,t=>t[key])).map(([k,g])=>[k,g.length]));
export function summary() {
    return {断援:blocked.length,断援造:new Set(blocked.map(t=>t.四柱)).size,下段:count(blocked,'后证'),
        运去:changes.length,对读:routes.length,前后:pairs().length,齐备:pairs().filter(t=>!t.缺.length).length,
        句式:count(syntax,'形态'),财官食:count(frames,'判别'),既见:exposed.size,另增:[...exposed].filter(c=>!prior.has(c)).length};
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const [mode='summary',scope]=process.argv.slice(2);
    const methods={summary,pairs,trials,scores,seen:()=>[...exposed].sort()};
    if (!Object.hasOwn(methods,mode)) throw Error('Unknown report');
    console.log(JSON.stringify(methods[mode](scope),null,2));
}
