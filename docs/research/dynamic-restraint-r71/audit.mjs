import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { scan } from '../paired-path-evidence-r49/screen.mjs';

function table(name) {
    const [keys,...lines] = readFileSync(new URL(name+'.tsv',import.meta.url),'utf8')
        .trimEnd().split(/\r?\n/).map(s=>s.split('\t'));
    return lines.map((cols,i)=>{
        if (cols.length!==keys.length || cols.includes('')) throw Error(name+' row '+(i+2));
        return Object.fromEntries(keys.map((k,j)=>[k,cols[j]]));
    });
}
export const screen=table('screen'), pairs=table('pairs'), controls=table('controls');
const prior=table('../period-transitions-r55/seen');
const ren=new Set(prior.filter(t=>t.来源==='任').map(t=>t.定位));
export const charts=new Map(screen.map(t=>[t.行,t.四柱]));
for (const t of prior.filter(t=>t.来源==='韦')) charts.set('W'+t.定位,t.四柱);
export const exposed=new Set(charts.values());

// Retrieval only. The first 運/运 or 流年 in this simplified transcript is not a temporal boundary.
export function hits(chart,passage) {
    const n=passage.search(/运|流年/);
    if (n<1) return '-';
    const a=passage.slice(0,n), b=passage.slice(n);
    const cue=/[克制伤损坏破攻敌伐夺]/;
    if (!cue.test(a)||!cue.test(b)) return '-';
    const common=[...new Set([...a].filter(c=>chart.includes(c)&&b.includes(c)))];
    return common.length>=2?common.join(''):'-';
}
export function rerun(file) {
    const revisit=new Set([4688,6396,6854,8353,9813,10507,12109,12129,12627,13075]);
    return scan(file).flatMap(({number,chart,chapter,passage})=>{
        const 重字=hits(chart,passage);
        const 补查=chapter==='十八、战局'?'战局':revisit.has(number)?'回查':'-';
        return 重字==='-' && 补查==='-' ? [] :
            [{行:String(number),四柱:chart,篇:chapter,重字,补查}];
    });
}

// Rows are comparison questions. Never join different times by glyph or substitute the recipient's
// reported condition for the post-intervention verdict on a particular operation.
export const dynamic=t=>['时段','嵌岁'].includes(t.模式);
export function lookup(id,source,target) {
    const row=pairs.find(t=>t.编号===id && t.施者===source && t.受者===target);
    return row ? {四柱:charts.get(row.案),...row} : null;
}
const individual=/^[年月日时][甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]$/;
export function compare(t) {
    if (!dynamic(t)) return '非时序';
    if (!individual.test(t.施者)||!individual.test(t.受者)) return '非单一本命端点';
    if (t.前辞!=='克') return '前项非明确克';
    if (t.后辞==='克') return '再见克';
    if (['不克','不受克'].includes(t.后辞)) return '明断不克';
    return '后项未断';
}
// Both baselines predict on exactly the same pre-intervention cohort. A missing
// source verdict never becomes a failed prediction or a model abstention.
export function baselines(data=pairs) {
    const eligible=data.filter(t=>dynamic(t) && individual.test(t.施者) &&
        individual.test(t.受者) && t.前辞==='克');
    const rate=(n,d)=>d ? n+'/'+d : null;
    return ['再见克','明断不克'].map(预测=>{
        const 逐案=eligible.map(t=>{
            const 实断=compare(t);
            return {案:t.案,实断,核对:实断==='后项未断'?'原文未断':实断===预测?'正确':'错误'};
        });
        const count=label=>逐案.filter(t=>t.核对===label).length;
        const 正确=count('正确'), 错误=count('错误'), 可核=正确+错误;
        return {预测,出判:逐案.length,原文未断:count('原文未断'),可核,正确,错误,待定:0,
            全体出判覆盖:rate(逐案.length,eligible.length),可核覆盖:rate(可核,可核),
            明确正确率:rate(正确,正确+错误),有效命中率:rate(正确,可核),逐案};
    });
}
export function summary() {
    const cohort=screen.filter(t=>t.重字!=='-');
    const rows=pairs.filter(dynamic);
    const counts={};
    for (const t of pairs) {
        const result=compare(t);
        counts[result]=(counts[result]??0)+1;
    }
    return {重字检索:cohort.length,与R55筛表重合:cohort.filter(t=>ren.has(t.行)).length,
        战局:screen.filter(t=>t.补查==='战局').length,复查:screen.length,
        四柱去重:exposed.size,时段对照:rows.length,时段造数:new Set(rows.map(t=>t.案)).size,
        明断力度:rows.filter(t=>t.力度!=='未断').map(t=>t.编号),
        两端原克:counts,设式:controls.length};
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const q=process.argv[2]??'summary';
    if (q==='summary') console.log(summary());
    else if (q==='baselines') console.log(JSON.stringify(baselines(),null,2));
    else if (q==='seen') console.log([...exposed].sort().join('\n'));
    else if (q==='controls') console.table(controls);
    else {
        const rows=pairs.filter(t=>q==='rows'||q===t.编号||q===t.案);
        const hit=screen.find(t=>t.行===q);
        if (hit) console.log(hit);
        if (!hit && !rows.length) throw Error('Unknown record '+q);
        for (const t of rows) console.log(JSON.stringify({...lookup(t.编号,t.施者,t.受者),核对:compare(t)}));
    }
}
