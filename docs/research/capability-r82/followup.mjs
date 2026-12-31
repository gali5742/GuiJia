import { pathToFileURL } from 'node:url';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { extract } from './frame.mjs';

// After scoring, inspect other word orders. Keep the original frame, labels and denominators unchanged.
export function followup(blocks) {
    const extra = /.{0,6}(?:[庚辛金申酉].{0,6}(?:逢生|得生|生扶|生助|之生|不生|无生)|[辰丑戌未土].{0,6}生.{0,3}[庚辛金申酉]|[辰丑戌未土].{0,6}(?:不能生|不生)).{0,8}/g;
    const text = new Map(blocks.map(b => [String(b.number), b.passage]));
    return extract(blocks).filter(t => t.入口 === '形').flatMap(({行,四柱}) => {
        const snippets = text.get(行).match(extra);
        return snippets ? [{行,四柱,补检:snippets.join('/')}] : [];
    });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const rows = followup(scan(process.argv[2]));
    console.log(Object.keys(rows[0]).join('\t'));
    for (const row of rows) console.log(Object.values(row).join('\t'));
}
