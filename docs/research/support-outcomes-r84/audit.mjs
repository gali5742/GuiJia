import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { decisionCounts, ratio } from '../decision-metrics.mjs';

export const read = name => table('../support-outcomes-r84/'+name+'.tsv');
export const frame = read('frame'), screen = read('screen'), timeline = read('timeline');
export const earlier = table('../environment-r83/paths.tsv').filter(t => t.实行 === '行');
export const carry = read('carry');
export const consulted = read('external');

export function admissions() {
    const cases = screen.filter(t => ['明','泛'].includes(t.取法)).map(t => ({
        来源:'词窗',号:'D'+t.行,阶段:t.阶段,施端:t.施端,受端:t.受端,伤判:t.伤判,外向实述:t.外向实述
    }));
    assert.deepEqual(carry.map(t => t.号),earlier.map(t => t.号));
    for (const r of carry) {
        const e = earlier.find(t => t.号 === r.号);
        if (r.处理 === '排') {
            assert(!['生','滋'].includes(e.动作));
            continue;
        }
        assert(['生','滋'].includes(e.动作));
        const duplicate = cases.find(t => t.号 === e.来源 && t.阶段 === e.阶段 && t.受端 === e.受者);
        if (r.处理 === '重') {
            assert(duplicate && duplicate.施端 === e.施者);
            continue;
        }
        assert(r.处理 === '纳' && !duplicate);
        cases.push({来源:e.来源.startsWith('D') ? '旧D' : '旧Q',号:e.来源,阶段:e.阶段,
            施端:e.施者,受端:e.受者,伤判:r.伤判,外向实述:r.外向实述});
    }
    return cases;
}

// Results are documentation of the source, never predictions for a new chart.
export function label(t,question) {
    if (question === '安') {
        assert(['未断','不伤','伤','组伤'].includes(t.伤判));
        if (t.伤判 === '不伤') return true;
        return t.伤判 === '伤' ? false : null;
    }
    assert.equal(question,'行');
    if (t.外向实述 === '未断') return null;
    if (t.外向实述 === '全无作用') return false;
    assert(['克时丙','制劫','生煞','解金水寒冻','生壬'].includes(t.外向实述));
    return true;
}

export function outcomes(rows) {
    return rows.map(t => {
        const show = q => ({true:'合',false:'反',null:'不可核'})[label(t,q)];
        return {...t,H安:show('安'),H行:show('行')};
    });
}
export function report(rows) {
    const primary = rows.filter(t => t.来源 === '词窗');
    const sets = {
        词窗:primary,
        定源:primary.filter(t => t.施端 !== '未指'),
        原局:primary.filter(t => t.阶段 === '原局'),
        岁运:primary.filter(t => t.阶段 !== '原局'),
        旧D:rows.filter(t => t.来源 === '旧D'),
        旧Q:rows.filter(t => t.来源 === '旧Q')
    };
    const results = [];
    for (const [group,items] of Object.entries(sets)) {
        for (const question of ['安','行']) {
            for (const prediction of [true,false]) {
                const values = items.map(t => ({id:t.号,prediction,verdict:label(t,question)}));
                const {N,D,L,d,c} = decisionCounts(values);
                const recall = sign => {
                    const xs = values.filter(t => t.verdict === sign);
                    return ratio(xs.filter(t => t.verdict === prediction).length,xs.length);
                };
                results.push({窗口:group,断言:(prediction?'H':'反')+question,出判:ratio(D,N),可核:ratio(L,N),
                    核内覆盖:ratio(d,L),对:c,错:d-c,弃判:L-d,不可核:N-L,明确正确:ratio(c,d),
                    有效命中:ratio(c,L),正例命中:recall(true),反例命中:recall(false),
                    不符:values.filter(x => x.verdict !== null && x.verdict !== prediction).map(x => x.id).join('/') || '-'});
            }
        }
    }
    return results;
}

// These checks test sufficiency of a time record, not a theory of when a function returns.
export function timeAudit(t) {
    const need = [];
    if (t.早判 !== '行') need.push('早段实作');
    if (t.中判 !== '明停') need.push('中段明停');
    if (t.后判 !== '复行') need.push('后段复行');
    if (t.对端 !== '同人同路') need.push('两端与动作同一');
    return {号:t.号,所问:t.所问功能,恢复所缺:need.join('/') || '齐备',
        维持证据:t.早判 === '行' && t.后判 === '仍行' && t.对端 === '同人同路' &&
            t.中判 !== '明停' ? '仍行' : '不足'};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const rows = ({ledger:outcomes(admissions()),results:report(admissions()),time:timeline.map(timeAudit)})[process.argv[2] ?? 'results'];
    console.log(Object.keys(rows[0]).join('\t'));
    for (const row of rows) console.log(Object.values(row).join('\t'));
}
