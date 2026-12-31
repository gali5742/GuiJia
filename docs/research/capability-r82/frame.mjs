import { pathToFileURL } from 'node:url';
import { scan } from '../paired-path-evidence-r49/screen.mjs';

export const cues=/生[申酉]金|生隔绝之金|得丑土|生全|生金|生庚|生辛|养金|脆金|金埋|埋金|助金|滋金|被土生|赖土生|得土生/;
export const eligible=chart=>/[辰戌丑未]/.test(chart)&&/[庚辛申酉]/.test(chart);
export function extract(blocks) {
    return blocks.flatMap(({number,chart,chapter,passage})=>{
        const 四柱=({10507:'丁未|壬寅|甲子|丙寅',11723:'丁亥|辛亥|辛未|壬辰'})[number]??chart;
        const 入口=(eligible(四柱)?'形':'')+(cues.test(passage)?'词':'');
        return 入口?[{行:String(number),四柱,篇:chapter,入口}]:[];
    });
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
    const rows=extract(scan(process.argv[2]));
    console.log(Object.keys(rows[0]).join('\t'));
    for (const t of rows) console.log(Object.values(t).join('\t'));
}
