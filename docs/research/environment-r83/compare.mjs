import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { table } from '../relation-evidence-r47/graph.mjs';
import { panel, predict } from '../capability-r82/score.mjs';
import { decisionCounts, ratio } from '../decision-metrics.mjs';

export const read = name => table('../environment-r83/'+name+'.tsv');
export const review = read('review'), q = read('q'), paths = read('paths');
const old = panel();
const disagreements = old.filter(r => r.H3 !== r.H4);
export const lines = [...new Set(disagreements.flatMap(r => r.lines))].sort((a,b) => a-b);
const dry = /[未戌]/;
export const models = ['全肯','全否','H1','H3','H4'];
export function comparison(annotations = review, outside = q) {
    assert.deepEqual(annotations.map(t => t.行),lines);
    const local = disagreements.map(t => {
        const notes = annotations.filter(n => t.lines.includes(n.行));
        const active = notes.filter(n => ['直否','角色','附肯','附否'].includes(n.类别));
        assert(active.length <= 1);
        const kind = active[0]?.类别;
        if (kind) assert.equal(new Set(t.chart.match(/[未戌]/g)).size,1);
        if (kind === '角色') {
            assert.equal(t.branch,'戌');
            assert.equal(t.chart.split('|')[2],'乙酉');
            assert(active[0].锚词.includes('戌土生杀'));
        }
        const sign = ({直否:'否',角色:'肯',附肯:'肯',附否:'否'})[kind] ?? '-';
        const orig = t.claim && t.claim.口径 !== '附读' ? t.answer : '-';
        assert.equal(orig,kind === '直否' ? '否' : '-');
        if (t.claim) assert.equal(t.answer,sign);
        return {组:'D',定位:t.lines.map(k => 'D'+k).join('/'),四柱:t.chart,支:t.branch,
            依据:notes.map(n => n.类别).join('/'),原口径:orig,含角色:kind === '角色' ? sign : orig,
            限读:t.lines.includes('12849') ? '-' : (kind === '角色' ? sign : orig),加附:sign};
    });
    const other = outside.map(t => {
        const month = t.四柱.split('|')[1][1];
        assert(dry.test(month));
        assert(['泛生','泛链','别路','岁运','结果','异文'].includes(t.分类));
        return {组:'Q',定位:t.号,四柱:t.四柱,支:month,依据:t.分类,原口径:'-',含角色:'-',限读:'-',加附:'-'};
    });
    return [...local,...other].map(t => {
        const predicted = predict(t.四柱,t.支);
        return {...t,...Object.fromEntries(models.map(m => [m,predicted[m]]))};
    });
}
export function report(items) {
    const result = [];
    for (const [group,subset] of [['D',items.filter(t => t.组 === 'D')],['Q',items.filter(t => t.组 === 'Q')],
        ['Q分歧',items.filter(t => t.组 === 'Q' && t.H3 !== t.H4)]]) {
        for (const mode of group === 'D' ? ['原口径','含角色','限读','加附'] : ['含角色']) {
            for (const model of models) {
                const tested = subset.map(t => ({prediction:t[model],verdict:t[mode] === '-' ? null : t[mode]}));
                const {N,D,L,d,c} = decisionCounts(tested);
                const hit = sign => {
                    const subset = tested.filter(t => t.verdict === sign);
                    return ratio(subset.filter(t => t.prediction === sign).length,subset.length);
                };
                result.push({组:group,口径:mode,假设:model,出判:ratio(D,N),可核:ratio(L,N),核内覆盖:ratio(d,L),
                    对:c,错:d-c,核内待:L-d,不可核:N-L,明确正确:ratio(c,d),有效命中:ratio(c,L),
                    肯命中:hit('肯'),否命中:hit('否'),反例:subset.filter(t => t[mode] !== '-' && t[mode] !== t[model])
                        .map(t => t.定位).join(',') || '-'});
            }
        }
    }
    return result;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const items = comparison();
    const rows = process.argv[2] === 'ledger' ? items : report(items);
    console.log(Object.keys(rows[0]).join('\t'));
    for (const row of rows) console.log(Object.values(row).join('\t'));
}
