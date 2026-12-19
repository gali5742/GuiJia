// Passage retrieval only. No relation or temporal verdict is generated from a cue.
const annual = /岁运|流年|[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]年|[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]运.{0,10}[年岁]/;
const change = /运.{0,100}(不[能再得行]|[又再复仍反]受|不受|回克|解[除救其]|冲破|合去|克去|反[能得而生]|不[克冲生]|被合|救应|复[能得还生见行其原]|重新|还[得能]|再[见得生行]|依然|仍[生克行得能])/;

export function screen(blocks) {
    return blocks.flatMap(({number,chapter,chart,passage}) => {
        const cues = [];
        if (annual.test(passage)) cues.push('岁');
        if (change.test(passage)) cues.push('变');
        if (chapter === '二十八、岁运') cues.push('章');
        return cues.length ? [{number,chapter,chart,cues:cues.join('')}] : [];
    });
}
