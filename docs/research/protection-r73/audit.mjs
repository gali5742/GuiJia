import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { decisionCounts, ratio } from '../decision-metrics.mjs';
import { table } from '../relation-evidence-r47/graph.mjs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';

const read=name=>table('../protection-r73/'+name+'.tsv');
export const stems=read('stems'), branches=read('branches'), shenfeng=read('shenfeng'),
    routes=read('routes'), settings=read('settings');
export const exposed=new Set([...stems,...branches,...shenfeng,...routes].map(t=>t.四柱));
const positions='年月日时';
const element=s=>Math.floor('甲乙丙丁戊己庚辛壬癸'.indexOf(s)/2);
const controls=(s,t)=>(element(s)+2)%5===element(t);
export function candidates(chart) {
    const p=chart.split('|').map(s=>s[0]);
    if (!controls(p[1],p[2])) return [];
    return [0,3].filter(i=>controls(p[i],p[1])).map(i=>({
        A:positions[i]+p[i],B:'月'+p[1],C:'日'+p[2]
    }));
}
export function retrieve(file) {
    const blocks=scan(file);
    return {blocks,main:blocks.flatMap(t=>candidates(t.chart).map(r=>({行:String(t.number),四柱:t.chart,...r}))),
        side:blocks.filter(t=>[...'子午酉'].every(b=>t.chart.includes(b)))};
}

// Only the study chapter is pinned. MediaWiki chrome and line offsets outside it may change.
export function chapter(file) {
    const lines=readFileSync(file,'utf8').split(/\r?\n/)
        .map(l=>l.replace(/<[^>]*>/g,'').trim().replace(/\s+/g,' '));
    const start=lines.indexOf('偏官格附弃命从杀格');
    const part=lines.slice(start,lines.indexOf('时上一位贵格',start)+1);
    if (createHash('sha256').update(part.join('\n')).digest('hex')!==
        'feced16bf751b090ae177530571521595306c70d7fc1e38dec4d1c6ca0870105')
        throw Error('Different Shenfeng section');
    const rows=[];
    for (let i=62;i<part.length-1;i+=3) {
        const 四柱=part[i].split(' ').slice(0,4).join('|');
        rows.push({起行:String(639+i),四柱,passage:part.slice(i,i+3).join('/')});
    }
    return rows;
}

export function lookup(id,stage,A,B,C) {
    return routes.find(t=>t.号===id&&t.阶段===stage&&t.A===A&&t.B===B&&t.C===C)??null;
}
export function outcomes() {
    const active=routes.filter(t=>t.前项==='已行'&&!['不能生','不助'].includes(t.后项));
    const ids=fn=>active.filter(fn).map(t=>t.号);
    return {前项有据:active.length,后项否定:ids(t=>['不破','不受克','不能克'].includes(t.后项)),
        同局克攻:ids(t=>['克','攻','斫伐','克泄并见'].includes(t.后项)),
        明说不伤:ids(t=>t.C判==='不伤'),卫或存:ids(t=>['卫','存'].includes(t.C判)),
        C能力:ids(t=>t.C职!=='未断')};
}

// true = harm/attack in the specified reading; never pooled across tasks.
export function observations(scope) {
    if (scope==='xu') return settings.filter(t=>t.号.startsWith('X')).map(t=>{
        const [a,b,c]=[t.A,t.B,t.C].map(k=>positions.indexOf(k[0]));
        if (Math.min(a,b,c)<0||!['伤','免'].includes(t.后项)) throw Error('Invalid setting '+t.号);
        return {id:t.号,chart:t.设式,evidence:t.锚,reason:t.限定,verdict:t.后项==='伤',predictions:{
            都伤:true,都免:false,居间免:(a-b)*(a-c)>=0,近施者免:Math.abs(a-b)>1,近受者免:Math.abs(a-c)>1
        }};
    });
    if (!['direct','wide'].includes(scope)) throw Error('Use xu, direct or wide');
    return branches.map(t=>{
        const b=t.四柱.split('|').map(p=>p[1]).join('');
        let verdict=null;
        if (t.午酉==='不破') verdict=false;
        if (t.午酉==='制'||(scope==='wide'&&['坏','制角色'].includes(t.午酉))) verdict=true;
        return {id:t.行,chart:t.四柱,evidence:t.锚,reason:t.限定,verdict,predictions:{
            都作用:true,见子即免:false,子午近则免:!/(子午|午子)/.test(b),
            只判近者:/(子午|午子)/.test(b)?false:null
        }};
    });
}
export function trials(scope) {
    return observations(scope).flatMap(({predictions,...r})=>Object.entries(predictions).map(([name,prediction])=>({
        ...r,name,prediction,result:r.verdict===null?'来源不足':prediction===null?'模型待定':
            prediction===r.verdict?'正确':'错误'
    })));
}
export function scores(scope) {
    const all=trials(scope);
    return [...new Set(all.map(t=>t.name))].map(name=>{
        const batch=all.filter(t=>t.name===name);
        const {N,D,L,d,c}=decisionCounts(batch);
        const by=v=>{const sub=decisionCounts(batch.filter(t=>t.verdict===v));return ratio(sub.c,sub.L);};
        return {name,出判:ratio(D,N),可核覆盖:ratio(d,L),明确正确率:ratio(c,d),有效命中:ratio(c,L),
            对:c,错:d-c,待定:L-d,来源不足:N-L,肯定命中:by(true),否定命中:by(false),
            反例:batch.filter(t=>t.result==='错误').map(t=>t.id)};
    });
}
const charts=rows=>new Set(rows.map(t=>t.四柱)).size;
export function summary() {
    return {透干造:charts(stems),透干题:stems.length,年起:stems.filter(t=>t.A.startsWith('年')).length,
        支造:charts(branches),神峰段:shenfeng.length,神峰造:charts(shenfeng),问题:routes.length,
        设式:settings.length,既见:exposed.size,...outcomes()};
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const [, ,mode='summary',scope='direct']=process.argv;
    const data={summary,scores:()=>scores(scope),trials:()=>trials(scope),routes:()=>routes,
        stems:()=>stems,branches:()=>branches,shenfeng:()=>shenfeng,settings:()=>settings,seen:()=>[...exposed]};
    if (!Object.hasOwn(data,mode)) throw Error('Unknown mode');
    console.log(JSON.stringify(data[mode](),null,2));
}
