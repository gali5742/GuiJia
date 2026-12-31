// Only this comparison layer loads the reference readings. No feedback into build().
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { build, question } from './graph.mjs';
import { columns } from './project.mjs';
import * as reference from '../semantics-r79/audit.mjs';

const short=r=>[r.号,r.阶段,r.语境,r.维度,r.主体,r.动作,r.对象,r.判词];
const pick=e=>e.node?{ref:e.ref,node:e.node,evidence:e.evidence}:e;
export function compare(g=build()) {
    const diff=[], rows=[], test=(id,k,got,want)=>{
        if (!isDeepStrictEqual(got,want)) diff.push({id,k,got,want});
    };
    const counts={};
    for (const group of reference.contrasts) {
        const start=diff.length;
        const entries=reference.contrast(group.号).entries;
        for (const ref of entries) {
            const {claim:c,source:s}=ref, id=c.号, t=g.trace(id)?.reading;
            if (!t) {diff.push({id,k:'遗漏'});continue;}
            test(id,'出处与定位',t.source,s);
            test(id,'见证',t.见证,s.见证);
            test(id,'案',t.案,s.案);
            for (const k of [...columns,'来源']) test(id,k,t[k],c[k]);
            test(id,'证据原词与限定',t.refs.map(pick),JSON.parse(JSON.stringify(ref.evidence)));
            test(id,'归因与产物',g.trace(id).links.map(l=>l.trace.reading.号),ref.links.map(l=>l.claim.号));
            const q=[s.见证,...columns.slice(0,-1).map(k=>c[k])];
            test(id,'完整问题',g.lookup(...q),reference.lookup(...q));
            test(id,'身份',t.authority,ref.authority);
            test(id,'已见',t.independentEligible,ref.independentEligible);
            const first=t.changes.length===0;
            rows.push({组:group.号,问题:group.研究问题,判读:short(t),方式:first?'直接':'校读',
                变更:t.changes,校读:t.manual,来源:t.来源,历史限定:c.限定,不外推:group.不得推出});
        }
        counts[group.号]={题:group.研究问题,判读:entries.length,
            直接:rows.filter(r=>r.组===group.号&&r.方式==='直接').length,差异:diff.length-start};
    }
    test('*','判读号全集',g.rows.map(t=>t.号).sort(),reference.assertions.map(t=>t.号).sort());
    test('*','问题全集',[...new Set(g.rows.map(question))].sort(),
        [...new Set(reference.assertions.map(t=>question({...t,见证:reference.trace(t.号).source.见证})))].sort());
    const byField=Object.fromEntries(columns.map(k=>{
        const changes=g.rows.flatMap(t=>t.changes.filter(c=>c.field===k));
        return [k,{直接:g.rows.length-changes.length,填空:changes.filter(c=>c.before===null).length,
            改释:changes.filter(c=>c.before!==null).length}];
    }));
    const bySource=['旧图','后期表'].map((name,i)=>{
        const list=g.rows.filter(t=>Boolean(t.refs[0].node)===(i===0));
        return {主引:name,判读:list.length,直接:list.filter(t=>!t.manual).length,校读:list.filter(t=>t.manual).length};
    });
    return {summary:g.summary(),bySource,byField,counts,diff,rows};
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
    const {rows,...report}=compare();
    const target=process.argv[2];
    console.log(JSON.stringify(target?rows.filter(t=>target==='all'||t.组===target||t.判读[0]===target):report,null,2));
    if (report.diff.length) process.exitCode=1;
}
