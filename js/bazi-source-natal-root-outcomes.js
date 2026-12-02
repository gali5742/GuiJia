(function (global) {
    'use strict';
    const g = global.GuiJia;
    if (!g || g.baziSourceNatalRootOutcomes?.installed) return;
    const bridge = g.baziQianliQuantitySemanticBridge, review = g.baziSourceStrengthReviewProfile;
    const charts = g.baziVisibleStemFunctionRealizationSource, contract = g.baziQualitativeComparisonEvidenceContract;
    if (!bridge || !review || !charts || !contract) return;
    const { freeze } = contract;
    const sourceUrl = 'https://zh.wikisource.org/zh-hant/滴天髓闡微';
    const cases = freeze([
        { id: 'NRO-01', chart: '甲申|甲戌|甲寅|甲戌', locator: '干支总论·天全一气·四甲造',
            span: '冲去禄神，其根已拔', actionSpan: '年支申金，冲去日主寅木', actionKind: 'removal',
            anchor: 'daymaster:2:甲', pairs: [[0,2]], outcome: 'uprooted' },
        { id: 'NRO-02', chart: '甲寅|戊辰|丙寅|丙申', locator: '干支总论·地生天者，天衰怕冲·前造',
            span: '第嫌比肩盖头，冲之无力', anchor: null, pairs: [[3,0],[3,2]], outcome: 'weak-clash' },
        { id: 'NRO-03', chart: '壬申|甲辰|丙寅|丙申', locator: '干支总论·地生天者，天衰怕冲·后造',
            span: '两申冲寅，甲木之根拔', actionSpan: '两申冲寅', actionKind: 'joint-clash',
            anchor: null, pairs: [[0,2],[3,2]], outcome: 'uprooted' }
    ]);
    const rows = (items) => Array.isArray(items) ? items.filter(Boolean) : [];
    const positions = ['year','month','day','hour'];
    const only = (items) => items.length === 1 ? items[0] : null;

    const bindBranchPair = (relationCode, actors, model, synthesis) => {
        if (actors.length !== 2 || actors[0][0] === actors[1][0]) return null;
        const contexts = rows(model.strengthEffects?.branchStructureContexts);
        const structures = rows(model.structures);
        if (!actors.every(([index, zhi]) => review.bindChartActor(`surface-branch:${index}:${zhi}`, model, synthesis))) return null;
        const matches = contexts.filter((item) => item.relationCode === relationCode
            && item.participants?.length === 2 && actors.every(([index,zhi]) => item.participants.some((participant) =>
                participant?.pillarIndex === index && participant.zhi === zhi && participant.position === positions[index])));
        const match = only(matches);
        if (!match?.structureRef || !only(contexts.filter((item) => item.structureRef === match.structureRef))
            || only(structures.filter((item) => item.id === match.structureRef))?.code !== relationCode) return null;
        return match.structureRef;
    };
    const bindYinShenClashes = (pairs, model, synthesis) => {
        const bindings = [];
        for (const [shen, yin] of pairs) {
            const structureRef = bindBranchPair('BRANCH_SIX_CLASH', [[shen,'申'], [yin,'寅']], model, synthesis);
            if (!structureRef) return null;
            const betweenPositions = positions.slice(Math.min(shen, yin) + 1, Math.max(shen, yin));
            bindings.push({ structureRef, shenActorKey: `surface-branch:${shen}:申`, yinActorKey: `surface-branch:${yin}:寅`,
                placement: { shenPosition: positions[shen], yinPosition: positions[yin], betweenPositions,
                    interveningPillarCount: betweenPositions.length } });
        }
        return bindings;
    };
    const directedPlacement = (pair, fromKey) => {
        const fromYin = fromKey === pair.yinActorKey;
        if (!fromYin && fromKey !== pair.shenActorKey) return null;
        const fromPosition = fromYin ? pair.placement.yinPosition : pair.placement.shenPosition;
        const toPosition = fromYin ? pair.placement.shenPosition : pair.placement.yinPosition;
        return { fromActorKey: fromKey, toActorKey: fromYin ? pair.shenActorKey : pair.yinActorKey,
            fromPosition, toPosition, pillarOrder: positions.indexOf(fromPosition) < positions.indexOf(toPosition)
                ? 'earlier-to-later' : 'later-to-earlier', placement: pair.placement, structureRef: pair.structureRef };
    };

    const bindHiddenRoot = (key, model, synthesis) => {
        const chartKey = charts.buildStructuredChartKey(model, synthesis);
        if (!chartKey) return null;
        const branches = bridge.buildSurfaceBranchInventory(model);
        if (branches.length !== 4 || !branches.every((row, i) => row.zhi === chartKey.split('|')[i][1] && row.pillarIndex === i)) return null;
        const expected = bridge.buildHiddenModifierInventory(model, branches).find((row) => row.actorKey === key);
        const root = only(rows(synthesis.qianliQuantitySemanticBridgeInventory?.hiddenModifierInventory).filter((row) => row.actorKey === key));
        const fields = ['id','scope','position','pillarIndex','zhi','gan','level','wuxing','tenGod','parentSurfaceBranchId'];
        if (!root || !expected || !fields.every((field) => root[field] === expected[field])) return null;
        const inventory = synthesis.contextualForcePartyMembershipInventory;
        const evidence = rows(inventory?.evidenceRecords).filter((row) => row.actorKey === key && row.sourceScope !== 'root-foundation');
        if (!only(rows(inventory?.actorProfiles).filter((row) => row.actorKey === key)) || !evidence.length
            || !evidence.every((row) => row.sourceScope === 'hidden-modifier' && row.sourceRecordId === root.id
                && ['position','pillarIndex','zhi','gan','wuxing','tenGod'].every((field) => row[field] === root[field]))) return null;
        return { root, evidenceRecordIds: evidence.map((row) => row.id) };
    };
    // NRO-03 identifies the wood root in 寅. It leaves attribution to visible month 甲 open.
    const bindJiaRoot = (entry, model, synthesis, clashes) => {
        if (entry.anchor && !review.bindChartActor(entry.anchor, model, synthesis)) return null;
        const key = 'hidden:2:寅:甲:0';
        const binding = bindHiddenRoot(key, model, synthesis);
        if (!binding) return null;
        const { root, evidenceRecordIds } = binding;
        let rootStateId = null;
        if (entry.anchor) {
            const state = only(rows(synthesis.rootActorStates).filter((row) => row.actorKey === key));
            if (!state?.id || state.rootRole !== 'exact-root' || state.presence !== 'present'
                || !['pillarIndex','position','zhi','gan','level'].every((field) => state[field] === root[field])
                || !clashes.every((clash) => state.relatedStructureRefs?.includes(clash.structureRef))) return null;
            if (!(state.resolutionStatus === 'unresolved' && state.effectiveState === null)
                && !(state.resolutionStatus === 'resolved' && state.effectiveState === 'ineffective')) return null;
            for (const clash of clashes) {
                const relation = only(rows(synthesis.rootSixRelationRecords).filter((item) =>
                    item.actorKey === key && item.structureRef === clash.structureRef));
                if (relation?.rootStateId !== state.id || relation.relationKind !== 'six-clash'
                    || relation.relationCode !== 'BRANCH_SIX_CLASH' || relation.rootRole !== state.rootRole
                    || (relation.effectiveState !== null && relation.effectiveState !== 'ineffective')) return null;
            }
            rootStateId = state.id;
        }
        return { anchorActorKey: entry.anchor, anchorStatus: entry.anchor ? 'source-named-daymaster' : 'holder-unresolved',
            rootActorKey: key, hiddenRecordId: root.id, rootStateId,
            evidenceRecordIds, effectiveState: 'ineffective', physicalPresence: 'present' };
    };

    const evaluate = (model = {}, synthesis = {}) => {
        const chartKey = charts.buildStructuredChartKey(model, synthesis);
        const entry = cases.find((item) => item.chart === chartKey);
        if (!entry) return null;
        const result = (status, clashes = [], rootOutcome = null) => freeze({
            chartKey, caseId: entry.id, sourceUrl, locator: entry.locator, natalSpan: entry.span, status, clashes,
            localClashForce: status === 'verified-source-weak-clash' ? 'source-asserted-ineffective' : null,
            rootOutcome, finalStrength: null,
            directedClash: rootOutcome && entry.actionKind ? { kind: entry.actionKind, span: entry.actionSpan,
                placements: clashes.map((pair) => directedPlacement(pair, pair.shenActorKey)) } : null
        });
        const clashes = bindYinShenClashes(entry.pairs, model, synthesis);
        if (!clashes) return result('clash-identity-unresolved');
        if (entry.outcome === 'weak-clash') {
            if (!review.bindChartActor('visible:3:丙', model, synthesis)) return result('covering-stem-unresolved', clashes);
            return result('verified-source-weak-clash', clashes);
        }
        const root = bindJiaRoot(entry, model, synthesis, clashes);
        return root ? result('verified-source-uprooted', clashes, root) : result('root-evidence-unresolved', clashes);
    };
    g.baziSourceNatalRootOutcomes = freeze({ installed: true, cases, evaluate, bindBranchPair, bindYinShenClashes, bindHiddenRoot, directedPlacement });
})(typeof window !== 'undefined' ? window : globalThis);
