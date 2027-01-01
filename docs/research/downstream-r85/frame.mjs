import { pathToFileURL } from 'node:url';
import { scan } from '../paired-path-evidence-r49/screen.mjs';

const stems='甲乙丙丁戊己庚辛壬癸', elements='木火土金水';
export function order(chart) {
    const cols=chart.split('|');
    const kinds=cols.map(c => Math.floor(stems.indexOf(c[0])/2));
    if (kinds.length !== 4 || kinds.includes(-1) || new Set(kinds).size !== 4) return null;
    const gap=[0,1,2,3,4].find(i => !kinds.includes(i));
    const cycle=[1,2,3,4].map(d => (gap+d)%5);
    const actors=cycle.map(i => {
        const p=kinds.indexOf(i);
        return '年月日时'[p]+cols[p][0];
    });
    return {次序:cycle.map(i => elements[i]).join(''),四干:actors.join('/')};
}
export function extract(file) {
    const frames=new Map();
    for (const t of scan(file)) {
        const chart=({10507:'丁未|壬寅|甲子|丙寅',11723:'丁亥|辛亥|辛未|壬辰'})[t.number] ?? t.chart;
        const shape=order(chart);
        if (!shape) continue;
        if (frames.has(chart)) frames.get(chart).行 += '/'+t.number;
        else frames.set(chart,{行:String(t.number),四柱:chart,篇:t.chapter,...shape});
    }
    return [...frames.values()];
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const rows=extract(process.argv[2]);
    console.log(Object.keys(rows[0]).join('\t'));
    for (const row of rows) console.log(Object.values(row).join('\t'));
}
