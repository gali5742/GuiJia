import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {panel} from '../liuyao-binding-reliability-v01/data.mjs';
import * as architecture from '../liuyao-architecture-comparison-v01/data.mjs';
import {draw, pools, natural, history} from '../liuyao-composition-v01/data.mjs';

const relations = ['repeat', 'ref', 'out', 'context'];
const normalize = t => t.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu, '');

function annotated(source, rel, split) {
  const {family, topic, kind} = source;
  const marks = [];
  let removed = 0;
  const text = source[rel].replace(/([abpr])\{([^}]+)\}/gu, (match, key, word, offset) => {
    const start = offset - removed;
    removed += match.length - word.length;
    const k = 'ab'.includes(key) ? 'object' : 'result';
    marks.push({k, key, start, end: start + word.length});
    return word;
  });
  assert(!/[{}]/.test(text));
  const multi = rel === 'out' || rel === 'ref';
  const separators = text.replace(/[？。！]+$/u,'').match(/[，。？！、；]+/gu)?.length ?? 0;
  const shape = ['无标点','二段','三段及以上'][Math.min(2, separators)];
  const row = {id: [split,family,rel].join('/'), family, topic, kind, rel, text, multi, shape};
  if (split === 'calibration' || rel === 'context') {
    assert.equal(marks.length, 0);
    return row;
  }
  const keys = marks.map(m => m.key).join('');
  assert(({repeat:['apap','app'], ref:['apbp','apb'], out:['apar','apr']})[rel].includes(keys), text);
  // An elided argument points back to its first literal mention.
  const second = marks.length === 4 ? [2,3] : marks[2].k === 'object' ? [2,1] : [0,2];
  return {...row, marks, links:[[0,1],second]};
}

export function authored(split) {
  const list = JSON.parse(readFileSync(new URL('./' + split + '.json', import.meta.url)));
  return list.flatMap(f => relations.map(rel => annotated(f,rel,split)));
}

export const training = () => [...draw(pools(),50), ...authored('training').map(r => ({...r,source:'new'}))];
export const regression = () => [
  ...history(), ...natural('evaluation').map(r => ({...r,panel:'composition120'}))
];

export function audit() {
  const p = pools();
  const prior = [...p.old,...p.controlled,...p.free,...regression(),...panel('calibration'),
    ...architecture.panel('calibration'),...natural('calibration')];
  const grams = s => new Set(Array.from(s).slice(2).map((_,i) => s.slice(i,i+3)));
  const seen = new Set(prior.map(r => normalize(r.text)));
  const families = new Set(prior.map(r => r.family));
  const bank = [...seen].map(s => ({tokens:grams(s)}));
  const forbidden = new Set(regression().map(r => normalize(r.text)));
  for (const r of training()) assert(!forbidden.has(normalize(r.text)));
  assert.equal(regression().length,2260);
  for (const split of ['training','calibration','evaluation']) {
    const rows = authored(split);
    assert.equal(rows.length,split === 'training' ? 40 : 120);
    assert.equal(new Set(rows.map(r => r.topic)).size,10);
    const ids = new Set(rows.map(r => r.family));
    assert.equal(ids.size,rows.length/4);
    for (const id of ids) {
      assert(!families.has(id),id);
      families.add(id);
    }
    for (const r of rows) {
      const key = normalize(r.text);
      assert(!seen.has(key),r.text);
      seen.add(key);
      const tokens = grams(key);
      for (const other of bank) {
        if (other.family === r.family) continue;
        let overlap = 0;
        for (const t of tokens) if (other.tokens.has(t)) overlap++;
        assert(overlap/(tokens.size+other.tokens.size-overlap) < .82,r.text);
      }
      bank.push({family:r.family,tokens});
    }
    console.log(split,ids.size,rows.length);
  }
}
