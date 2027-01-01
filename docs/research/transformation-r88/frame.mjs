import { pathToFileURL } from 'node:url';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { external } from '../recovery-r86/frame.mjs';
import { bindings, distinctCharts } from '../contrasts-r87/frame.mjs';

const stems='甲乙丙丁戊己庚辛壬癸', elements='木火土金水';
const index=c=>Math.floor(stems.indexOf(c)/2);
const action=(x,y)=>['','生','克','',''][(y-x+5)%5];
export function paths(chart,ids) {
    const pairs=bindings(chart);
    if (pairs.length!==1) return [];
    const pair=pairs[0], product=[2,3,4,0,1][stems.indexOf(pair[1])%5];
    return chart.split('|').flatMap((p,i)=>{
        const target='年月日时'[i]+p[0], to=index(p[0]);
        const after=action(product,to);
        if (pair.includes(target[0]) || !after) return [];
        return [pair.slice(0,2),pair.slice(2)].flatMap(source=>{
            const before=action(index(source[1]),to);
            if (!before) return [];
            return [{号:ids[0]+source+target,行:ids.join('/'),四柱:chart,配对:pair,原干:source,
                受者:target,拟产物:elements[product],原向:before,拟向:after,方向:before===after?'同':'异'}];
        });
    });
}
export const frame=file=>[...distinctCharts(file)].flatMap(([c,ids])=>paths(c,ids));
const cue=/合.{0,5}化|化[木火土金水]|化神|不化|真化|化气|合神|化象|假化|反生丙火|合而不/;
function pick(id,p) {
    const hit=p.match(cue);
    return hit?[{号:id,检词:hit[0]}]:[];
}
export const selectD=file=>scan(file).flatMap(t=>pick('D'+t.number,t.passage));
export const selectF=file=>external(file).flatMap((p,i)=>pick('F'+(i+1),p));
export function print(rows) {
    console.log(Object.keys(rows[0]).join('\t'));
    for (const row of rows) console.log(Object.values(row).join('\t'));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const [, ,mode,d,f]=process.argv;
    print(mode==='frame'?frame(d):[...selectD(d),...selectF(f)]);
}
