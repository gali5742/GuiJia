import { pathToFileURL } from 'node:url';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { distinctCharts } from '../contrasts-r87/frame.mjs';
import { read } from './audit.mjs';
import { print } from './frame.mjs';

export function catalog(file) {
    const index=new Map(scan(file).map(t=>['D'+t.number,t]));
    const charts=new Map([...distinctCharts(file)].flatMap(([c,ids])=>ids.map(n=>['D'+n,c])));
    return [...new Set(read('evidence').map(t=>t.号))].flatMap(号=>{
        if (!index.has(号)) return [];
        return [{号,篇:index.get(号).chapter,四柱:charts.get(号)}];
    });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) print(catalog(process.argv[2]));
