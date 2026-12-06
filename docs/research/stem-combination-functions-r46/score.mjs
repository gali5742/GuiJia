import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { paths } from './paths.mjs';
import { decisionCounts, ratio } from '../decision-metrics.mjs';

function readTable(name) {
    const [header, ...rows] = readFileSync(new URL(name, import.meta.url), 'utf8').trimEnd().split(/\r?\n/);
    const keys = header.split('\t');
    return rows.map(row => {
        const values = row.split('\t');
        assert.equal(values.length,keys.length,name);
        return Object.fromEntries(keys.map((key,i) => [key,values[i]]));
    });
}
const blind = readTable('blind.tsv'), annotations = readTable('adjudication.tsv');
const keyOf = r => [r.四柱,r.施者柱,r.合伴柱,r.受者柱,r.原功能].join('/');
const entries = new Map(annotations.map(r => [keyOf(r),r]));
assert.equal(entries.size,annotations.length);
const holdout = blind.filter(r => r.分组 === '独立');
assert.deepEqual([...entries.keys()].sort(),holdout.map(keyOf).sort());
const charts = new Map();
for (const row of blind) {
    const members = charts.get(row.四柱) || [];
    members.push(row);
    charts.set(row.四柱,members);
}
for (const [chart,rows] of charts) {
    assert.deepEqual(rows.map(row => [+row.施者柱,+row.合伴柱,+row.受者柱,row.原功能,row.预测]),
        paths(chart).map(({s,p,t,f,prediction}) => [s,p,t,f,prediction]));
}
if (process.argv[2]) {
    const source = readFileSync(process.argv[2]);
    assert.equal(createHash('sha256').update(source).digest('hex'),'a8258ed233e441f5d7c24c9b4721284229ccea79112a89669c4e682b8e8d6fca');
    const lines = source.toString('utf8').split(/\r?\n/);
    const scope = new Set(['九、干支总论','十二、八格','二十一、官杀','一、夫妻','五、何知章','十一、闲神','三十、燥湿','十九、合局']);
    const observed = new Map();
    let block = [], start = 0, chapter = '';
    for (const [i,raw] of [...lines,'END'].entries()) {
        const line = raw.trim();
        if (!line) continue;
        if (/^(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])+$/.test(line)) {
            if (!block.length) start = i+1;
            block.push(line);
            continue;
        }
        if (scope.has(chapter) && block.length>=4 && block.slice(0,3).every(p=>p.length===2) && [2,4].includes(block[3].length)) {
            const chart = block.slice(0,4).map(p=>p.slice(0,2)).join('|');
            if (paths(chart).length) {
                const hits = observed.get(chart) || [];
                hits.push({start,chapter,line});
                observed.set(chart,hits);
            }
        }
        block = [];
        if (/^[一二三四五六七八九十]+、\S+$/.test(line)) chapter = line;
    }
    assert.deepEqual([...observed.keys()].sort(),[...charts.keys()].sort());
    for(const [chart,rows] of charts) {
        const hits = observed.get(chart);
        for(const r of rows) {
            assert.equal(r.命例起行,hits.map(h=>h.start).join(','));
            assert.equal(r.篇目,hits[0].chapter);
            const label = entries.get(keyOf(r));
            if (label) assert.ok(hits.some(h=>h.line.includes(label.原文定位短引)),keyOf(r));
        }
    }
}

function count(rows, read) {
    const totals = {};
    for (const row of rows) {
        const key = read(row);
        totals[key] = (totals[key] || 0)+1;
    }
    return totals;
}
function score(rows,method) {
    const labeled = rows.filter(r=>r.原功能判读!=='未断');
    const { N,D,L,d,c } = decisionCounts(rows.map(r => {
        const guess = method(r);
        return { prediction: guess === '待定' ? null : guess, verdict: r.原功能判读 === '未断' ? null : r.原功能判读 };
    }));
    return { N,D,L,d,c,命盘:new Set(rows.map(r=>r.四柱)).size,有可核路径的命盘:new Set(labeled.map(r=>r.四柱)).size,
        全体覆盖:ratio(D,N),可核覆盖:ratio(d,L),
        明确判断正确率:ratio(c,d),有效命中:ratio(c,L),
        错误:d-c,可核待定:L-d,
        相合与功能同获核实:labeled.filter(r=>r.相合证据==='明断合').length,
        明言因合:labeled.filter(r=>r.归因于合==='明言因合').length,
        结果分布:count(rows,r=>r.原功能判读+' / '+method(r)) };
}
const all = holdout.map(row => ({...row,...entries.get(keyOf(row))}));
const strict = all.filter(r=>r.复核分组==='独立');
const broad = strict.map(r=>r.四柱==='甲辰|己巳|戊辰|乙卯' ? {...r,原功能判读:'未行',归因于合:'明言因合'} : r);
for(const [title,rows,method,expected] of [
    ['严格独立 H2',strict,r=>r.预测,[35,23,3,2,2]],['一律猜已行',strict,()=> '已行',[35,35,3,3,2]],
    ['一律猜未行',strict,()=> '未行',[35,35,3,3,1]],['含补记既见 H2',all,r=>r.预测,[36,23,4,2,2]],
    ['合杀留官宽读 H2',broad,r=>r.预测,[35,23,4,3,3]]
]) {
    const result = score(rows,method);
    const {N,D,L,d,c} = result;
    assert.deepEqual([N,D,L,d,c],expected,title);
    console.log(title,result);
}
