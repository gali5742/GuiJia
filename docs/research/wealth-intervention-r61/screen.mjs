import { inventory } from '../food-control-r57/screen.mjs';
import { form } from '../excess-seal-r60/screen.mjs';
export { form };

// Hand-selected comparisons stay outside both structural denominators.
const comparisons = new Set([2088,2134,2154,2220,2266,2850,6576,7129,7219,7375,7461,7481,7597,7869,8791,12149]);
export function screen(blocks) {
    return blocks.flatMap(({number,chart,chapter}) => {
        const tags = [], pillars = chart.split('|'), branches = pillars.map(p => p[1]);
        if ('丙丁'.includes(pillars[2][0]) &&
            ['寅申','卯酉'].some(([x,y]) => branches.includes(x) && branches.includes(y))) {
            tags.push('火日财印冲');
        }
        const { wealth,stems } = form(chart);
        const output = Object.entries(inventory(chart)).some(([name,role]) =>
            name.length === 2 && ['食神','伤官'].includes(role));
        if (wealth.length && stems.length && output) tags.push('食财印三透');
        if (comparisons.has(number)) tags.push('对读');
        return tags.length ? [{number,chart,chapter,tags:tags.join('+')}] : [];
    });
}
