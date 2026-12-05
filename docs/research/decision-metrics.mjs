// Each observation is one topic-defined unit. Null denotes an abstention or an unscorable source verdict.
export function decisionCounts(observations) {
    const known = observations.filter(row => row.verdict !== null);
    const judged = known.filter(row => row.prediction !== null);
    return {
        N: observations.length,
        D: observations.filter(row => row.prediction !== null).length,
        L: known.length,
        d: judged.length,
        c: judged.filter(row => row.prediction === row.verdict).length
    };
}

export const ratio = (a,b) => b ? `${a}/${b} (${(100*a/b).toFixed(1)}%)` : '不适用';
