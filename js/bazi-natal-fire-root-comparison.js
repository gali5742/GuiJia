(function (global) {
    'use strict';
    const g = global.GuiJia;
    if (!g || g.baziNatalFireRootComparison?.installed) return;
    const charts = g.baziVisibleStemFunctionRealizationSource, roots = g.baziSourceNatalRootOutcomes;
    const conditions = g.baziYinShenConditionCalibration, comparison = g.baziQualitativeComparisonEvidenceProfile;
    const rescue = g.baziClashRescueContext, contract = g.baziQualitativeComparisonEvidenceContract;
    if (!charts || !roots || !conditions || !comparison || !rescue || !contract) return;
    const { freeze } = contract;
    const sourceUrl = 'https://zh.wikisource.org/zh-hant/滴天髓闡微';
    const cases = freeze([
        { id: 'NFR-01', chartKey: '甲申|丙子|庚辰|戊寅', section: '寒暖', kind: 'activated-fire-root',
            evidence: [
                { span: '动则生火矣', passage: 'first', referent: 'first' },
                { span: '前则有寅木，火有根', passage: 'second', referent: 'first' }
            ] },
        { id: 'NFR-02', chartKey: '己酉|丙子|庚辰|甲申', section: '寒暖', kind: 'no-natal-fire-root',
            evidence: [{ span: '此则无寅木，火临绝', passage: 'second', referent: 'second' }] },
        { id: 'NFR-03', chartKey: '壬申|辛亥|辛酉|庚寅', section: '伤官用财', kind: 'branch-rescue',
            evidence: [{ span: '又得亥解申冲', passage: 'natal-commentary', referent: 'current' }] }
    ]);
    const anchor = 'visible:1:丙';
    const evaluate = (model = {}, synthesis = {}) => {
        const chartKey = charts.buildStructuredChartKey(model, synthesis);
        const entry = cases.find((item) => item.chartKey === chartKey);
        if (!entry) return null;
        const result = (status, fields = {}) => freeze({
            chartKey, caseId: entry.id, section: entry.section, evidence: entry.evidence, sourceUrl, status,
            clash: null, rescue: null, foundation: null, rootUse: null, finalStrength: null, ...fields
        });
        if (!conditions.verifiedSurface(chartKey, model, synthesis)) return result('surface-evidence-unresolved');
        if (entry.kind === 'branch-rescue') {
            const clash = roots.bindYinShenClashes([[0,3]], model, synthesis)?.[0];
            const harmony = roots.bindBranchPair('BRANCH_SIX_HARMONY', [[3,'寅'],[1,'亥']], model, synthesis);
            if (!clash || !harmony) return result('rescue-structure-unresolved');
            const signal = rescue.buildYinShenHaiRescueSignal({
                rootSide: { zhi: '寅', pillarIndex: 3 }, counterpartSide: { zhi: '申', pillarIndex: 0 }
            }, model);
            if (signal.status !== 'resolved' || signal.harmonyStructureRef !== harmony) return result('rescue-structure-unresolved');
            return result('verified-branch-rescue', { clash, rescue: { rescuer: 'surface-branch:1:亥',
                beneficiary: clash.yinActorKey, harmonyStructureRef: harmony, reasonCode: signal.reasonCode } });
        }
        const foundation = comparison.verifyVisibleFoundation(model, synthesis, anchor);
        if (!foundation) return result('foundation-evidence-unresolved');
        const exact = foundation.exactRootRecords, sameElement = foundation.sameElementRootRecords;
        if (entry.kind === 'no-natal-fire-root') {
            const records = synthesis.contextualForcePartyMembershipInventory.evidenceRecords;
            const contradictoryFire = records.some((row) => row?.sourceScope === 'hidden-modifier'
                && (row.wuxing === '火' || row.gan === '丙' || row.gan === '丁'));
            return exact.length || sameElement.length || contradictoryFire ? result('source-inventory-disagreement')
                : result('verified-no-natal-fire-root', { foundation });
        }
        const clash = roots.bindYinShenClashes([[0,3]], model, synthesis)?.[0];
        if (!clash) return result('clash-evidence-unresolved', { foundation });
        if (exact.length !== 1 || exact[0].actorKey !== 'hidden:3:寅:丙:1' || sameElement.length) return result('source-inventory-disagreement');
        const binding = roots.bindHiddenRoot(exact[0].actorKey, model, synthesis);
        if (!binding) return result('hidden-actor-unresolved', { clash, foundation });
        return result('verified-natal-fire-root-in-use', { clash, foundation, rootUse: {
            anchorActorKey: anchor, bearingBranchActorKey: clash.yinActorKey,
            inventoryRootActorKey: exact[0].actorKey, hiddenRecordId: exact[0].sourceRecordId, evidenceRecordIds: binding.evidenceRecordIds,
            effectiveState: 'effective', scope: 'month-bing-rooted-at-hour-yin-in-this-natal-chart'
        } });
    };
    g.baziNatalFireRootComparison = freeze({ installed: true, evaluate });
})(typeof window !== 'undefined' ? window : globalThis);
