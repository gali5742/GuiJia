import { oppositions } from '../clash-paths-r52/graph.mjs';

// Positional candidates only. Do not split a full triad into additional half groups.
export function shapes(chart) {
    const actors = chart.split('|').map((p,i) => '年月日时'[i] + p[1]);
    const groups = [];
    for (const a of actors) for (const b of actors) {
        if ('年月日时'.indexOf(a[0]) >= '年月日时'.indexOf(b[0])) continue;
        if (['子丑','寅亥','卯戌','辰酉','巳申','午未'].some(pair => a[1] !== b[1] && pair.includes(a[1]) && pair.includes(b[1])))
            groups.push(['六合',a,b]);
    }
    for (const [start,mid,end] of ['申子辰','亥卯未','寅午戌','巳酉丑']) {
        const at = x => actors.filter(a => a[1] === x);
        for (const m of at(mid)) {
            const left = at(start), right = at(end);
            if (left.length && right.length) {
                for (const a of left) for (const b of right) groups.push(['三合全形',a,m,b]);
            } else for (const a of [...left,...right]) groups.push(['半合形',a,m]);
        }
    }
    return oppositions(chart).map(pair => ({ pair, groups: groups.filter(g => pair.some(a => g.includes(a))) }));
}

const cues = [
    /解救|救应|解.{0,3}冲|复[能得行冲生合克制]|仍[得可然能行]|争合|妒合|两.{0,2}合一|一.{0,2}合两|合去其一|一合一|两合|两.{0,2}争|贪合|合住|冲开|复用|又得.{0,6}[解救]/,
    /解.*(救|合|解)|救.*(救|合|解)|合.*(救|解)|合.{0,10}又.{0,8}合|一.{0,2}制一|被合|解其|以救|之救|足以救|救之|救神/,
    /制化[两并兼得]|有制有化|既.{0,3}制.{0,6}[化泄]|化.{0,4}兼制|化制|制泄|克泄交/,
    /复|再[得能行生]|还原|重[获得]|仍[克制伤]/
];

export function screen(records) {
    return records.flatMap(({number,chart,passage,chapter}) => {
        const matches = shapes(chart).filter(s => s.groups.length >= 2);
        const words = cues.some(re => re.test(passage));
        if (!matches.length && !words) return [];
        return [{ number, chart, chapter, count: matches.length, words }];
    });
}
