(function (global) {
    'use strict';
    const g = global.GuiJia;
    if (!g || g.baziSourceBranchGeneration?.installed) return;
    const charts = g.baziVisibleStemFunctionRealizationSource, scope = g.baziElementPresenceScope;
    const review = g.baziSourceStrengthReviewProfile, contract = g.baziQualitativeComparisonEvidenceContract;
    if (!charts || !scope || !review || !contract) return;
    const { freeze } = contract;
    const liqi = 'https://83943.cn/index/guji/read?cid=408&id=6';
    const cases = freeze([
        { chartKey: '丙申|己亥|庚辰|戊寅', section: '何知', sourceUrl: 'https://www.gushici.net/books/42/16299.html',
            from: 'surface-branch:3:寅', to: { kind: 'use-element', element: '火', actorKey: null },
            reading: 'support-attested', span: '得时支寅木之生，则火有焰', roleSpan: '以火为用', referent: 'current-chart' },
        { chartKey: '丁亥|庚戌|甲辰|壬申', section: '理气', sourceUrl: liqi, from: 'surface-branch:2:辰',
            to: { kind: 'daymaster', element: '木', actorKey: 'daymaster:2:甲' }, reading: 'support-possible',
            span: '彼则甲辰，辰乃湿土，能生木', referent: 'previous-chart-in-second-commentary' },
        { chartKey: '乙亥|庚辰|甲戌|壬申', section: '理气', sourceUrl: liqi, from: 'surface-branch:2:戌',
            to: { kind: 'daymaster', element: '木', actorKey: 'daymaster:2:甲' }, reading: 'support-unavailable',
            span: '此则甲戌，戌燥土不能生木', referent: 'current-chart',
            attributedReading: { span: '含合忘冲', attributionSpan: '以俗论之', status: 'reported-and-challenged' } }
    ]);

    const evaluate = (model = {}, synthesis = {}) => {
        const chartKey = charts.buildStructuredChartKey(model, synthesis);
        const entry = cases.find((row) => row.chartKey === chartKey);
        if (!entry) return null;
        const surface = scope.buildExplicitPillarSurfaceSnapshot(model);
        const result = (status, support = null) => freeze({ chartKey, section: entry.section, sourceUrl: entry.sourceUrl,
            status, support, attributedReading: support ? entry.attributedReading || null : null });
        if (!surface.complete || surface.pillars.map(({gan,zhi}) => gan + zhi).join('|') !== chartKey) {
            return result('chart-evidence-unresolved');
        }
        const from = review.bindChartActor(entry.from, model, synthesis);
        if (!from || (entry.to.actorKey && !review.bindChartActor(entry.to.actorKey, model, synthesis))) {
            return result('actor-evidence-unresolved');
        }
        // These three sources identify a day or hour branch. Bind its natal branch-qi evidence separately from any clash.
        const position = g.baziStrengthEvidence.branchQiPositions.find((item) => item.position === from.position);
        const branchRows = model.strengthEvidence.evidence.branchQi.filter((row) =>
            row.position === from.position || row.pillarIndex === from.pillarIndex || row.id === position.evidenceId);
        const [branch] = branchRows;
        if (branchRows.length !== 1 || branch.id !== position.evidenceId || branch.category !== 'branchQi' || branch.position !== from.position
            || branch.pillarIndex !== from.pillarIndex || branch.zhi !== from.zhi) return result('branch-evidence-unresolved');
        return result('verified-source-reading', { fromActorKey: entry.from, target: entry.to, reading: entry.reading,
            span: entry.span, roleSpan: entry.roleSpan || null, referent: entry.referent, branchEvidenceId: branch.id });
    };
    g.baziSourceBranchGeneration = freeze({ installed: true, evaluate });
})(typeof window !== 'undefined' ? window : globalThis);
