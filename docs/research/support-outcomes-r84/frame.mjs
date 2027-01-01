import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { pathToFileURL } from 'node:url';

export function extract(file) {
    return scan(file).flatMap(t => {
        const hits = t.passage.match(/得生|逢生|受生|生扶|扶起|生起|助起|复生|再生|转旺|复旺|复能|仍能|复得/g);
        // R78 verified the column shift in D11723 against the scan, p.459.
        const chart = t.number === 11723 ? '丁亥|辛亥|辛未|壬辰' : t.chart;
        return hits ? [{行:String(t.number),四柱:chart,篇:t.chapter,词:hits.join('/')}] : [];
    });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const rows = extract(process.argv[2]);
    console.log(Object.keys(rows[0]).join('\t'));
    for (const row of rows) console.log(Object.values(row).join('\t'));
}
