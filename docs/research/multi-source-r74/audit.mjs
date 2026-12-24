import { pathToFileURL } from 'node:url';
import { decisionCounts, ratio } from '../decision-metrics.mjs';
import { table } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';

const read=name=>table('../multi-source-r74/'+name+'.tsv');
export const stems=read('stems'), clashes=read('clashes'), routes=read('routes'), readings=read('readings');
export const other=read('other');
export const exposed=new Set([...stems,...other,...clashes,...routes].map(r=>r.四柱)
    .concat(readings.map(r=>r.四柱或设式).filter(c=>c.includes('|'))));
const pos='年月日时', gan='甲乙丙丁戊己庚辛壬癸';
const at=(chart,k)=>chart.split('|').map((p,i)=>pos[i]+p[k]);
const controls=(s,t)=>(Math.floor(gan.indexOf(s[1])/2)+2)%5===Math.floor(gan.indexOf(t[1])/2);
export function frame(chart) {
    const actors=at(chart,0);
    for (const C of actors) {
        const B=actors.filter(b=>controls(b,C));
        if (B.length!==2) continue;
        const A=actors.find(a=>controls(a,B[0]));
        if (A) return {A,B,C};
    }
    return null;
}
export function opposition(chart) {
    const branches=at(chart,1);
    for (const pair of ['子午','丑未','寅申','卯酉','辰戌','巳亥']) {
        const ends=[...pair].map(b=>branches.filter(p=>p[1]===b)).sort((a,b)=>a.length-b.length);
        if (ends[0].length===1&&ends[1].length===2) return {single:ends[0][0],double:ends[1]};
    }
    return null;
}
export function retrieve(file) {
    const blocks=scan(file);
    const select=fn=>blocks.filter(b=>fn(b.chart)).map(t=>({号:'D'+t.number,四柱:t.chart}));
    const all=select(frame);
    return {blocks,stems:all.filter(t=>frame(t.四柱).C.startsWith('日')),
        other:all.filter(t=>!frame(t.四柱).C.startsWith('日')),clashes:select(opposition)};
}

// Constraints on participation in one clash, not on damage or individual efficacy.
// A pair in one set is one joint reading. Alternatives never turn into extra observations.
export function bindings(t) {
    const {single,double}=opposition(t.四柱);
    const [a,b]=double;
    const options=[[],[a],[b],[a,b]];
    const matches=options.filter(group=>{
        switch(t.冲判) {
            case '双端': return group.length===2;
            case '泛称': return group.length>0;
            case '未断': case '旁证': return true;
            default:
                if (!double.includes(t.冲判)) throw Error('Invalid binding '+t.号);
                return group.includes(t.冲判);
        }
    });
    return {号:t.号,single,double,options:matches,锚:t.锚,限定:t.限定};
}

export function lookup(id,stage,source,middle,target) {
    return routes.find(t=>t.号===id&&t.阶段===stage&&t.前端===source&&t.中间端===middle&&t.下游对象===target)??null;
}

// Predict which B the commentary singles out in A's intervention, never whether B harmed C.
export function trials(scope='direct') {
    if (!['direct','wide','other','extended'].includes(scope)) throw Error('Unknown scope');
    const batch=['direct','wide'].includes(scope)?stems:other;
    return batch.flatMap(t=>{
        const {A,B,C}=frame(t.四柱);
        const resolved=t.口径==='指名'||(scope==='wide'&&t.口径==='异读')
            ||(scope==='extended'&&['能力','推定'].includes(t.口径));
        const verdict=resolved?t.指向:null;
        const gap=b=>Math.abs(pos.indexOf(A[0])-pos.indexOf(b[0]));
        const near=B.filter(b=>gap(b)===Math.min(...B.map(gap)));
        const match=B.filter(b=>Math.abs(gan.indexOf(A[1])-gan.indexOf(b[1]))===5);
        const only=xs=>xs.length===1?xs[0]:null;
        const predictions={先柱:B[0],后柱:B[1],独近:only(near),唯一五合:only(match),先合再近:only(match)??only(near)};
        return Object.entries(predictions).map(([name,prediction])=>({
            id:t.号,chart:t.四柱,A,B,C,name,prediction,verdict,evidence:t.锚,reason:t.限定,
            result:verdict===null?'来源不足':prediction===null?'模型待定':prediction===verdict?'正确':'错误'
        }));
    });
}
export function scores(scope) {
    const rows=trials(scope);
    return [...new Set(rows.map(t=>t.name))].map(name=>{
        const sub=rows.filter(t=>t.name===name);
        const {N,D,L,d,c}=decisionCounts(sub);
        const hits=i=>{
            const set=decisionCounts(sub.filter(t=>t.B[i]===t.verdict));
            return ratio(set.c,set.L);
        };
        return {name,出判:ratio(D,N),可核覆盖:ratio(d,L),明确正确:ratio(c,d),有效命中:ratio(c,L),
            对:c,错:d-c,待定:L-d,来源不足:N-L,先柱命中:hits(0),后柱命中:hits(1),
            反例:sub.filter(t=>t.result==='错误').map(t=>t.id),
            漏判:sub.filter(t=>t.result==='模型待定').map(t=>t.id)};
    });
}
function counts(values) {
    const bins={};
    for (const v of values) bins[v]=(bins[v]??0)+1;
    return bins;
}
export function summary() {
    return {日干:stems.length,定位:counts(stems.map(t=>t.口径)),他干:other.length,双支:clashes.length,
        冲判:counts(clashes.map(t=>t.冲判)),可容分配数:counts(clashes.map(t=>bindings(t).options.length)),
        对读:routes.length,参照:readings.length,既见:exposed.size};
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const [mode='summary',scope='direct']=process.argv.slice(2);
    const data={summary,scores:()=>scores(scope),trials:()=>trials(scope),bindings:()=>clashes.map(bindings),
        stems:()=>stems,other:()=>other,clashes:()=>clashes,routes:()=>routes,readings:()=>readings,seen:()=>[...exposed]};
    if (!Object.hasOwn(data,mode)) throw Error('Unknown audit mode');
    console.log(JSON.stringify(data[mode](),null,2));
}
