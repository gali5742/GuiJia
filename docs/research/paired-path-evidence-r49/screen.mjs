import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Include competing combinations, retaining each positional assignment separately.
const stems = '甲乙丙丁戊己庚辛壬癸';
const element = stem => Math.floor(stems.indexOf(stem) / 2);
export function candidates(chart) {
    const actors = chart.split('|').map((p,i) => '年月日时'[i] + p[0]);
    const result = [];
    for (const source of actors) {
        for (const partner of actors) {
            if (Math.abs(stems.indexOf(source[1]) - stems.indexOf(partner[1])) !== 5) continue;
            const others = actors.filter(a => a !== source && a !== partner);
            const delta = others.map(a => (element(a[1]) - element(source[1]) + 5) % 5);
            if (!delta.every(d => d === 1 || d === 2)) continue;
            const paths = others.map((a,i) => (delta[i] === 1 ? '生' : '克') + a);
            result.push(source + '合' + partner + '候选/' + paths.join('/'));
        }
    }
    return result;
}

export function scan(file) {
    const bytes = readFileSync(file);
    if (createHash('sha256').update(bytes).digest('hex') !==
        'a8258ed233e441f5d7c24c9b4721284229ccea79112a89669c4e682b8e8d6fca')
        throw Error('R49 requires the pinned R24 transcript');
    const lines = bytes.toString('utf8').split(/\r?\n/);
    const blocks = [];
    let chapter = '', pillars = [];
    for (const [i,raw] of lines.entries()) {
        const line = raw.trim();
        if (!line) continue;
        if (/^(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])+$/.test(line)) {
            pillars.push(line);
            continue;
        }
        if (pillars.length >= 4 && pillars.slice(0,3).every(p => p.length === 2) && [2,4].includes(pillars[3].length)) {
            const chart = pillars.slice(0,4).map(p => p.slice(0,2)).join('|');
            // A corrupt luck pillar breaks the regular block in 隐显. Retain the real commentary locator.
            const number = i + 1 === 6548 ? 6556 : i + 1;
            const passage = lines[number - 1];
            blocks.push({ chart, chapter, number, passage, shapes: candidates(chart),
                cue: /合|化[木火土金水]/.test(passage) });
        }
        pillars = [];
        if (/^[一二三四五六七八九十]+、\S+$/.test(line)) chapter = line;
    }
    return blocks;
}
