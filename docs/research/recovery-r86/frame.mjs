import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { frame as charts } from '../downstream-r85/audit.mjs';

const stems='甲乙丙丁戊己庚辛壬癸', branches='子丑寅卯辰巳午未申酉戌亥';
const element = c => stems.includes(c) ? Math.floor(stems.indexOf(c)/2)
    : [4,2,0,0,2,1,1,2,3,3,2,4][branches.indexOf(c)];
export function form(day,period) {
    if (!stems.includes(day) || !/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/.test(period)) throw Error(period);
    return [...period].map(c=>'同制财阻援'[(element(c)-element(day)+5)%5]).join('');
}
export function windows(file) {
    const lines=readFileSync(file,'utf8').split(/\r?\n/);
    const blocks=scan(file);
    return charts.flatMap(t=>{
        const n=Number(t.行), cols=t.四柱.split('|'), day=cols[2][0];
        const byType=i=>cols.flatMap((c,k)=>(element(c[0])-element(day)+5)%5===i?['年月日时'[k]+c[0]]:[]);
        if (!byType(3).length) return [];
        const prefix=lines.slice(n-30,n-1).map(s=>s.trim()).join('');
        const key=t.四柱.replaceAll('|','');
        if (!prefix.includes(key)) throw Error(t.行);
        const luck=prefix.split(key).at(-1);
        const terms=luck.match(/[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/g)||[];
        if (terms.join('')!==luck || !terms.length) throw Error(t.行+luck);
        const p=blocks.find(b=>b.number===n).passage;
        return terms.flatMap((运,i)=>p.includes(运)?[{
            号:'D'+n+运,四柱:t.四柱,序:String(i+1),运,原施:'日'+day,原阻:byType(3)[0],
            生向:byType(1)[0]||'-',克向:byType(2)[0]||'-',运形:form(day,运)
        }]:[]);
    });
}
export function external(file) {
    const bytes=readFileSync(file);
    if (createHash('sha256').update(bytes).digest('hex')!=='2723f992b0c90f45a5762ebaff11e8c8b83df1ded4dba7af38df62731734d63b') throw Error('F digest');
    return bytes.toString('utf8').split(/\r?\n/).map(l=>l.replace(/<[^>]*>/g,''));
}
export function hits(id,p) {
    const words=p.match(/助起|扶起|生起|救起|复起|复生|复旺|克去|冲去|制去|合去|去病|去其|去尽|去净|扫尽|去掉|去[甲乙丙丁戊己庚辛壬癸金木水火土]|复作|复发|复行|仍能|始能/g);
    return words && p.includes('运') ? [{号:id,词:words.join('/')}] : [];
}
export const selectD=file=>scan(file).flatMap(t=>hits('D'+t.number,t.passage));
export const selectF=file=>external(file).flatMap((p,i)=>hits('F'+(i+1),p));
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const [, ,mode,d,f]=process.argv;
    const rows=mode==='windows'?windows(d):[...selectD(d),...selectF(f)];
    console.log(Object.keys(rows[0]).join('\t'));
    for (const r of rows) console.log(Object.values(r).join('\t'));
}
