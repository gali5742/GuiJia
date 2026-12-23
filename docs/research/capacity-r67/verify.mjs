import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { build } from '../receiving-support-r65/graph.mjs';
import { exposure } from '../theory-synthesis-r66/audit.mjs';
import { panels, relative, scores, conflicts, paired, screen, water } from './audit.mjs';

const graph = build(), seen = exposure(graph).index;
const p = panels(graph), {frame,claims,passages,木日:w,制水:e} = p;
assert.deepEqual([frame.length,claims.length,passages.length],[158,90,19]);
assert.equal(new Set(frame.map(t=>t.行)).size,frame.length);
assert.equal(frame.filter(t=>t.入口 === '补读').length,12);
assert.deepEqual(new Set(frame.filter(t=>t.入口 !== '-').map(t=>t.行)),new Set(claims.map(t=>t.行)));
for (const t of frame) {
    assert.ok(seen.has(t.四柱));
    assert.equal(t.木日,water(t.四柱) || '-');
}
assert.equal(w.flatMap(r=>r.lines).length,109);
assert.deepEqual(['透水','支见亥子','仅藏'].map(k=>w.filter(r=>r.入口===k).length),[54,29,22]);
assert.deepEqual(w.filter(r=>r.lines.length>1).map(r=>r.lines),[[3134,9925],[4114,9275],[10185,12909],[10507,10527]]);
assert.deepEqual(w.filter(r=>r.verdict!==null).map(r=>r.lines),[[9625],[10141],[11819],[11839]]);
assert.deepEqual(['本柱重根位','时支木','多处'].map(k=>w.filter(r=>r.predictions[k]!==r.predictions.本柱).length),[18,53,26]);
assert.deepEqual(paired(w,'多处','本柱')[3],['R11839']);
assert.deepEqual(scores(p.他位木).本柱重根位.buckets[1],['R11063']);
assert.deepEqual(scores(p.跨元素).本柱.buckets[4],['R12375']);
assert.deepEqual(scores(p.宽读).本柱.buckets[1],['R65-R10557-e']);
assert.deepEqual(scores(w).本柱.buckets,[['R11819'],[],[],['R9625','R10141','R11839'],[],[]]);
assert.deepEqual(scores(e).一律能.buckets[0],[1890,2606,4926,5392,8741,8811,9023,9905,12763,12935]);
assert.deepEqual(scores(e).一律能.buckets[4],[2626,3430,3740,5618,7527,10427]);
assert.deepEqual(paired(e,'一律能','有戌')[1],[1890,2606,9023,9905]);
assert.deepEqual(paired(e,'有戌','相对')[1],[3740,5392]);
const metrics = ({N,D,L,d,c})=>[N,D,L,d,c];
assert.deepEqual(metrics(scores(e).相对),[53,23,16,6,3]);
assert.deepEqual(metrics(scores(e).去生源),[53,37,16,10,3]);
assert.deepEqual(metrics(scores(w).相对),[105,35,4,1,1]);
assert.deepEqual(metrics(scores(w).去生源),[105,74,4,0,0]);
assert.deepEqual(['去组合','含火土','含培木','补两断'].map(k=>metrics(scores(p[k]).有戌).slice(2)),
    [[14,14,12],[17,17,13],[17,17,13],[18,18,13]]);
assert.equal(relative([1,0],[1,0]),null);
assert.equal(relative([1,0],[0,1]),null);
assert.equal(relative([1,1],[0,1]),true);
assert.equal(relative([0,1],[1,1]),false);
assert.deepEqual(conflicts(e),[[2626,1890],[2626,2606],[2626,4926],[2626,5392],[2626,9905],
    [3430,8741],[3430,12763],[3740,2606],[5618,5392]]);
assert.equal(conflicts(p.去组合).length,7);
const actions = n=>claims.filter(t=>t.行===n && t.阶段==='原局').map(t=>t.作用+t.对象+t.判语);
assert.deepEqual(actions(3430),['蓄水能','制水不能']);
assert.deepEqual(actions(12783),['泄水能','制土不能']);
assert.deepEqual(actions(10945),['激水行']);
assert.deepEqual(actions(6184),['伤己土行']);
assert.deepEqual(actions(8741),['制水能','纳水能']);
assert.deepEqual(actions(2626),['制水不能','泄火能']);
assert.deepEqual(actions(10427),['生金能','制水不能']);
assert.deepEqual(actions(9023),['制水能','生金能']);
assert.deepEqual(actions(8761),['制水能','生木不能']);
assert.equal(claims.filter(t=>t.阶段==='原局' && t.作用==='蓄').length,20);

if (process.argv[2]) {
    const blocks = scan(process.argv[2]);
    assert.equal(blocks.length,511);
    assert.deepEqual(screen(blocks),frame);
    const lines = readFileSync(process.argv[2],'utf8').split(/\r?\n/);
    for (const t of [...claims,...passages]) {
        assert.ok(lines[t.行-1].includes(t.短引),t.行 + ' ' + t.短引);
        if (t.声音) {
            assert.ok(lines[t.行-1].includes(t.声音 === '任氏' ? '任氏曰' : '原注'));
            assert.equal(lines.slice(0,t.行).reverse().find(l=>/^[一二三四五六七八九十]+、\S+$/.test(l)),t.篇);
        }
    }
}
console.log('R67: 19 theory excerpts, 90 case readings, 53 cue hits, 105 wood charts, 0 holdouts.');
