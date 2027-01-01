import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { decisionCounts,ratio } from '../decision-metrics.mjs';
import { trials } from '../reinforcement-r77/audit.mjs';

export const read = name => table('../downstream-r85/'+name+'.tsv');
export const frame = read('frame'), readings = read('readings');
export const modes = ['实述','含能力','含类读'];
const tier = {行:0,停:0,能:1,否:1,类:2,类能:2,类否:2};
export function verdict(token,mode) {
    if (!modes.includes(mode)) throw Error(mode);
    if (token === '?') return null;
    if (!Object.hasOwn(tier,token)) throw Error(token);
    if (tier[token] > modes.indexOf(mode)) return null;
    return ['行','能','类','类能'].includes(token);
}
const near = (a,b) => Math.abs('年月日时'.indexOf(a[0])-'年月日时'.indexOf(b[0])) === 1;
export function pairs(rows=readings) {
    return rows.flatMap((r,i) => {
        const t=frame[i];
        if (r.行 !== t.行) throw Error(r.行);
        const actors=t.四干.split('/'), edges=[r.AB,r.BC,r.CD];
        return [0,1].map(j => {
            const [a,b,c]=actors.slice(j);
            return {号:r.行+(j?'b':'a'),序:t.次序.slice(j,j+3),施:a,中:b,受:c,
                前邻:+near(a,b),后邻:+near(b,c),前:edges[j],后:edges[j+1]};
        });
    });
}
const tests = {
    全肯: () => true,
    全否: () => false,
    后邻: t => !!t.后邻,
    双邻: t => !!(t.前邻 && t.后邻),
    前肯: (_,x) => x === true ? true : null,
    照抄: (_,x) => x
};
const groups = data => ['合计',...new Set(data.map(t => t.序))].map(k =>
    [k,k === '合计' ? data : data.filter(t => t.序 === k)]);
export function results(data) {
    return modes.flatMap(mode => groups(data).flatMap(([序,rows]) =>
        Object.entries(tests).map(([假设,predict]) => {
            const obs=rows.map(t => ({号:t.号,verdict:verdict(t.后,mode),
                prediction:predict(t,verdict(t.前,mode))}));
            const {N,D,L,d,c}=decisionCounts(obs);
            return {读:mode,序,假设,N,D,L,对:c,错:d-c,核内待:L-d,出判无标:D-d,
                总覆盖:ratio(D,N),核内覆盖:ratio(d,L),明确正确:ratio(c,d),有效命中:ratio(c,L),全窗命中:ratio(c,N),
                反例:obs.filter(o => o.verdict!==null && o.prediction!==null && o.prediction!==o.verdict)
                    .map(o => o.号).join('/') || '无'};
        })));
}
const sign = v => v===null ? '?' : v ? '+' : '-';
export function cross(data) {
    return modes.flatMap(mode => groups(data).map(([序,rows]) => {
        const grid={'++':0,'+-':0,'+?':0,'-+':0,'--':0,'-?':0,'?+':0,'?-':0,'??':0};
        const both=[], known=new Set();
        for (const r of rows) {
            const key=sign(verdict(r.前,mode))+sign(verdict(r.后,mode));
            grid[key]++;
            if (key[1]!=='?') known.add(r.号.slice(0,-1));
            if (!key.includes('?')) both.push(r.号);
        }
        return {读:mode,序,N:rows.length,...grid,后可核造:known.size,
            双判造:new Set(both.map(t=>t.slice(0,-1))).size,双判问:both.join('/')||'无'};
    }));
}
export function compare(data) {
    const old=table('../support-paths-r68/development.tsv').filter(t=>t.结构==='金水木');
    const normalize = t => ({'+':'行','-':'否',宽能:'类',宽否:'类否','?':'?'})[t];
    return old.map(t => {
        const r=data.find(r=>r.序===t.结构 && r.号.slice(0,-1)===t.id);
        const change=[t.前段,t.后段].map((x,i) => {
            const now=i?r.后:r.前;
            if (normalize(x)===now) return '同';
            if (x==='-' && now==='停') return '否定细分';
            return '异';
        });
        return {号:r.号,旧前:t.前段,旧后:t.后段,前:r.前,后:r.后,前对:change[0],后对:change[1]};
    });
}
export function sensitivity(data) {
    const variants = {
        原表:data,
        撤长链:data.filter(t=>!['2976','7693'].includes(t.号.slice(0,-1))),
        撤回指:data.map(t=>t.号==='7129a'?{...t,后:'?'}:t.号==='7129b'?{...t,前:'?'}:t),
        未通作停:data.map(t=>t.号==='4708a'?{...t,后:'停'}:t.号==='4708b'?{...t,前:'停'}:t),
        撤三造:data.filter(t=>!['2976','7693','7129'].includes(t.号.slice(0,-1)))
    };
    return Object.entries(variants).flatMap(([方案,rows])=>cross(rows)
        .filter(t=>t.序==='合计').map(t=>({方案,...t})));
}
// A source-critical overlay only. Keep the sealed R77 labels intact.
export function recount() {
    const data=trials();
    return ['原标','撤12667','仅实述'].flatMap(版本=>Object.entries(Object.groupBy(data,t=>t.name))
        .map(([试法,rows])=>{
            const obs=rows.map(t=>版本!=='原标' && (t.号==='D12667' || (版本==='仅实述' && t.号==='D8661'))
                ? {...t,verdict:null} : t);
            const {N,D,L,d,c}=decisionCounts(obs);
            return {版本,试法,N,D,L,对:c,错:d-c,待:L-d,核内覆盖:ratio(d,L),明确正确:ratio(c,d),有效命中:ratio(c,L)};
        }));
}
export function review(r) {
    const missing=[];
    if (r.原始作用!=='行') missing.push('先行');
    if (r.阻时!=='明停') missing.push('明停');
    if (r.后判!=='行') missing.push('后行');
    if (r.同路!=='同路') missing.push('同施受同动作');
    if (['同局','复评'].includes(r.后期)) missing.push('先后时段');
    const removed=['明去','冲化'].includes(r.去阻);
    return {号:r.号,对象:r.对象,明确处置所指阻力:removed?r.去阻:'未证',
        恢复所缺:missing.join('/')||'齐备',去阻兼复行:removed && !missing.length?'同见':'未证'};
}
// Exploratory check of clustering and missing labels, not a new predictor.
export function spacing(data) {
    return ['11','10','01','00'].map(key=>{
        const rows=data.filter(t=>String(t.前邻)+t.后邻===key);
        const positive=rows.filter(t=>t.前==='行');
        return {前后邻:key,问:rows.length,前行:positive.length,后行:rows.filter(t=>t.后==='行').length,
            两段行:positive.filter(t=>t.后==='行').length,
            前行后缺实述:positive.filter(t=>verdict(t.后,'实述')===null).map(t=>t.号).join('/')||'无'};
    });
}
export function outputs() {
    const ledger=pairs();
    return {ledger,cross:cross(ledger),results:results(ledger),compare:compare(ledger),spacing:spacing(ledger),
        sensitivity:sensitivity(ledger),recount:recount(),review:read('interventions').map(review)};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const rows=outputs()[process.argv[2] || 'cross'];
    console.log(Object.keys(rows[0]).join('\t'));
    for (const row of rows) console.log(Object.values(row).join('\t'));
}
