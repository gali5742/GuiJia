// Run from any directory: node docs/research/yi-geng-r45/score.mjs [path/to/r24-primary.txt]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decisionCounts, ratio } from '../decision-metrics.mjs';

function table(name, columns) {
    const [header, ...lines] = readFileSync(new URL(name, import.meta.url), 'utf8').trimEnd().split(/\r?\n/);
    assert.equal(header, columns.join('\t'));
    return lines.map(line => {
        const cells = line.split('\t');
        assert.equal(cells.length, columns.length);
        return Object.fromEntries(columns.map((col, i) => [col, cells[i]]));
    });
}

function predict(chart) {
    const pillars = chart.split('|');
    const stems = pillars.map(pillar => pillar[0]);
    const branches = pillars.map(pillar => pillar[1]);
    const yi = stems.indexOf('乙'), geng = stems.indexOf('庚');
    if (yi < 0 || geng < 0 || stems.lastIndexOf('乙') !== yi || stems.lastIndexOf('庚') !== geng)
        return ['待定', '对象不唯一或缺失'];
    if (Math.abs(yi - geng) !== 1) return ['待定', '隔位超出假设'];
    const metal = branches.some(branch => ['申', '酉'].includes(branch));
    const seatedWood = ['卯', '未'].includes(branches[yi]);
    if (metal && seatedWood) return ['待定', '两个信号并见'];
    if (metal) return ['化金', '仅见申酉信号'];
    if (seatedWood) return ['不化', '仅见乙坐卯未信号'];
    return ['待定', '两个信号均缺'];
}

const blind = table('blind.tsv', ['四柱','篇目及底稿行号','分组','已见位置','预测','预测依据']);
const reviews = table('adjudication.tsv', ['四柱','原文判读','指认对象','核对短引','判读理由']);
const labels = new Map(reviews.map(r => [r.四柱,r]));
assert.equal(new Set(blind.map(r => r.四柱)).size, blind.length);
assert.equal(labels.size, reviews.length);
assert.deepEqual([...labels.keys()].sort(), blind.map(r => r.四柱).sort());

if (process.argv[2]) {
    const source = readFileSync(process.argv[2]);
    assert.equal(createHash('sha256').update(source).digest('hex'), 'a8258ed233e441f5d7c24c9b4721284229ccea79112a89669c4e682b8e8d6fca');
    const observed = new Map();
    let chapter = '', block = [], start = 0;
    const lines = source.toString('utf8').split(/\r?\n/);
    for (const [i,raw] of [...lines,'END'].entries()) {
        const line = raw.trim();
        if (!line) continue;
        if (/^(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])+$/.test(line)) {
            if (!block.length) start = i + 1;
            block.push(line);
            continue;
        }
        if (block.length >= 4 && block.slice(0,3).every(p => p.length === 2) && [2,4].includes(block[3].length)) {
            const pillars = block.slice(0,4).map(p => p.slice(0,2));
            const stems = pillars.map(p => p[0]);
            if (stems.includes('乙') && stems.includes('庚')) {
                const key = pillars.join('|');
                const hits = observed.get(key) || [];
                if (!hits.length) assert.ok(line.includes(labels.get(key)?.核对短引), key + ' excerpt');
                hits.push(chapter + '@' + start);
                observed.set(key,hits);
            }
        }
        block = [];
        if (/^[一二三四五六七八九十]+、\S+$/.test(line)) chapter = line;
    }
    assert.equal(observed.size, blind.length);
    for (const r of blind) assert.equal(observed.get(r.四柱).join('；'),r.篇目及底稿行号);
}
for (const r of blind) assert.deepEqual(predict(r.四柱), [r.预测,r.预测依据],r.四柱);
const independent = blind.filter(r => r.分组 === '独立');
const outcomes = new Set(['化金','不化']);
assert.equal(independent.length, 41);

function score(method, sensitivity) {
    const observations = [];
    const counts = {};
    for (const row of independent) {
        const stems = row.四柱.split('|').map(p => p[0]);
        const unique = ['乙','庚'].every(x => stems.filter(y => y === x).length === 1);
        const guess = method === 'H1' ? row.预测 : (unique ? '化金' : '待定');
        let label = labels.get(row.四柱).原文判读;
        if (sensitivity && label === '版本待核') label = '不化';
        const known = outcomes.has(label), decided = outcomes.has(guess);
        observations.push({ prediction: decided ? guess : null, verdict: known ? label : null });
        const cell = [known ? label : '无法核验',guess].join(' / ');
        counts[cell] = (counts[cell] || 0) + 1;
    }
    const { N,D,L,d,c } = decisionCounts(observations);
    return { N,D,L,d,c,正确:c,错误:d-c,可核验待定:L-d,全体覆盖率:ratio(D,N),可核验覆盖率:ratio(d,L),
        明确判断正确率:ratio(c,d),有效命中率:ratio(c,L),交叉表:counts };
}
for (const [sensitivity,method,expected] of [
    [false,'H1',[41,9,4,2,2]], [false,'唯一即猜化',[41,34,4,3,2]],
    [true,'H1',[41,9,5,2,2]], [true,'唯一即猜化',[41,34,5,4,2]]
]) {
    const result = score(method,sensitivity);
    const {N,D,L,d,c} = result;
    assert.deepEqual([N,D,L,d,c],expected,method);
    console.log(sensitivity ? '异文敏感性' : '主分析',method,result);
}
