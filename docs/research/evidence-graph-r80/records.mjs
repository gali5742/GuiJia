// Only bibliographic scope and pre-R79 records enter the reader.
import { readdirSync } from 'node:fs';
import { table } from '../relation-evidence-r47/graph.mjs';
import { build } from '../receiving-support-r65/graph.mjs';

export const read=file=>table('../evidence-graph-r80/'+file+'.tsv');
export const selection=read('selection');
export const witnesses=table('../semantics-r79/sources.tsv');
const folders=new Map(readdirSync(new URL('../',import.meta.url))
    .filter(n=>/-r(6[7-9]|7[0-8])$/.test(n)).map(n=>[n.slice(-2),n]));
const graph=build(), tables=new Map();

export function record(s,ref) {
    if (ref.startsWith('R')) {
        const data=s.四柱==='-'?graph.statements[s.案]:graph.charts[s.四柱];
        const node=data?.[ref];
        const evidence=node?.kind==='evidence'?node:data?.[node?.refs.evidence];
        if (!evidence?.quote) throw Error('Missing graph record '+ref);
        // Resolve referenced structure, retaining the old IDs and endpoint types.
        const related={};
        function expand(n) {
            for (const key of Object.values(n.refs??{}).flat()) {
                if (!data[key]) throw Error('Missing reference '+key);
                if (key===ref||Object.hasOwn(related,key)) continue;
                related[key]=data[key];
                expand(data[key]);
            }
        }
        expand(node);
        // Legacy optional properties (e.g. anchors: undefined) have no JSON value.
        // Omit only absent properties, preserving explicit nulls and empty strings.
        return JSON.parse(JSON.stringify({ref,node,evidence,related}));
    }
    const [,round,name,where]=ref.match(/^(\d+)\.(\w+)\.(.+)$/)??[];
    if (!folders.has(round)) throw Error('Unknown source '+ref);
    const file=folders.get(round)+'/'+name+'.tsv';
    if (!tables.has(file)) tables.set(file,table('../'+file));
    const [id,...filters]=where.split('~');
    const rows=tables.get(file).filter(r=>Object.values(r)[0]===id&&filters.every(f=>Object.values(r).includes(f)));
    if (rows.length!==1) throw Error('Ambiguous or missing '+ref);
    const [row]=rows, chart=row.四柱??row.原造??row.四柱或设式;
    const origin=({67:'D'+row.行,68:'D'+row.id,69:'D'+row.定位,70:row.编号,71:'D'+row.案,
        72:'D'+row.定位,73:'D'+row.定位,78:row.本??row.号})[round]??row.号.split('.')[0];
    if (origin!==s.案||(chart&&chart!==s.四柱)) throw Error('Crossed case '+ref);
    return {ref,file,row};
}

export function collect() {
    return selection.map(p=>{
        const s=witnesses.find(w=>w.见证===p.号.replace(/\d+$/,''));
        if (!s) throw Error('Missing witness '+p.号);
        return {...p,s,refs:p.来源.split(',').map(ref=>record(s,ref))};
    });
}
