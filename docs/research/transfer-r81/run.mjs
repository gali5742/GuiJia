import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { record } from '../evidence-graph-r80/records.mjs';
import { columns, project } from '../evidence-graph-r80/project.mjs';
import { sample, manifest, read, signature } from './frame.mjs';

export function checked() {
    assert.equal(signature(['records','project'].map(k=>'../evidence-graph-r80/'+k+'.mjs')),
        '76a697a718fa4246011e14c23f3694247f8228d8077f9daa14836c6565ceaec0','R80 reader changed');
    const {panel}=sample();
    assert.deepEqual(manifest(panel),read('panel'));
    return panel;
}
export function attempt(t) {
    const s={见证:t.id,案:t.origin,四柱:t.chart};
    let phase='定位',claim={},error='-';
    try {
        const r=record(s,t.ref);
        if(!isDeepStrictEqual(r.node??r.row,t.raw)) throw Error('Different source row');
        phase='投影';
        const item={号:t.id,取项:t.part,s,refs:[r]};
        claim=project(item,[item]);
        phase='已读';
    } catch(e) {
        error=e.message;
    }
    return {号:t.id,进度:phase,...Object.fromEntries(columns.map(k=>[k,claim[k]||'-'])),异常:error};
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
    const results=checked().map(attempt);
    console.log(Object.keys(results[0]).join('\t'));
    for(const r of results) console.log(Object.values(r).join('\t'));
}
