import { inventory } from '../food-control-r57/screen.mjs';

// Count visible positions separately. A hidden stem is neither a new worker nor
// proof that the visible stem is rooted, functioning or interchangeable.
export function form(chart) {
    const marks = Object.entries(inventory(chart)).filter(([,role]) => role.endsWith('印'));
    const visible = marks.filter(([name]) => name.length === 2);
    const hidden = marks.filter(([name]) => name.length > 2);
    const roles = new Set(visible.map(([,role]) => role));
    const tag = visible.length < 2 ? null :
        (visible.length === 2 ? '两透' : '三透') + (roles.size === 1 ? '同字' : '正偏');
    return { visible,hidden,tag };
}

const cue = /两印|三印|独印|印木仍|犹能备用|不能破印|拱午印|子未破印/;
const extra = new Set([4688,6276,7129,8353]);
export function screen(blocks) {
    return blocks.flatMap(({number,chart,chapter,passage}) => {
        const tags = [], { tag } = form(chart);
        if (tag) tags.push(tag);
        if (cue.test(passage)) tags.push('词');
        if (extra.has(number)) tags.push('对读');
        return tags.length ? [{number,chart,chapter,tags:tags.join('+')}] : [];
    });
}
