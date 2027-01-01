import { pathToFileURL } from 'node:url';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { distinctCharts } from '../contrasts-r87/frame.mjs';
import { external } from '../recovery-r86/frame.mjs';
import { print } from '../transformation-r88/frame.mjs';

const element=c=>Math.floor('甲乙丙丁戊己庚辛壬癸'.indexOf(c)/2);
export function questions(chart,ids) {
    const actors=chart.split('|').map((p,i)=>'年月日时'[i]+p[0]);
    return actors.flatMap((受者,i)=>{
        const step=a=>(element(受者[1])-element(a[1])+5)%5;
        const groups=[1,2].map(n=>actors.filter(a=>step(a)===n));
        if (!groups.every(g=>g.length) || groups.some(g=>g.length>2)) return [];
        const j=groups.findIndex(g=>g.length===2);
        if (j<0) return [];
        const [甲源,乙源]=groups[j];
        const dist=a=>Math.abs('年月日时'.indexOf(a[0])-i);
        const 差=dist(甲源)-dist(乙源);
        return [{号:'D'+ids[0],行:ids.join('/'),四柱:chart,受者,同路:'生克'[j],甲源,乙源,
            异路:'克生'[j],丙源:groups[1-j][0],重字:甲源[1]===乙源[1]?'是':'否',较近:差===0?'等':差<0?'甲':'乙'}];
    });
}
export const frame=file=>[...distinctCharts(file)].flatMap(([c,ids])=>questions(c,ids));
const cue=/代[之其为而替用]|替[代其]|另有|复[有得见生]|又[得有见].{0,8}[生助制克冲合]|[生克助制冲合].{0,9}(?:又|亦|同|并|皆|俱|齐)[生助克制冲合]|并[生克制冲合]|[俱皆同齐共][来能可]?[生克制冲合]|救应|接续/;
function select(号,s) {
    const match=s.match(cue);
    return match?[{号,检词:match[0]}]:[];
}
export const selectD=file=>scan(file).flatMap(t=>select('D'+t.number,t.passage));
export const selectF=file=>external(file).flatMap((s,i)=>select('F'+(i+1),s));
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const [, ,mode,d,f]=process.argv;
    print(mode==='frame'?frame(d):[...selectD(d),...selectF(f)]);
}
