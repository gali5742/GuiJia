(function (global) {
    'use strict';
    const g = global.GuiJia;
    if (!g || g.baziYinShenConditionCalibration?.installed) return;
    const natal = g.baziSourceNatalRootOutcomes, scope = g.baziElementPresenceScope;
    const review = g.baziSourceStrengthReviewProfile, charts = g.baziVisibleStemFunctionRealizationSource;
    const contract = g.baziQualitativeComparisonEvidenceContract;
    if (!natal || !scope || !review || !charts || !contract) return;
    const { freeze } = contract;
    const sourceUrl = 'https://zh.wikisource.org/zh-hant/滴天髓闡微';
    // Each calibration records the endpoint actually discussed in its natal commentary.
    const cases = freeze([
        { id: 'YSC-01', chartKey: '甲申|丙寅|甲申|庚午', section: '反局',
            span: '使庚申之金，不伤甲木', endpoint: 'source-named-jia-wood', observation: 'wood-spared',
            yinActivatesShen: null, uprootedRootActorKey: null },
        { id: 'YSC-02', chartKey: '壬申|壬寅|壬午|甲辰', section: '战局',
            span: '能解春寒，木得发生，金亦有制', endpoint: 'wood-and-metal-in-natal-context', observation: 'wood-develops-metal-restrained',
            yinActivatesShen: null, uprootedRootActorKey: null },
        { id: 'YSC-03', chartKey: '辛巳|丙申|壬寅|庚戌', section: '闲神',
            span: '寅去冲动申金，使其克木', endpoint: 'day-yin-to-month-shen', observation: 'shen-activated-and-controls-wood',
            yinActivatesShen: true, yinActorKey: 'surface-branch:2:寅', shenActorKey: 'surface-branch:1:申',
            rootSpan: '丙火之根反拔', rootObservation: 'source-asserted-bing-root-uprooted', uprootedRootActorKey: null },
        { id: 'YSC-04', chartKey: '丙寅|庚寅|甲申|乙丑', section: '震兑',
            span: '木嫩金坚，用火以攻之', endpoint: 'wood-and-metal-in-natal-context', observation: 'fire-called-for-against-metal',
            yinActivatesShen: null, uprootedRootActorKey: null },
        { id: 'YSC-05', chartKey: '壬申|壬寅|壬申|辛丑', section: '战局',
            span: '难当两申夹冲，五行无火，少制化之情', endpoint: 'wood-under-both-shen', observation: 'wood-cannot-withstand-joint-clash',
            yinActivatesShen: null, uprootedRootActorKey: null }
    ]);

    const verifiedSurface = (chartKey, model, synthesis) => {
        const surface = scope.buildExplicitPillarSurfaceSnapshot(model);
        const pillars = chartKey.split('|');
        return surface.complete && surface.pillars.every(({gan,zhi,pillarIndex: i}) => gan + zhi === pillars[i]
            && review.bindChartActor(`${i === 2 ? 'daymaster' : 'visible'}:${i}:${gan}`, model, synthesis)
            && review.bindChartActor(`surface-branch:${i}:${zhi}`, model, synthesis));
    };

    const evaluate = (model = {}, synthesis = {}) => {
        const chartKey = charts.buildStructuredChartKey(model, synthesis);
        if (!chartKey) return null;
        const pillars = chartKey.split('|');
        const pairs = [];
        pillars.forEach((a, shen) => {
            if (a[1] === '申') pillars.forEach((b, yin) => { if (b[1] === '寅') pairs.push([shen, yin]); });
        });
        if (!pairs.length) return null;
        const result = (status, signals = [], observation = null) => freeze({
            chartKey, status, signals, observation, sourceUrl, computedClashWinner: null, computedRootEffect: null
        });
        if (!verifiedSurface(chartKey, model, synthesis)) return result('surface-evidence-unresolved');
        const clashes = natal.bindYinShenClashes(pairs, model, synthesis);
        if (!clashes) return result('clash-evidence-unresolved');
        const signals = pairs.map(([shen, yin], index) => {
            // Evaluate once per physical clash, independently of the number of hidden root records.
            const signal = scope.buildElementExampleSignal({
                rootSide: { zhi: '寅', pillarIndex: yin, isMonthBranch: yin === 1 },
                counterpartSide: { zhi: '申', pillarIndex: shen, isMonthBranch: shen === 1 }
            }, model);
            return { ...clashes[index], conditionStatus: signal.status, reasonCode: signal.reasonCode,
                sourceTerm: signal.hint.sourceTerm, surfaceScope: signal.scope, fireEvidence: signal.presentChecks[0].matches,
                favoredBranchActorKey: signal.status === 'resolved' ? clashes[index].yinActorKey : null };
        });
        const source = cases.find((item) => item.chartKey === chartKey);
        if (!source) return result('evaluated', signals);
        const observation = { ...source, directionComparison: 'yin-to-shen-activation-not-stated' };
        if (source.yinActivatesShen === true) {
            const namedPair = signals.find((item) => item.yinActorKey === source.yinActorKey && item.shenActorKey === source.shenActorKey);
            if (!namedPair) return result('clash-evidence-unresolved');
            observation.structureRef = namedPair.structureRef;
            observation.directionComparison = namedPair.conditionStatus === 'resolved'
                ? 'activation-with-condition-matched' : 'activation-outside-example-conditions';
        }
        return result('evaluated', signals, observation);
    };
    g.baziYinShenConditionCalibration = freeze({ installed: true, evaluate, verifiedSurface });
})(typeof window !== 'undefined' ? window : globalThis);
