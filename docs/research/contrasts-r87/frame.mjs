import { pathToFileURL } from 'node:url';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { external } from '../recovery-r86/frame.mjs';

const corrections={10487:'己巳|甲戌|戊寅|丙辰',10507:'丁未|壬寅|甲子|丙寅',11723:'丁亥|辛亥|辛未|壬辰'};
const stems='甲乙丙丁戊己庚辛壬癸';
const plain=c=>c.replaceAll('|','');
const positions='年月日时';
export const top=c=>c.split('|').map(p=>p[0]).join('');
export function difference(a,b) {
    const x=[...plain(a)], y=[...plain(b)];
    const slots=x.flatMap((v,i)=>v===y[i]?[]:[positions[i>>1]+'干支'[i%2]+v+'→'+y[i]]);
    // Compare multisets, retaining multiplicity, without assigning move identities.
    const rest=y.slice();
    for (const c of x) {
        const i=rest.indexOf(c);
        if (i>=0) rest.splice(i,1);
    }
    return {异位:slots.length,异柱:a.split('|').filter((v,i)=>v!==b.split('|')[i]).length,
        换字:rest.length,月令:x[3]===y[3]?'同':'异',同干:top(a)===top(b)?'是':'否',差:slots.join('/')||'无'};
}
export function bindings(c) {
    return [...top(c)].flatMap((a,i)=>[...top(c)].flatMap((b,j)=>
        i<j && Math.abs(stems.indexOf(a)-stems.indexOf(b))===5?[positions[i]+a+positions[j]+b]:[]));
}
export function distinctCharts(file,correct=true) {
    const cases=new Map();
    for (const t of scan(file)) {
        const chart=(correct && corrections[t.number])||t.chart;
        if (!cases.has(chart)) cases.set(chart,[]);
        cases.get(chart).push(t.number);
    }
    return cases;
}
export function structure(file,correct=true) {
    const cases=distinctCharts(file,correct);
    const charts=[...cases.keys()];
    const pairs=[];
    for (const [i,b] of charts.entries()) for (const a of charts.slice(0,i)) {
        const one=a.split('|').filter((u,j)=>u!==b.split('|')[j]).length===1;
        const same=top(a)===top(b);
        if (!one && !same && [...a].sort().join('')!==[...b].sort().join('')) continue;
        pairs.push({左:cases.get(a).join('/'),右:cases.get(b).join('/'),甲造:a,乙造:b,...difference(a,b),
            同干五合:same?bindings(a).join('/')||'无':'-'});
    }
    return pairs;
}
const cue=/前造|上造|前命|前局|上命|前两|彼造|两造|二造|两命|二命|只换|一字之|一字不|相差|前一造|与前|彼则|前则|前者|彼以|较前|异曲|大同小异|此两局|换一|换了|一字易|一字改|同上|上二|前二/;
export function mentions(d,f) {
    const pick=(id,p)=>cue.test(p)?[{号:id,检词:p.match(cue)[0]}]:[];
    return [...scan(d).flatMap(t=>pick('D'+t.number,t.passage)),
        ...(f?external(f):[]).flatMap((p,i)=>pick('F'+(i+1),p))];
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const [, ,mode,d,f]=process.argv;
    const rows=mode==='frame'?structure(d):mentions(d,f);
    console.log(Object.keys(rows[0]).join('\t'));
    for (const r of rows) console.log(Object.values(r).join('\t'));
}
