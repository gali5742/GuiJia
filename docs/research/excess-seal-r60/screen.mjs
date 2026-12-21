import { inventory } from '../food-control-r57/screen.mjs';

const terms = /母[多慈旺]|顺母|母之性|灭子|印[星绶]*(?:太重|重[叠重逢]?)|财星?坏印|弃印|金埋|水浊|火熄|火塞|水涩|木浮/;
const controls = new Set([9905,9945,9023,9625,4688,6042,7869,12215,10695,8741,4668,12521]);

// Use the first listed hidden stem of each branch for this search only. Keep all hidden
// wealth positions separately. No count is a verdict on usable wealth or seal strength.
export function form(chart) {
    const roles = Object.entries(inventory(chart));
    const first = chart.split('|').map(([,b],i) => roles.find(([a]) => a.startsWith('年月日时'[i] + b + '藏')));
    const matches = (entries,re) => entries.filter(([,role]) => re.test(role)).map(([a]) => a);
    const surface = roles.filter(([a]) => a.length === 2);
    return { branches:matches(first,/印$/), stems:matches(surface,/印$/),
        wealth:matches(surface,/^[正偏]财$/), hidden:matches(roles.filter(([a]) => a.length > 2),/^[正偏]财$/) };
}

export function screen(blocks) {
    return blocks.flatMap(({number,chart,chapter,passage}) => {
        const {branches,stems} = form(chart);
        const tags = [];
        if (branches.length >= 3) tags.push('三支以上');
        if (branches.length >= 2 && stems.length >= 2) tags.push('两干两支');
        if (terms.test(passage)) tags.push('词');
        if (controls.has(number)) tags.push('对照');
        return tags.length ? [{number,chart,chapter,tags:tags.join('+')}] : [];
    });
}
