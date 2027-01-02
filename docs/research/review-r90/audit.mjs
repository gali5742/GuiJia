import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { development } from '../support-paths-r68/audit.mjs';
import { paired } from '../theory-synthesis-r66/audit.mjs';
import { ratio } from '../decision-metrics.mjs';

const dirs = readdirSync(new URL('../', import.meta.url));
export function rows(r, file) {
    const dir = dirs.filter(d => d.endsWith('-r'+r));
    assert.equal(dir.length,1);
    const [head,...lines] = readFileSync(new URL('../'+dir[0]+'/'+file+'.tsv', import.meta.url),'utf8')
        .trimEnd().split(/\r?\n/).map(l=>l.split('\t'));
    return lines.map(fields=>{
        assert.equal(fields.length,head.length,dir[0]+'/'+file);
        return Object.fromEntries(head.map((k,i)=>[k,fields[i]]));
    });
}
const ids = rows(90,'index');
const byLine = new Map(ids.map(t=>[t.评语行,t]));
const uniq = xs=>[...new Set(xs)];
const list = s=>s.replaceAll('D','').split('/');
const frame = r=>rows(r,'frame');
const ledger = r=>rows(r,'ledger');
const number = s=>s.match(/\d+/)[0];

export function windows() {
    const windows = new Map(), variants=[];
    function add(r, loc, chart) {
        if (!windows.has(r)) windows.set(r,new Set());
        const keys = list(loc).map(n=>{
            const t = byLine.get(n);
            assert.ok(t && [t.原录,t.校后].includes(chart),r+' '+loc+' '+chart);
            if (t.校后!==chart) variants.push({题:r,行:n,旧:chart,校:t.校后});
            return t.校后;
        });
        assert.equal(uniq(keys).length,1,loc);
        windows.get(r).add(keys[0]);
    }
    for (const t of frame(82)) add(82,t.行,t.四柱);
    for (const t of ledger(83).filter(t=>t.组==='D')) add(83,t.定位,t.四柱);
    for (const r of [84,85]) for (const t of frame(r)) add(r,t.行,t.四柱);
    for (const t of rows(86,'windows')) add(86,number(t.号),t.四柱);
    for (const t of frame(87)) {
        add(87,t.左,t.甲造);
        add(87,t.右,t.乙造);
    }
    for (const r of [88,89]) for (const t of frame(r)) add(r,t.行,t.四柱);
    const seen = new Set();
    const matrix = [...windows].map(([r,w])=>{
        const n=seen.size;
        for (const k of w) seen.add(k);
        return {题:r,四柱:w.size,新增:seen.size-n,累计:seen.size,
            ...Object.fromEntries([...windows].map(([s,z])=>['R'+s,[...w].filter(c=>z.has(c)).length]))};
    });
    const membership = uniq(ids.map(t=>t.校后)).map(c=>{
        const rs=[...windows.keys()].filter(r=>windows.get(r).has(c));
        return {四柱:c,评语行:ids.filter(t=>t.校后===c).map(t=>t.评语行).join('/'),窗数:rs.length,专题:rs.join('/')||'-'};
    });
    return {matrix,membership,variants};
}

// Retain the original label and locator. A match identifies a question for
// review, never an additional independent answer or a fused verdict.
const actors = c=>c.split('|').map((p,i)=>'年月日时'[i]+p[0]);
export function paths() {
    const entries = new Map(), exclusions=[];
    function add(r, loc, a, verb, b, value) {
        const ns=list(loc);
        for (const n of ns) {
            const who=actors(byLine.get(n).校后);
            assert.ok(who.includes(a) && who.includes(b) && a!==b, [r,n,a,b].join(' '));
        }
        const key = [loc,a,verb,b].join(':');
        if (!entries.has(key)) entries.set(key,{行:loc,施:a,动:verb,受:b});
        const row=entries.get(key);
        assert.ok(value && !row['R'+r],key);
        row['R'+r]=value;
    }
    const blind=rows(46,'blind');
    for (const t of rows(46,'adjudication')) {
        const x=blind.filter(v=>['四柱','施者柱','合伴柱','受者柱','原功能'].every(k=>v[k]===t[k]));
        assert.equal(x.length,1);
        const ns=x[0].命例起行.split(',').map(n=>{
            const candidates=ids.filter(v=>v.原录===t.四柱 && [18,22].includes(+v.评语行-Number(n)));
            assert.equal(candidates.length,1,n);
            return candidates[0].评语行;
        });
        assert.ok(ns.every(n=>byLine.get(n)?.原录===t.四柱),t.四柱);
        const who=actors(t.四柱), a=who[t.施者柱], b=who[t.受者柱];
        if (ns.length!==1 || byLine.get(ns[0]).校后!==t.四柱) {
            exclusions.push({行:ns.join('/'),施:a,动:t.原功能,受:b,判:t.原功能判读});
        } else add(46,ns[0],a,t.原功能,b,t.原功能判读);
    }
    for (const {first,second} of development().pairs) for (const e of [first,second]) {
        const [a,b]=e.edge.split('→');
        add(68,String(e.id),a,e.action==='生'?'生':'克',b,e.action==='生'?e.label:'制伤'+e.label);
    }
    for (const t of frame(70)) {
        add(70,t.行,t.A,'生',t.B,t.入);
        add(70,t.行,t.B,'生',t.C,t.出);
        add(70,t.行,t.A,'克',t.C,t.原克);
    }
    for (const t of frame(85)) {
        const [a,b,c,d]=t.四干.split('/');
        const [x,y]=ledger85.filter(v=>number(v.号)===t.行);
        assert.deepEqual([x.施,x.中,x.受,x.后],[a,b,c,y.前]);
        assert.deepEqual([y.施,y.中,y.受],[b,c,d]);
        add(85,t.行,a,'生',b,x.前);
        add(85,t.行,b,'生',c,x.后);
        add(85,t.行,c,'生',d,y.后);
    }
    const l88=new Map(ledger(88).map(t=>[t.号,t]));
    for (const t of frame(88)) add(88,t.行,t.原干,t.原向,t.受者,l88.get(t.号).O);
    const loc89=new Map(frame(89).map(t=>[t.号,t.行]));
    for (const t of ledger(89)) add(89,loc89.get(t.号.slice(0,-1)),t.施,t.动,t.受,t.判);

    const paths=[...entries.values()].map(t=>{
        const cols=Object.fromEntries([46,68,70,85,88,89].map(r=>['R'+r,t['R'+r]??'·']));
        const vals=Object.values(cols).filter(v=>v!=='·');
        return {行:t.行,施:t.施,动:t.动,受:t.受,表数:vals.length,
            有词:vals.filter(v=>!['未断','?','制伤?','未'].includes(v)).length,...cols};
    });
    return {paths,exclusions};
}
const ledger85=ledger(85);
export function pairs() {
    const s = new Map(rows(87,'readings').map(t=>[t.行,t]));
    const f = frame(88), other=new Map(rows(88,'readings').map(v=>[v.行,v]));
    const matches=[];
    for (const t of ledger(87)) for (const n of t.号.split('·')[0].split('~')) {
        const u=f.find(v=>v.行===n && v.配对===t.对象);
        if (!u || matches.some(v=>v.行===n)) continue;
        const [a,b]=[s,other].map(m=>{
            const both=list(n).map(id=>m.get(id));
            assert.ok(both.every(v=>v.合===both[0].合 && v.化===both[0].化));
            return both[0];
        });
        matches.push({行:n,对象:t.对象,合87:a.合,合88:b.合,化87:a.化,化88:b.化});
    }
    return matches;
}
export const render = a=>[Object.keys(a[0]).join('\t'),...a.map(t=>Object.keys(a[0]).map(k=>t[k]).join('\t'))].join('\n')+'\n';
// Retrospective sensitivity, never a new holdout. R85 has exactly one
// commentary location per chart. Remove the whole chart for the last two cuts.
function retention(all,membership) {
    const before=t=>[t.R46,t.R68,t.R70].some(v=>v!=='·');
    const old=new Set(all.filter(before).map(t=>byLine.get(t.行).校后));
    const priorMain=new Set(membership.filter(t=>t.专题.split('/').some(s=>+s<85)).map(t=>t.四柱));
    const cuts=[
        ['全表',()=>true],
        ['去前三表同路',t=>!before(t)],
        ['去前三表同造',(_,c)=>!old.has(c)],
        ['再去82至84主窗',(_,c)=>!old.has(c) && !priorMain.has(c)]
    ];
    return cuts.map(([处理,keep])=>{
        const set=all.filter(t=>t.R85!=='·' && keep(t,byLine.get(t.行).校后));
        const known=set.filter(t=>['行','停'].includes(t.R85));
        const has=(n,a,b)=>known.some(t=>t.行===n && t.施===a && t.受===b);
        const double=ledger85.filter(t=>has(number(t.号),t.施,t.中) && has(number(t.号),t.中,t.受));
        return {处理,四柱:uniq(set.map(t=>t.行)).length,路径:set.length,
            行:known.filter(t=>t.R85==='行').length,停:known.filter(t=>t.R85==='停').length,
            双段有判:double.length,双判造:uniq(double.map(t=>number(t.号))).length,
            有判:known.map(t=>t.行+t.施+t.受).join('/')||'-'};
    });
}

function historical() {
    const out=[];
    function score(题,方法,{N,D,L,d,c}) {
        out.push({题,方法,出判:ratio(D,N),可核:L,核内覆盖:ratio(d,L),对:c,错:d-c,核内待:L-d,
            明确正确:ratio(c,d),有效命中:ratio(c,L),无原判:N-L});
    }
    for (const r of [45,46]) {
        const run=paired(r);
        for (const k of ['baseline','hypothesis']) {
            const method=k==='baseline'?'基线':r===45?'H1':'H2';
            const orig=run[k];
            score('R'+r,method,orig);
            if (r===46) {
                // Only change the availability of this label. Keep predictions
                // and the full denominator exactly as they were.
                const key=byLine.get('3828').校后+'/0/3/1/生';
                const item=run.known.find(t=>t.key===key);
                assert.equal(item.verdict,'已行');
                const judged=Number(item[k]!=='待定');
                score('R46限读',method,{...orig,L:orig.L-1,d:orig.d-judged,c:orig.c-Number(item[k]===item.verdict)});
            }
        }
    }
    const p=ledger(81);
    const n=s=>p.filter(v=>v.判定===s).length;
    const d=n('对')+n('错');
    assert.equal(n('不可核')+n('缺项')+d,p.length);
    assert.ok(p.filter(v=>v.判定==='不可核').every(v=>v.缺项!=='-'));
    score('R81','七字段读取',{N:p.length,D:d,L:p.length-n('不可核'),d,c:n('对')});
    return out;
}

function topics() {
    const all=[...rows(79,'topics'),...rows(90,'recent')];
    return all.map(t=>({...t,报告:dirs.find(d=>d.endsWith('-r'+t.题))+'/README.md'}));
}

export function reports() {
    const {matrix,membership,variants}=windows();
    const {paths:all,exclusions}=paths();
    return {matrix,membership,variants,exclusions,pairs:pairs(),overlap:all.filter(t=>t.表数>1),
        retention:retention(all,membership),scores:historical(),topics:topics(),all};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const set=reports();
    const name=process.argv[2]??'matrix';
    if (!set[name]?.length) throw Error('No rows for '+name);
    process.stdout.write(render(set[name]));
}
