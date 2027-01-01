import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { decisionCounts,ratio } from '../decision-metrics.mjs';

export const read=name=>table('../recovery-r86/'+name+'.tsv');
export const windows=read('windows'), periods=read('periods'), screen=read('screen');
export const routes=read('routes'), targets=read('targets');
export function join() {
    return periods.flatMap(r=>{
        const block=windows.filter(t=>t.号.slice(1,-2)===r.行);
        for (const key of ['期别','援','去','生','克']) if (r[key].length!==block.length) throw Error(r.行+key);
        return block.map((t,i)=>({...t,期:r.期别[i],援:r.援[i],去:r.去[i],生:r.生[i],克:r.克[i]}));
    });
}
export function label(value) {
    if (value==='?') return null;
    if (value==='+' || value==='否') return value==='+';
    throw Error('Unscored token '+value);
}
export function edges(rows) {
    return rows.flatMap(r=>['生','克'].filter(k=>r[k+'向']!=='-').map(k=>({
        ...r,号:r.号+k,动作:k,对象:r[k+'向'],实述:r[k]
    })));
}
const aid=t=>t.运形.includes('援'), clear=t=>t.运形.includes('制');
const rules={
    全肯:()=>true,全否:()=>false,见援:aid,见制:clear,援或制:t=>aid(t)||clear(t),
    援制并见:t=>aid(t)&&clear(t),见同:t=>t.运形.includes('同'),
    有干预才肯:t=>(t.援==='+' || t.去==='+')?true:null
};
export function score(rows,key,method,predict) {
    const obs=rows.map(t=>({id:t.号,prediction:predict(t),verdict:label(t[key])}));
    const {N,D,L,d,c}=decisionCounts(obs);
    return {问题:key,方法:method,N,D,L,对:c,错:d-c,核内待:L-d,出判无标:D-d,总覆盖:ratio(D,N),
        核内覆盖:ratio(d,L),明确正确:ratio(c,d),有效命中:ratio(c,L),
        反例:obs.filter(t=>t.verdict!==null&&t.prediction!==null&&t.verdict!==t.prediction)
            .map(t=>t.id).join('/')||'无'};
}
export function scores(all) {
    const scopes={可定位:all.filter(r=>'单合年'.includes(r.期)),单运:all.filter(r=>r.期==='单')};
    return Object.entries(scopes).flatMap(([范围,rows])=>{
        const queries=edges(rows);
        const tests=[
            score(rows,'援','见援',aid),score(rows,'去','见制',clear),
            ...['全','生','克'].flatMap(动=>Object.entries(rules).map(([name,fn])=>
                score(queries.filter(t=>动==='全'||t.动作===动),'实述',动+'·'+name,fn)))
        ];
        return tests.map(t=>({范围,...t}));
    });
}
// Keep participant removal distinct from an explicit cessation of this action.
export function trace(r) {
    const timed=!['同局','复评'].includes(r.层);
    const identified=timed && ['单','换'].includes(r.层) &&
        ![r.原施,r.后施,r.动作,r.后动,r.原受,r.后受].includes('?');
    const endpoint=r.原受!=='?' && r.原受===r.后受 && r.动作===r.后动;
    const same=identified && endpoint && r.原施===r.后施 && r.旧在后==='行';
    const changed=identified && r.层==='换' && endpoint && r.原施!==r.后施;
    const after=r.后==='行', prior=r.前==='行', stopped=r.中==='明停';
    const recovery=[!timed&&'分期',!prior&&'先行',!stopped&&'明停',!after&&'后行',
        !same&&'同施受动作'].filter(Boolean);
    const replacement=[!timed&&'分期',!prior&&'先行',!changed&&'异源同事',!after&&'新行',
        r.旧在后!=='停'&&'同时旧停'].filter(Boolean);
    return {号:r.号,明停后同路行:same&&stopped&&after?'是':'未证',
        恢复所缺:recovery.join('/')||'齐备',接替所缺:replacement.join('/')||'齐备',
        去后又述:timed&&['去','合去'].includes(r.中)?r.后:'不适用'};
}
export function align(r) {
    const support=r.增援到==='未指'?'未断':r.增援到===r.所问?'本端':'另端';
    const cut=r.处置==='?'?'未断':r.原阻==='未指'?'未定原阻':r.处置对象===r.原阻?'同指':'需辨范围';
    return {号:r.号,阶段:r.阶段,所问:r.所问,援向:support,处置:cut,方式:r.处置,后证:r.后证,
        归因:r.归因,本端受援兼除所述阻因:r.归因==='同端'&&!['原局','设运'].includes(r.阶段)&&support==='本端'&&cut==='同指'&&
            ['去','扫'].includes(r.处置)?'文字同见':'未证'};
}
// Sensitivity only. Grouping injury verbs as pressure and treating removal as
// interruption is deliberately weaker than proving one actor stopped and resumed.
export function broad(r) {
    const basic=r.前==='行' && r.后==='行' && !['同局','复评'].includes(r.层);
    const pressure=k=>['制','克','损','破'].includes(k);
    const both=basic && pressure(r.动作) && pressure(r.后动);
    const name=r.原施===r.后施 && r.原受===r.后受;
    return {号:r.号,前后有动作:basic?'有':'未证',同称同字且中去:
        basic && name && r.动作===r.后动 && r.中==='去'?'有':'未证',
        同称同向受制且中去:both && name && r.中==='去'?'有':'未证',
        处置后另见压制:both && ['去','破'].includes(r.中)?'有':'未证'};
}
export function outputs() {
    const ledger=join();
    const searches=['D','F'].flatMap(书=>Object.entries(Object.groupBy(screen.filter(r=>r.号[0]===书),r=>r.取法))
        .map(([取法,rows])=>({书,取法,段:rows.length,编号:rows.map(r=>r.号).join('/')})));
    const visible=ledger.filter(r=>'单合年'.includes(r.期));
    const shapes=Object.entries(Object.groupBy(visible,r=>
        ['援','制','同'].filter(k=>r.运形.includes(k)).join('')||'无')).map(([运形,rows])=>
        ({运形,运数:rows.length,下游问:edges(rows).length,编号:rows.map(t=>t.号).join('/')}));
    return {ledger,shapes,searches,results:scores(ledger),trace:routes.map(trace),
        limits:routes.map(broad),alignment:targets.map(align)};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const items=outputs()[process.argv[2]||'results'];
    console.log(Object.keys(items[0]).join('\t'));
    for (const row of items) console.log(Object.values(row).join('\t'));
}
