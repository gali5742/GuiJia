import { inventory } from '../food-control-r57/screen.mjs';

// Lexical discovery includes non-day recipients. Nothing here assigns a verdict.
const cue = /受.{0,3}生|纳.?[金木水火土]|得.{1,4}之生|[日身][主元]?.{0,4}逢生|坐下逢生/;
const controls = new Set([3430,4668,4688,6042,6164,6184,8701,8761,10101,10121,10165,10185,10205,10245,
    10297,10377,11865,11885,12215,12295,12607,12889]);

export function adjacent(chart) {
    const [year,month] = chart.split('|'), roles = inventory(chart);
    return roles['年' + year[0]] === '七杀' && ['正印','偏印'].includes(roles['月' + month[0]]);
}

export function screen(blocks) {
    return blocks.flatMap(({number,chart,chapter,passage}) => {
        const tags = [];
        if (adjacent(chart)) tags.push('年煞月印');
        if (cue.test(passage)) tags.push('受词');
        const [,month,day] = chart.split('|');
        const pair = day[0] + month[1];
        if (['乙未','甲子','甲寅'].includes(pair)) tags.push(pair[0] + '日' + pair[1] + '月');
        if (controls.has(number)) tags.push('专题对照');
        return tags.length ? [{number,chart,chapter,tags:tags.join('+')}] : [];
    });
}
