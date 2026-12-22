import { inventory } from '../food-control-r57/screen.mjs';

// Only an index of visible positions. Neither temporal nor functional inferences.
export function form(chart) {
    const stems = Object.entries(inventory(chart)).filter(([a]) => a.length === 2);
    const at = re => stems.filter(([,role]) => re.test(role)).map(([a]) => a);
    return { wealth:at(/^[正偏]财$/),official:at(/^正官$/),killer:at(/^七杀$/),seal:at(/印$/) };
}

const cue = /财.{0,3}生官.{0,5}官生印|财.{0,5}(?:生官|滋弱杀|生杀).{0,6}(?:印|伤)|财不坏印|引通[财官]杀|杀印相生.{0,14}不受|官印相生.{0,14}财|印逢财冲/;
const extra = new Set([2672,2744,3962,4740,4760,4782,7129,7421,8377,12109,12829]);

export function screen(blocks) {
    return blocks.flatMap(({number,chart,chapter,passage}) => {
        const tags = [];
        const { wealth,official,killer,seal } = form(chart);
        if (wealth.length && seal.length) {
            if (official.length) tags.push('财官印三透');
            if (killer.length) tags.push('财杀印三透');
        }
        if (chapter === '二十、通关') tags.push('通关章');
        if (cue.test(passage)) tags.push('词');
        if (extra.has(number)) tags.push('对读');
        return tags.length ? [{number,chart,chapter,tags:tags.join('+')}] : [];
    });
}
