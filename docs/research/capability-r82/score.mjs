import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { decisionCounts, ratio } from '../decision-metrics.mjs';
import { read, intake, members } from './intake.mjs';

export const frame = read('frame');
export const screen = read('screen');
export const records = intake(frame, read('claims'));
const yn = x => x ? '肯' : '否';
export function predict(chart, branch) {
    const wet = '辰丑'.includes(branch);
    const cols = chart.split('|');
    const close = cols.some((v,i) => v[1] === branch &&
        cols.some((w,j) => Math.abs(i-j) <= 1 && /[庚辛申酉]/.test(w)));
    const all = [wet, wet || /[壬癸亥子]/.test(chart), wet || !/[丙丁]/.test(chart),
        wet || /[申酉]/.test(chart), close];
    return {全肯:'肯',全否:'否',H1:yn(wet),H2:yn(all[1]),H3:yn(all[2]),H4:yn(all[3]),
        H5:yn(close),H6:all.every(x => x === wet) ? yn(wet) : null};
}

export function panel() {
    const items = new Map();
    const dispositions = new Map(screen.map(t => [t.行,t.分流]));
    for (const f of frame.filter(t => t.入口.includes('形'))) {
        for (const branch of new Set(f.四柱.match(/[辰丑未戌]/g))) {
            const key = f.四柱 + branch;
            if (!items.has(key)) items.set(key, {chart:f.四柱,branch,lines:[],reasons:[],...predict(f.四柱,branch)});
            const item = items.get(key);
            item.lines.push(f.行);
            const reason = dispositions.get(f.行);
            item.reasons.push(['实述','能力','附读'].includes(reason) ? '另支' : reason ?? '词窗外');
        }
    }
    for (const r of records.filter(t => t.口径 !== '旁证' && t.入口.includes('形'))) {
        const key = r.四柱 + members(r.主体,r.四柱)[0][1];
        const item = items.get(key);
        assert(item && !item.claim, '重复或失配 ' + key);
        item.claim = r;
        item.answer = yn(r.判词 !== '不能');
    }
    return [...items.values()];
}
export const windows = {
    能力:r => r.口径 === '能力',
    实述:r => r.口径 === '实述',
    支持:r => r.口径 !== '附读',
    限读:r => r.口径 !== '附读' && r.行 !== '12849',
    加附:r => true
};
export const models = Object.keys(predict('甲辰|庚午|辛未|甲午','辰'));
export function score(items, mode, model) {
    const rows = items.map(t => ({...t,prediction:t[model],
        verdict:t.claim && windows[mode](t.claim) ? t.answer : null}));
    const {N,D,L,d,c} = decisionCounts(rows);
    const known = rows.filter(t => t.verdict);
    const hits = (t,name) => t[name] === t.verdict;
    const list = f => known.filter(f).map(t => t.claim.号).join(',') || '-';
    const recall = sign => {
        const labels = known.filter(t => t.verdict === sign);
        return ratio(labels.filter(t => hits(t,model)).length,labels.length);
    };
    return {口径:mode,模型:model,全窗出判:ratio(D,N),可核覆盖:ratio(d,L),对:c,错:d-c,核内待:L-d,
        无标签:N-L,明确正确:ratio(c,d),有效命中:ratio(c,L),肯命中:recall('肯'),否命中:recall('否'),
        错项:list(t => t.prediction && !hits(t,model)),待项:list(t => !t.prediction),
        较H1新增:list(t => hits(t,model) && !hits(t,'H1')),较H1损失:list(t => !hits(t,model) && hits(t,'H1'))};
}
export function ledger(items) {
    return items.map(t => ({行:t.lines.join('/'),四柱:t.chart,支:t.branch,判据:t.claim?.号 ?? '-',
        口径或缺因:t.claim?.口径 ?? t.reasons.join('/'),原判:t.answer ?? '-',
        ...Object.fromEntries(models.map(m => [m,t[m] ?? '待']))}));
}
export const summary = items => Object.keys(windows).flatMap(mode => models.map(m => score(items,mode,m)));
export function deletion(items) {
    const main = items.filter(t => t.claim && windows.支持(t.claim));
    return [...new Set(main.map(t => t.chart))].map(chart => {
        const rest = main.filter(t => t.chart !== chart);
        const base = score(rest,'支持','H1').对;
        return {去造:chart,余项:rest.length,H1命中:base,...Object.fromEntries(models.filter(m => m !== 'H1')
            .map(m => [m+'净增',score(rest,'支持',m).对-base]))};
    });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const emit = {ledger,summary,deletion}[process.argv[2] ?? 'summary'];
    const rows = emit(panel());
    console.log(Object.keys(rows[0]).join('\t'));
    for (const row of rows) console.log(Object.values(row).join('\t'));
}
