import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Reuse the repository's own symbols. No calculation engine or research loader is started.
const window = {};
runInNewContext(readFileSync(new URL('../../../js/bazi-core.js',import.meta.url),'utf8'),{ window });
const { shiShenMap, cangGanMap } = window.GuiJia.baziCore;
const positions = '年月日时';

export function inventory(chart) {
    const pillars = chart.split('|'), roles = shiShenMap[pillars[2][0]];
    const actors = pillars.flatMap(([stem,branch],i) => [
        [positions[i] + stem,roles[stem]],
        ...cangGanMap[branch].map(([s]) => [positions[i] + branch + '藏' + s,roles[s]])
    ]);
    return Object.fromEntries(actors);
}

export function form(chart) {
    const items = Object.entries(inventory(chart));
    const at = (role,size) => items.filter(([name,r]) => name.length === size && r === role).map(([name]) => name);
    const food = at('食神',2), killer = at('七杀',2), hidden = at('七杀',4);
    return { food,killer,hidden,
        hourToMonth:food.some(a => a.startsWith('时')) && !killer.length && hidden.some(a => a.startsWith('月')) };
}

const cue = /制[杀煞]|[杀煞].{0,4}[受有被得可宜需能难逢]制|食.{0,4}制|制.{0,3}(太过|过重|过当|不及|无力)|制[服伏]|[杀煞]浅|敌[杀煞]|食[伤神].{0,6}[杀煞]|[杀煞].{0,6}食[神伤]|[杀煞]重食|食重[杀煞]|[四五]制/;

export function screen(blocks) {
    return blocks.flatMap(({ number,chart,chapter,passage }) => {
        const { food,killer,hourToMonth } = form(chart);
        const tags = [];
        if (food.length && killer.length) tags.push('双透');
        if (hourToMonth) tags.push('时食月藏');
        if (cue.test(passage)) tags.push('词');
        return tags.length ? [{number,chart,chapter,tags:tags.join('+')}] : [];
    });
}
