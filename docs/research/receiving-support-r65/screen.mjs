// Retrieval only. Water and metal branches do not certify a supply path.
const controls = new Set([3134,3482,3720,4688,5298,6526,8701,8761,9905,9925,9965,10081,10165,10377,10557,11885,12889]);
export function screen(blocks) {
    return blocks.flatMap(({number,chart,passage}) => {
        const tags = [];
        const day = chart.split('|')[2][0];
        if ('甲乙'.includes(day) && /[亥子]/.test(chart) && /[申酉]/.test(chart)) tags.push('木日金水支');
        if (/纳[木水金火土]|受.{0,3}生/.test(passage)) tags.push('受纳');
        if (/纳其[壬气]|纳壬水|归纳/.test(passage)) tags.push('扩词');
        if (/生身|生扶日|生助日|滋身|扶身|转生日主/.test(passage)) tags.push('生扶');
        if (controls.has(number)) tags.push('对读');
        // Retain incidental matches, including homonyms and non-day subjects.
        if (!tags.length && /纳|不受|受.{0,6}生|逢生|得.{1,4}之生|不能生[木火土金水]|生扶|通源|滋身|生助|生木|止水/.test(passage))
            tags.push('外筛');
        return tags.length ? [[number,chart,tags.join('+')]] : [];
    });
}
