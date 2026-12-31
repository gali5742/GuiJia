import assert from 'node:assert/strict';
import { table } from '../relation-evidence-r47/graph.mjs';

export const read = name => table('../capability-r82/' + name + '.tsv');
const edition = table('../source-collation-r69/witnesses.tsv').find(t => t.本 === 'R');
const vocabulary = {
    能力: [['生','蓄','养'], ['能','不能','本可','本难','未断']],
    作用: [['生','养'], ['行','未行','未断']],
    损益: [['伤'], ['伤尽']],
    关系: [['合'], ['成','未断']],
    合化: [['化'], ['成']],
    干预: [['阻'], ['受阻']]
};

export function checkPredicate(r) {
    const pair = vocabulary[r.维度];
    assert(pair?.[0]?.includes(r.动作), r.号 + ' 动作');
    assert(pair[1].includes(r.判词), r.号 + ' 判词');
}

export function members(value, chart) {
    const group = value.startsWith('组:');
    const parts = group ? value.slice(2).split('+') : [value];
    assert(!group || parts.length >= 2);
    assert.equal(new Set(parts).size, parts.length);
    for (const p of parts) {
        const column = chart.split('|')['年月日时'.indexOf(p[0])];
        assert(p.length === 2 && column?.includes(p[1]), '柱位 ' + p);
    }
    return parts;
}

// Only manually reviewed statements from this edition. Never extract labels from prose.
export function intake(frame, rows) {
    const byLine = new Map(frame.map(t => [t.行,t]));
    const approved = new Map();
    assert(edition.资料 && edition.形态 && edition.声音);
    for (const r of rows) {
        for (const key of '号 行 阶段 语境 维度 主体 动作 对象 判词 归因 口径 短引 限定'.split(' '))
            assert(r[key]?.trim() && r[key] !== '-', r.号 + ' 缺 ' + key);
        const f = byLine.get(r.行);
        assert(f?.篇 && f.入口.includes('词') && !approved.has(r.号));
        assert(['原局/本案','原局/本可','庚辰年/回说原局'].includes(r.阶段 + '/' + r.语境));
        assert(['能力','实述','附读','旁证'].includes(r.口径));
        checkPredicate(r);
        function ref(value, dimension, verdict) {
            const prior = approved.get(value.slice(1));
            assert(value.startsWith('@') && prior?.行 === r.行 && prior.阶段 === r.阶段 &&
                prior.语境 === r.语境 && prior.维度 === dimension && prior.判词 === verdict && prior.可查询,
                r.号 + ' 引用');
            return prior;
        }
        if (r.维度 === '干预' || r.维度 === '合化') {
            const relation = ref(r.主体, '关系', '成');
            if (r.维度 === '合化') assert(/^产:[木火土金水]$/.test(r.对象));
            else {
                const path = ref(r.对象, '能力', '不能');
                assert([relation.主体,relation.对象].includes(path.主体));
            }
        } else {
            if (r.主体 !== '未指') members(r.主体, f.四柱);
            if (r.对象 !== '未指' && !/^类:[木火土金水壬]$/.test(r.对象)) members(r.对象, f.四柱);
            if (r.维度 === '关系') assert(r.主体 !== r.对象 && !r.对象.startsWith('类:'));
        }
        const 可查询 = ![r.主体,r.对象].includes('未指');
        if (r.口径 !== '旁证') {
            assert(可查询 && r.动作 === '生' && /^(类:金|[年月日时][庚辛申酉])$/.test(r.对象));
            const chars = members(r.主体,f.四柱).map(x => x[1]);
            assert(new Set(chars).size === 1 && '辰丑未戌'.includes(chars[0]));
            assert((r.维度 === '能力' && ['能','不能'].includes(r.判词) && r.口径 !== '实述') ||
                (r.维度 === '作用' && r.判词 === '行' && r.口径 !== '能力'));
            if (r.口径 !== '附读') assert(r.阶段 === '原局' && r.语境 === '本案');
        }
        approved.set(r.号, {...r,...f,资料:edition.资料,版本:edition.形态,声音:'任氏评例',可查询});
    }
    return [...approved.values()];
}
