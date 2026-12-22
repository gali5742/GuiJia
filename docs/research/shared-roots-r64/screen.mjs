import { form } from '../multiple-seals-r63/screen.mjs';

// The broad cue intentionally catches e.g. 根。伤官. Selection is not a verdict.
const change = /又.{0,3}根|复.{0,4}根|生根|得根|拔.{0,2}根|根.{0,2}拔|根.{0,2}伤|冲.{0,4}根|浮财通根/;
const controls = new Set([1656,4648,4688,8401,12149]);
export function screen(blocks) {
    return blocks.flatMap(({number,chart,passage}) => {
        const tags = [];
        if (form(chart).tag) tags.push('多印');
        if (passage.includes('根')) tags.push('根字');
        if (change.test(passage)) tags.push('变动词');
        if (controls.has(number)) tags.push('对读');
        return tags.length ? [[number,chart,tags.join('+')]] : [];
    });
}

// One entry per position, even if two or three stems can look it up.
// This is a structural index. It never edits the evidence graph.
export function candidates(chart) {
    const { visible,hidden,tag } = form(chart);
    const slots = hidden.map(([slot,role]) => ({
        slot,role,lookup:visible.map(([stem]) => ({
            stem,match:stem[1] === slot.at(-1) ? '同字' : '同五行异字'
        }))
    }));
    return { visible,slots,tag };
}
