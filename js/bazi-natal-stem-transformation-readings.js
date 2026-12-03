(function (global) {
    'use strict';
    const g = global.GuiJia;
    if (!g || g.baziNatalStemTransformationReadings?.installed) return;
    const charts = g.baziVisibleStemFunctionRealizationSource, scope = g.baziElementPresenceScope;
    const actors = g.baziSourceStrengthReviewProfile, core = g.baziCore;
    if (!charts || !scope || !actors || !core || !g.baziQualitativeComparisonEvidenceContract) return;
    const { freeze } = g.baziQualitativeComparisonEvidenceContract;
    const liqiUrl = 'https://taoly.app/library/bazi/di-tian-sui-chan-wei/007/';
    const cases = freeze([
        { chartKey: '乙亥|庚辰|甲戌|壬申', sourceUrl: liqiUrl, section: '理气·后造', indices: [0,1],
            reading: { state: 'transformation-attested', resultElement: '金', span: '乙庚合而化金', consequenceSpan: '反助其暴' } },
        { chartKey: '乙未|庚辰|戊辰|丙辰', sourceUrl: 'https://www.shicihui.com/book/ditiansuichanwei/16315',
            section: '闲神·乙未造', indices: [0,1], reading: { state: 'transformation-denied', resultElement: null,
                span: '嫌其合庚，谓贪合忌克，不顾日主之喜我，合而不化', consequenceSpan: null } },
        { chartKey: '丁亥|庚戌|甲辰|壬申', sourceUrl: liqiUrl, section: '理气·前造', indices: [0,3],
            reading: { state: 'transformation-not-stated', resultElement: null, span: null, consequenceSpan: null } }
    ]);

    const evaluate = (model = {}, synthesis = {}) => {
        const chartKey = charts.buildStructuredChartKey(model, synthesis);
        const entry = cases.find((item) => item.chartKey === chartKey);
        if (!entry) return null;
        const result = (status, combination = null, reading = null) => freeze({ chartKey, status,
            section: entry.section, sourceUrl: entry.sourceUrl, combination, reading });
        const surface = scope.buildExplicitPillarSurfaceSnapshot(model);
        if (!surface.complete || surface.pillars.map(({gan,zhi}) => gan + zhi).join('|') !== chartKey) {
            return result('chart-evidence-unresolved');
        }
        const stems = surface.pillars.map((item) => item.gan);
        const actorKeys = entry.indices.map((i) => `visible:${i}:${stems[i]}`);
        if (!actorKeys.every((key) => actors.bindChartActor(key, model, synthesis))) return result('actor-evidence-unresolved');

        // The semantic structure carries its catalog id. Rebuild the indexed natal pair without interpreting its display text.
        const relations = core.calculateInternalChartRelations(stems, surface.pillars.map((item) => item.zhi));
        const code = core.baziRelationCodes.STEM_FIVE_HARMONY;
        const pairs = core.buildBaziStructureCatalog(relations).filter((row) => row.code === code);
        const [pair] = pairs;
        if (pairs.length !== 1 || pair.pillarIndices.length !== 2
            || !entry.indices.every((index) => pair.pillarIndices.includes(index))) return result('combination-evidence-unresolved');
        const structures = Array.isArray(model.structures) ? model.structures : [];
        const matches = structures.filter((row) => row && (row.code === code || row.id === pair.id));
        if (matches.length !== 1 || matches[0].id !== pair.id || matches[0].code !== code
            || matches[0].system !== 'stemBranchRelation') return result('combination-evidence-unresolved');
        return result('verified-source-reading', { structureRef: pair.id, participantActorKeys: actorKeys }, entry.reading);
    };
    g.baziNatalStemTransformationReadings = freeze({ installed: true, evaluate });
})(typeof window !== 'undefined' ? window : globalThis);
