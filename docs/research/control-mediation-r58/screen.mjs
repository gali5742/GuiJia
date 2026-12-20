import { inventory } from '../food-control-r57/screen.mjs';

const cue = /克泄|泄克|制化|一制一化|[煞杀]既化|化[煞杀]|[杀煞]化|[煞杀]印相生|[杀煞].{0,4}(化印|化为印)|胜任|不[能堪胜].{0,2}[任当]|身.{0,3}(能任|任[财官杀煞])|任[财杀煞]|食神制[杀煞]|制[杀煞]太过|敌杀无力|制杀有功|身杀两停/;

export function triple(chart,hidden = false) {
    const roles = Object.entries(inventory(chart)).filter(([a]) => hidden || a.length === 2).map(([,r]) => r);
    return roles.includes('食神') && roles.includes('七杀') && roles.some(r => ['正印','偏印'].includes(r));
}

export function screen(blocks) {
    return blocks.flatMap(({number,chart,chapter,passage}) => {
        const tags = [];
        if (triple(chart)) tags.push('三透');
        if (cue.test(passage)) tags.push('词');
        if (/足以任其财官/.test(passage)) tags.push('承载对照');
        return tags.length ? [{number,chart,chapter,tags:tags.join('+')}] : [];
    });
}
