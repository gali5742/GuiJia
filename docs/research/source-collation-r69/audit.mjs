import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { paths } from '../support-paths-r68/design.mjs';
import { scores } from '../support-paths-r68/audit.mjs';
import { inventory } from '../food-control-r57/screen.mjs';

function table(name) {
    const [keys,...rows] = readFileSync(new URL(name+'.tsv',import.meta.url),'utf8')
        .trimEnd().split(/\r?\n/).map(line=>line.split('\t'));
    return rows.map((cols,i)=>{
        if (cols.length!==keys.length || cols.includes('')) throw Error(name+' row '+(i+2));
        return Object.fromEntries(keys.map((k,j)=>[k,cols[j]]));
    });
}

export const witnesses = table('witnesses'), cases = table('collation'), claims = table('evidence');
export const at = line => cases.find(r=>r.行===String(line));

// No inference across editions, stages or levels. A missing statement is not a denial.
export function verdict(source,line,level,stage,from,action,to) {
    const hits = claims.filter(t=>t.本===source && t.定位===String(line) && t.层次===level &&
        t.阶段===stage && t.施者===from && t.作用===action && t.对象===to);
    if (hits.length>1) throw Error('Ambiguous statement '+line);
    return hits[0]?.判语 ?? '无记录';
}

// Only the manually bound, original-period stem comparisons can challenge R68 A.
// No scoring of generic elements, hypothetical changes or explanations from a different author.
export function trial() {
    return claims.filter(t=>t.比较!=='-').map(t=>{
        const id = +t.定位, chart = at(id).四柱, edge = t.施者+'→'+t.对象;
        if (t.本!=='D' || t.层次!=='明干' || t.阶段!=='原局' || t.作用!=='生' ||
            !['直称','语境','唯一火'].includes(t.比较) || !['能','行','否'].includes(t.判语))
            throw Error('Outside comparison '+edge);
        const probe = paths(chart).find(p=>p.edge===edge);
        if (!probe) throw Error('Unbound '+edge);
        if (t.比较==='唯一火') {
            const fires = Object.keys(inventory(chart)).filter(k=>/[丙丁]$/.test(k));
            if (fires.length!==1 || fires[0]!==t.对象) throw Error('Ambiguous fire '+id);
        }
        const {edge:_,...predictions} = probe;
        return {id,chart,edge,predictions,verdict:t.判语!=='否',status:t.判语,binding:t.比较};
    });
}

export function panels() {
    const rows = trial();
    return {全部:rows,去能力:rows.filter(t=>t.status!=='能'),
        去唯一火:rows.filter(t=>t.binding!=='唯一火'),仅直称:rows.filter(t=>t.binding==='直称')};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    const cmd = process.argv[2] ?? 'summary';
    if (cmd==='rows') {
        for (const r of trial()) console.log(JSON.stringify(r));
    } else if (cmd==='summary') {
        for (const [name,rows] of Object.entries(panels())) {
            console.log(name,'命中/已判 每造全对/造数 正负各对错待');
            for (const [k,s] of Object.entries(scores(rows)))
                console.log(k,s.c+'/'+s.d,s.allRight+'/'+s.families,s.buckets.map(b=>b.length).join('/'));
        }
    } else if (at(cmd)) {
        console.log(at(cmd));
        for (const t of claims.filter(t=>t.定位===cmd)) console.log(Object.values(t).join(' '));
    } else throw Error('Expected summary, rows or a registered R24 line');
}
