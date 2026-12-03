#!/usr/bin/env node
'use strict';
const fs = require('fs'),path = require('path'),vm = require('vm');
const ROOT = path.resolve(__dirname,'..');
const { Solar } = require(path.join(ROOT,'vendor/lunar.js'));
const bootstrap = fs.readFileSync(path.join(ROOT,'js/bazi-research-bootstrap.js'),'utf8');
const entries = [...bootstrap.matchAll(/Object\.freeze\(\{\s*globalKey:'([^']+)',\s*src:'([^']+)'\s*\}\)/g)]
    .map((m) => ({ key:m[1],file:m[2].replace(/^\.\//,'').replace(/\?.*$/,'') }));
const assert = (c,m) => { if (!c) throw new Error(m); };
let passed = 0,failed = 0;
const test = (name,fn) => { try { fn();passed++;console.log(`✓ ${name}`); }
    catch (e) { failed++;console.error(`✗ ${name}\n  ${e.stack}`); } };
const context = { console,setTimeout,clearTimeout,Date,Math,JSON,Intl,Solar };
context.window = context;context.globalThis = context;vm.createContext(context);
const run = (file) => vm.runInContext(fs.readFileSync(path.join(ROOT,file),'utf8'),context,{ filename:file });
['js/common.js','js/bazi-core.js','js/bazi-strength-evidence.js','js/bazi-strength-effects.js'].forEach(run);
for (const entry of entries) { run(entry.file);assert(context.GuiJia[entry.key],`missing bootstrap dependency ${entry.key}`); }
['js/bazi-assessment.js','js/bazi-interpretation.js'].forEach(run);
const g = context.GuiJia,api = g.baziQualitativeComparisonEvidenceProfile;
function outputFor(chartKey) {
    const b = g.baziCore,chars = chartKey.split('|').map((p) => Array.from(p));
    const gans = chars.map((p) => p[0]),zhis = chars.map((p) => p[1]),dayGan = gans[2],dayElement = b.getWuXing(dayGan);
    const pillars = gans.map((gan,index) => ({ title:['年柱','月柱','日柱','时柱'][index],gan,zhi:zhis[index],ganZhi:gan + zhis[index],
        shishenGan:index === 2 ? '日主' : b.shiShenMap[dayGan][gan],
        cangGan:b.cangGanMap[zhis[index]].map(([hiddenGan,level]) => ({ gan:hiddenGan,level,wuxing:b.getWuXing(hiddenGan),shishen:b.shiShenMap[dayGan][hiddenGan] })) }));
    const internalRelations = b.calculateInternalChartRelations(gans,zhis),monthSeason = b.buildMonthSeason(zhis[1],dayElement);
    return g.baziInterpretation.buildBaziInterpretation({ dayGan,dayGanWuXing:dayElement,pillars,internalRelations,monthSeason,
        dayMasterEvidence:b.buildDayMasterEvidence(pillars,monthSeason,internalRelations,dayGan),matchedLiterature:[],
        lunarStr:'测试农历',solarStr:'测试时间',ruleSummary:'测试口径' });
}

const classical = '甲辰|丁卯|甲子|戊辰', first = '壬申|丙午|庚午|庚辰', second = '壬午|丙午|庚申|戊寅';
const modelFor = (key = classical) => outputFor(key).semanticModel;
const view = (key = classical) => modelFor(key).strengthSynthesis.qualitativeComparisonEvidence;
const compare = (model, left, right, base = model.strengthSynthesis) => api.compareRoots(model, base, left, right);
const mao = 'hidden:1:卯:乙:0', chen0 = 'hidden:0:辰:乙:1', chen3 = 'hidden:3:辰:乙:1';

test('the actual classical chart executes only the source root-category order', () => {
    const model = modelFor(), result = compare(model, mao, chen0);
    assert(result.status === 'source-baseline-category-ordered' && result.heavierBaselineActorKey === mao, 'reviewed root categories not ordered');
    assert(result.left.category === 'source-heavy-root-category' && result.right.category === 'source-light-root-category', 'source categories lost');
    assert(result.left.rootRole === 'same-element-root' && result.right.hiddenLevel === '中气'
        && result.right.sourceRole === 'source-listed-remainder-foundation', 'source remainder overwrote hidden level or exact-root identity');
    assert(result.left.relatedStructureRefs.length > 0 && result.left.actualEffectiveness === null && result.actualForceWinner === null, 'structure presence became actual root force');
    assert(Object.isFrozen(result) && Object.isFrozen(result.left), 'baseline comparison is mutable');
});

test('comparison order is directional and identical category does not imply equal force', () => {
    const model = modelFor();
    assert(compare(model, chen0, mao).heavierBaselineActorKey === mao, 'argument order picked winner');
    const sameCategory = compare(model, chen0, chen3);
    assert(sameCategory.status === 'same-source-category-no-force-equivalence' && sameCategory.heavierBaselineActorKey === null
        && sameCategory.actualForceWinner === null, 'two light roots declared equally effective');
    assert(compare(model, mao, mao).status === 'same-actor-no-comparison', 'same root compared with itself');
});

test('the finite 甲 examples support exact and same-element roots without extending to ten-stem growth tables', () => {
    // Conditional structural fixtures, not newly discovered classical natal charts.
    const cases = [
        ['甲寅|丁卯|甲辰|己未', 'hidden:0:寅:甲:0', 'hidden:3:未:乙:2'],
        ['乙亥|丁卯|甲辰|己未', 'hidden:0:亥:甲:1', 'hidden:3:未:乙:2']
    ];
    for (const [key, heavy, light] of cases) {
        const result = compare(modelFor(key), heavy, light);
        assert(result.status === 'source-baseline-category-ordered' && result.heavierBaselineActorKey === heavy
            && result.left.rootRole === 'exact-root', 'source-listed growth/root examples failed');
    }
    const model = modelFor('壬申|丙午|庚午|庚辰');
    const root = model.strengthSynthesis.rootActorStates[0];
    assert(compare(model, root.actorKey, root.actorKey).status === 'baseline-comparison-unresolved', '庚 source table was inferred');
});

test('unlisted or fabricated whole-branch endpoints cannot acquire a root category', () => {
    const model = modelFor();
    for (const bad of ['surface-branch:1:卯', 'hidden:1:卯:甲:0', 'hidden:0:辰:乙:2', 'visible:1:丁']) {
        assert(compare(model, bad, mao).status === 'baseline-comparison-unresolved', 'fabricated root accepted');
    }
});

test('missing, duplicate, wrong-level and contradictory root records fail closed', () => {
    const model = modelFor(), base = model.strengthSynthesis;
    const root = base.rootActorStates.find((item) => item.actorKey === mao);
    for (const roots of [base.rootActorStates.filter((item) => item !== root), [...base.rootActorStates, root],
        base.rootActorStates.map((item) => item === root ? { ...item, rootRole: 'exact-root' } : item),
        base.rootActorStates.map((item) => item === root ? { ...item, level: '余气' } : item),
        base.rootActorStates.map((item) => item === root ? { ...item, pillarIndex: 0 } : item)]) {
        assert(compare(model, mao, chen0, { ...base, rootActorStates: roots }).status === 'baseline-comparison-unresolved', 'malformed root record accepted');
    }
});

test('hidden actor evidence is required independently of root-presence labels', () => {
    const model = modelFor(), base = model.strengthSynthesis, inventory = base.contextualForcePartyMembershipInventory;
    const evidence = inventory.evidenceRecords.find((item) => item.actorKey === mao && item.sourceScope === 'hidden-modifier');
    for (const changed of [
        { ...inventory, actorProfiles: inventory.actorProfiles.filter((item) => item.actorKey !== mao) },
        { ...inventory, actorProfiles: [...inventory.actorProfiles, inventory.actorProfiles.find((item) => item.actorKey === mao)] },
        { ...inventory, evidenceRecords: inventory.evidenceRecords.filter((item) => item !== evidence) },
        { ...inventory, evidenceRecords: [...inventory.evidenceRecords, { ...evidence, gan: '甲' }] },
        { ...inventory, evidenceRecords: inventory.evidenceRecords.map((item) => item === evidence ? { ...item, sourceScope: 'surface-branch' } : item) }
    ]) assert(compare(model, mao, chen0, { ...base, contextualForcePartyMembershipInventory: changed }).status === 'baseline-comparison-unresolved', 'root presence bypassed hidden identity');
});

test('actual root effectiveness is retained but never converted by baseline ordering', () => {
    const model = modelFor(), base = model.strengthSynthesis;
    const changed = { ...base, rootActorStates: base.rootActorStates.map((item) => item.actorKey === mao
        ? { ...item, effectiveState: 'ineffective', resolutionStatus: 'synthetic-test-only' } : item) };
    const result = compare(model, mao, chen0, changed);
    assert(result.heavierBaselineActorKey === mao && result.left.actualEffectiveness === 'ineffective'
        && result.actualForceWinner === null, 'baseline label overwrote actual-effect state');
});

test('missing or inconsistent daymaster evidence cannot establish a baseline category', () => {
    const model = modelFor(), base = model.strengthSynthesis;
    for (const master of [null, { ...model.strengthEvidence.dayMaster, wuxing: '火' }]) {
        const changed = { ...model, strengthEvidence: { ...model.strengthEvidence, dayMaster: master } };
        assert(compare(changed, mao, chen0, base).status === 'baseline-comparison-unresolved', 'daymaster identity inferred');
    }
});

test('named comparison assembles independently scoped evidence and preserves its authored target', () => {
    const result = view(first).namedComparison;
    assert(result.daymasterActorKey === 'daymaster:2:庚' && result.counterActorKey === 'visible:1:丙', 'named anchor pair lost');
    assert(result.branchContributionReferences.length === 1 && result.contributionReferences.length === 3
        && result.localForceQualifiers.length === 1, 'verified evidence scopes missing');
    assert(result.sourceCalibration.authoredValue.relation === 'source-asserted-shen-sha-liang-ting'
        && result.sourceCalibration.purpose === 'calibration-target-only', 'authored pair comparison lost');
    assert(result.status === 'insufficient-comparison-evidence' && result.computedComparison === null && result.forceWinner === null,
        'authored target or available support became computed comparison');
    for (const key of ['daymaster-contribution-coverage-incomplete','named-counter-to-daymaster-realization-unresolved',
        'counter-foundation-effectiveness-and-profile-unresolved','source-backed-cross-axis-comparison-rule-missing']) {
        assert(result.blockers.includes(key), `required comparison gap lost: ${key}`);
    }
});

test('the second chart does not inherit the preceding chart verdict or reverse ineffective force', () => {
    const result = view(second).namedComparison;
    assert(result.sourceCalibration === null && result.branchContributionReferences.length === 0
        && result.localForceQualifiers[0].qualifier === 'source-asserted-ineffective', 'preceding chart evidence transferred');
    assert(result.localForceQualifiers[0].sourceRealization === 'unresolved' && result.forceWinner === null, 'ineffective force picked side');
});

test('the same named 丙 has its own seasonal state and different verified foundations in the two charts', () => {
    for (const [chartKey, exact, peers] of [
        [first, [], ['hidden:1:午:丁:0','hidden:2:午:丁:0']],
        [second, ['hidden:3:寅:丙:1'], ['hidden:0:午:丁:0','hidden:1:午:丁:0']]
    ]) {
        const result = view(chartKey).namedComparison;
        const { seasonal, foundation } = result.counterContext;
        assert(seasonal.state === '旺' && seasonal.monthZhi === '午' && seasonal.actorElement === '火'
            && seasonal.actorKey === result.counterActorKey && seasonal.sourceEvidenceIds.includes('CF-CC-S01'), 'counter season or source lost');
        assert(result.daymasterSeasonalBackground.state !== seasonal.state && !result.blockers.includes('counter-seasonal-standing-unresolved'), 'daymaster season copied');
        assert(JSON.stringify(foundation.exactRootRecords.map((row) => row.actorKey)) === JSON.stringify(exact)
            && JSON.stringify(foundation.sameElementRootRecords.map((row) => row.actorKey)) === JSON.stringify(peers), 'counter roots crossed anchors or positions');
        assert(!result.blockers.includes('counter-foundation-inventory-unresolved') && foundation.rootEffectivenessClassification === null
            && result.forceWinner === null, 'root presence closed actual strength');
    }
});

test('duplicate or contradictory month evidence suppresses seasonal standing independently of roots', () => {
    const model = modelFor(first), base = model.strengthSynthesis, bridge = base.qianliQuantitySemanticBridgeInventory;
    const surface = bridge.sourceSurfaceInventory, month = surface.branches.find((row) => row.position === 'month');
    for (const branches of [[...surface.branches, month], surface.branches.filter((row) => row !== month),
        surface.branches.map((row) => row === month ? { ...row, zhi: '巳' } : row)]) {
        const changed = { ...base, qianliQuantitySemanticBridgeInventory: { ...bridge, sourceSurfaceInventory: { ...surface, branches } } };
        const result = api.buildProfile(model, changed).namedComparison;
        assert(!result.counterContext.seasonal && result.counterContext.foundation && result.blockers.includes('counter-seasonal-standing-unresolved'), 'bad month certified seasonal context');
    }
});

test('incomplete, duplicate or misattributed roots cannot certify the counter inventory', () => {
    const model = modelFor(second), base = model.strengthSynthesis, bridge = base.qianliQuantitySemanticBridgeInventory;
    const hidden = bridge.hiddenModifierInventory, bing = hidden.find((row) => row.gan === '丙');
    for (const replacement of [null, [], hidden.filter((row) => row !== bing), [...hidden, bing],
        ...[{ level: '本气' }, { actorKey: 'visible:1:丙' }, { id: 'wrong-source' }, { scope: 'surface-branch' }].map((change) =>
            hidden.map((row) => row === bing ? { ...bing, ...change } : row))]) {
        const result = api.buildProfile(model, { ...base, qianliQuantitySemanticBridgeInventory: { ...bridge, hiddenModifierInventory: replacement } }).namedComparison;
        assert(!result.counterContext.foundation && result.counterContext.seasonal && result.blockers.includes('counter-foundation-inventory-unresolved'), 'bad roots certified as present or absent');
    }
});

test('both counter axes require the current named actor and ignore cached context', () => {
    const model = modelFor(first), base = model.strengthSynthesis, inventory = base.contextualForcePartyMembershipInventory;
    const changed = { ...base, contextualForcePartyMembershipInventory: {
        ...inventory, actorProfiles: inventory.actorProfiles.filter((row) => row.actorKey !== 'visible:1:丙')
    } };
    const result = api.buildProfile(model, changed).namedComparison;
    assert(!result.counterContext.foundation && !result.counterContext.seasonal && result.blockers.includes('named-anchor-identity-unresolved'), 'cached counter context bypassed binding');
});

test('the authored pair orders the same local restraint in either argument order', () => {
    const a = modelFor(first), b = modelFor(second);
    for (const pair of [[a,b],[b,a]]) {
        const result = api.comparePairedRestraint(...pair);
        assert(result.status === 'source-compared-local-restraint-ordered' && result.strongerLocalRestraintChartKey === first, 'source chart order lost');
        assert(result.records[0].verifiedContextActorKeys[0] === 'surface-branch:0:申' && result.records[1].verifiedContextActorKeys[0] === 'surface-branch:0:午', 'different seat contexts merged');
        assert(result.records[1].sourceRealization === 'unresolved' && result.wholeChartWinner === null && result.numericDifference === null, 'local source order promoted');
    }
    for (const pair of [[a,a],[a,modelFor(classical)],[null,b]]) {
        assert(api.comparePairedRestraint(...pair).status === 'outside-source-compared-pair', 'unpaired case accepted');
    }
});

test('paired order requires fresh local evidence and rejects conflicting, mixed or unknown runtime labels', () => {
    const a = modelFor(first), b = modelFor(second), base = a.strengthSynthesis, inventory = base.contextualForcePartyMembershipInventory;
    const relation = base.visibleStemFunctionRealizationRecords.find((row) => row.sourceActorKey === 'visible:0:壬' && row.targetActorKey === 'visible:1:丙');
    for (const changed of [
        { ...base, contextualForcePartyMembershipInventory: { ...inventory, actorProfiles: inventory.actorProfiles.filter((row) => row.actorKey !== 'surface-branch:0:申') } },
        ...['not-realized-in-source-context','unrecognized-state','unresolved'].map((realizationState) =>
            ({ ...base, visibleStemFunctionRealizationRecords: [...base.visibleStemFunctionRealizationRecords, { ...relation, realizationState }] }))
    ]) {
        const result = api.comparePairedRestraint({ ...a, strengthSynthesis: changed }, b);
        assert(result.status === 'paired-restraint-evidence-unresolved' && result.strongerLocalRestraintChartKey === null, 'unverified or conflicting local pair ordered');
    }
});

test('cached branch, force and authored comparison outputs cannot bypass current evidence', () => {
    const model = modelFor(first), base = model.strengthSynthesis, inventory = base.contextualForcePartyMembershipInventory;
    const result = api.buildProfile(model, { ...base, contextualForcePartyMembershipInventory: {
        ...inventory, actorProfiles: inventory.actorProfiles.filter((item) => item.actorKey !== 'surface-branch:3:辰')
    } }).namedComparison;
    assert(result.branchContributionReferences.length === 0 && result.sourceCalibration === null
        && result.localForceQualifiers.length === 1, 'cached verified output overrode missing branch evidence');
});

test('unrelated contribution anchors are excluded and reported rather than folded into the named side', () => {
    const model = modelFor(first), base = model.strengthSynthesis;
    const forged = { ...base.visibleStemDaymasterContributionRecords[0], id: 'TEST-UNRELATED', peerParticipantActorKeys: ['visible:3:庚','daymaster:2:辛'] };
    const result = api.buildProfile(model, { ...base, visibleStemDaymasterContributionRecords: [...base.visibleStemDaymasterContributionRecords, forged] }).namedComparison;
    assert(!result.contributionReferences.some((item) => item.id === forged.id) && result.excludedContributionIds.includes(forged.id)
        && result.blockers.includes('contribution-anchor-identity-mismatch'), 'unrelated anchor merged');
});

test('local realization disagreement survives into comparison blockers', () => {
    const model = modelFor(first), base = model.strengthSynthesis;
    const result = api.buildProfile(model, { ...base, visibleStemFunctionRealizationRecords: base.visibleStemFunctionRealizationRecords.map((item) =>
        item.sourceActorKey === 'visible:0:壬' && item.targetActorKey === 'visible:1:丙'
            ? { ...item, realizationState: 'not-realized-in-source-context' } : item) }).namedComparison;
    assert(result.blockers.includes('local-force-runtime-disagreement') && result.computedComparison === null, 'local disagreement silently averaged');
});

test('contrary resolved counter-to-daymaster outcomes remain a comparison conflict', () => {
    const model = modelFor(first), base = model.strengthSynthesis;
    const incoming = base.visibleStemFunctionRealizationRecords.find((item) => item.sourceActorKey === 'visible:1:丙' && item.targetActorKey === 'daymaster:2:庚');
    const result = api.buildProfile(model, { ...base, visibleStemFunctionRealizationRecords: [
        ...base.visibleStemFunctionRealizationRecords.filter((item) => item !== incoming),
        { ...incoming, realizationState: 'realized-in-source-context' },
        { ...incoming, id: 'TEST-CONTRARY', realizationState: 'not-realized-in-source-context' }
    ] }).namedComparison;
    assert(result.blockers.includes('named-counter-to-daymaster-realization-conflict') && result.forceWinner === null, 'resolved outcomes were treated as complete consistent evidence');
});

test('apparently resolved contribution records still cannot invent a cross-axis rule', () => {
    const model = modelFor(first), base = model.strengthSynthesis;
    const result = api.buildProfile(model, { ...base, visibleStemDaymasterContributionRecords: base.visibleStemDaymasterContributionRecords.map((item) =>
        ({ ...item, resolutionStatus: 'resolved-realized-daymaster-contribution', contributionState: 'realized-daymaster-contribution-in-source-context' })) }).namedComparison;
    assert(!result.blockers.includes('daymaster-contribution-coverage-incomplete')
        && result.blockers.includes('source-backed-cross-axis-comparison-rule-missing') && result.computedComparison === null,
        'input coverage supplied missing comparison law');
});

test('unknown charts preserve baseline review without a named comparison or whole-chart mapping', () => {
    assert(view(classical).namedComparison === null && view('甲辰|丁卯|甲子|戊未').namedComparison === null, 'named chart comparison generalized');
    const empty = api.buildProfile({}, {});
    assert(empty.chartKey === null && empty.namedComparison === null && !empty.baselineRoots.length, 'empty evidence completed');
});

test('the comparison extension preserves upstream strength, root states and typed effects', () => {
    for (const key of [classical, first, second, '戊辰|乙卯|辛丑|丁酉']) {
        const model = modelFor(key), base = model.strengthSynthesis, before = JSON.stringify(base);
        const extended = g.baziQualitativeComparisonEvidence.extendSynthesis(model, base);
        assert(extended.sufficiency === base.sufficiency && extended.dependencies === base.dependencies
            && extended.rootActorStates === base.rootActorStates && extended.visibleStemDaymasterContributionRecords === base.visibleStemDaymasterContributionRecords,
            'comparison extension changed upstream evidence');
        assert(JSON.stringify(base) === before && base.sufficiency.status === 'insufficient' && model.assessmentLayer.state === 'contract-only', 'final mapping enabled');
        assert(extended.qualitativeComparisonEvidence.relativeDominance === null && extended.qualitativeComparisonEvidence.finalStrength === null, 'baseline became global classification');
    }
    assert(modelFor('戊辰|乙卯|辛丑|丁酉').strengthSynthesis.contextualForcePartySourceRecipientSealDamageCalibration.result.execution.effectType === 'recipient-seal-damage', 'R29 authority changed');
});

const fourJia = '甲申|甲戌|甲寅|甲戌', weakClash = '甲寅|戊辰|丙寅|丙申', twoShen = '壬申|甲辰|丙寅|丙申';
const natal = g.baziSourceNatalRootOutcomes;
test('the heavy day 寅 baseline and the authored uprooting refer to the same physical root', () => {
    const model = modelFor(fourJia), base = model.strengthSynthesis;
    const root = base.sourceNatalRootInteraction.rootOutcome;
    const baseline = base.qualitativeComparisonEvidence.baselineRoots.find((row) => row.actorKey === root.rootActorKey);
    assert(baseline.category === 'source-heavy-root-category' && baseline.rootRecordId === root.rootStateId
        && root.anchorActorKey === 'daymaster:2:甲' && root.effectiveState === 'ineffective' && root.physicalPresence === 'present', 'root baseline or exact effect lost');
    assert(base.sourceNatalRootInteraction.clashes.length === 1 && base.sourceNatalRootInteraction.finalStrength === null
        && base.sufficiency.status === 'insufficient' && model.assessmentLayer.state === 'contract-only', 'source outcome generalized');
});
test('the paired weak clash establishes local force while leaving both 寅 root states open', () => {
    const record = modelFor(weakClash).strengthSynthesis.sourceNatalRootInteraction;
    assert(record.status === 'verified-source-weak-clash' && record.localClashForce === 'source-asserted-ineffective'
        && record.clashes.length === 2 && new Set(record.clashes.map((item) => item.yinActorKey)).size === 2
        && record.rootOutcome === null, 'weak clash became per-root effectiveness');
});
test('the two natal 申 together affect the named wood root without binding a visible holder or 丙 root', () => {
    const base = modelFor(twoShen).strengthSynthesis, record = base.sourceNatalRootInteraction;
    assert(record.status === 'verified-source-uprooted' && record.clashes.length === 2
        && new Set(record.clashes.map((item) => item.shenActorKey)).size === 2 && record.rootOutcome.rootActorKey === 'hidden:2:寅:甲:0'
        && record.rootOutcome.anchorActorKey === null && record.rootOutcome.rootStateId === null, 'root attributed to visible month or daymaster');
    assert(base.rootActorStates.every((row) => row.effectiveState === null) && record.clashes.every((row) => !row.effectiveState), 'joint result distributed over actors or clashes');
});
test('one missing, duplicated or misbound clash cannot satisfy the joint natal evidence', () => {
    const model = modelFor(twoShen), base = model.strengthSynthesis, effects = model.strengthEffects;
    const contexts = effects.branchStructureContexts, clash = contexts.find((row) => row.relationCode === 'BRANCH_SIX_CLASH');
    for (const changed of [contexts.filter((row) => row !== clash), [...contexts,clash], contexts.map((row) => row === clash
        ? { ...clash, participants: [clash.participants[0],clash.participants[0]] } : row)]) {
        const result = natal.evaluate({ ...model, strengthEffects: { ...effects, branchStructureContexts: changed } }, base);
        assert(result.status === 'clash-identity-unresolved' && !result.rootOutcome, 'partial or duplicate joint evidence accepted');
    }
    const result = natal.evaluate({ ...model, structures: model.structures.filter((row) => row.id !== clash.structureRef) }, base);
    assert(!result.rootOutcome, 'structure lookup skipped');
});
test('root identity, existing effectiveness and structure references survive independent revalidation', () => {
    const model = modelFor(fourJia), base = model.strengthSynthesis, root = base.rootActorStates[0];
    for (const changed of [[], [root, root], [{ ...root, level: '余气' }], [{ ...root, relatedStructureRefs: [] }],
        [{ ...root, resolutionStatus: 'resolved', effectiveState: 'effective' }]]) {
        assert(natal.evaluate(model, { ...base, rootActorStates: changed }).status === 'root-evidence-unresolved', 'inconsistent current root accepted');
    }
    const inventory = base.contextualForcePartyMembershipInventory;
    for (const actorKey of ['hidden:2:寅:甲:0', 'surface-branch:0:申']) {
        const changed = { ...base, contextualForcePartyMembershipInventory: { ...inventory, actorProfiles: inventory.actorProfiles.filter((row) => row.actorKey !== actorKey) } };
        assert(!natal.evaluate(model, changed).rootOutcome, 'cached source outcome bypassed missing actor');
    }
    for (const records of [[], base.rootSixRelationRecords.map((item) => ({ ...item, effectiveState: 'effective' }))]) {
        assert(!natal.evaluate(model, { ...base, rootSixRelationRecords: records }).rootOutcome, 'inconsistent root interaction accepted');
    }
});
test('a co-located 丙 root cannot supply the missing 甲 hidden record, and a missing cover prevents a force judgment', () => {
    const model = modelFor(twoShen), base = model.strengthSynthesis, bridge = base.qianliQuantitySemanticBridgeInventory;
    const changed = { ...base, qianliQuantitySemanticBridgeInventory: { ...bridge,
        hiddenModifierInventory: bridge.hiddenModifierInventory.filter((row) => row.actorKey !== 'hidden:2:寅:甲:0') } };
    assert(natal.evaluate(model, changed).status === 'root-evidence-unresolved', 'co-located stem borrowed root verdict');
    const other = modelFor(weakClash), s = other.strengthSynthesis, inv = s.contextualForcePartyMembershipInventory;
    const result = natal.evaluate(other, { ...s, contextualForcePartyMembershipInventory: { ...inv, actorProfiles: inv.actorProfiles.filter((row) => row.actorKey !== 'visible:3:丙') } });
    assert(result.status === 'covering-stem-unresolved' && result.localClashForce === null, 'missing natal cover ignored');
});
test('a different hour or a prior comparison case cannot inherit natal uprooting', () => {
    for (const key of ['甲申|甲戌|甲寅|丙寅', first, second, classical]) assert(modelFor(key).strengthSynthesis.sourceNatalRootInteraction === null, 'outcome generalized across charts');
    assert(natal.evaluate() === null, 'empty model matched a registered case');
});

const springDouble = '甲申|丙寅|甲申|庚午', springWu = '壬申|壬寅|壬午|甲辰';
const autumnActivation = '辛巳|丙申|壬寅|庚戌', twoYin = '丙寅|庚寅|甲申|乙丑';
const calibrationFor = (key) => modelFor(key).strengthSynthesis.yinShenConditionCalibration;
test('two 申 clashes with month 寅 pass the example while the source limits the no-harm judgment to wood', () => {
    const result = calibrationFor(springDouble);
    assert(result.signals.length === 2 && new Set(result.signals.map((row) => row.structureRef)).size === 2
        && result.signals.every((row) => row.conditionStatus === 'resolved' && row.favoredBranchActorKey === 'surface-branch:1:寅'
            && row.fireEvidence.map((fire) => fire.symbol).join('') === '丙午'), 'wrong natal positions or surface evidence');
    assert(result.observation.observation === 'wood-spared' && result.observation.yinActivatesShen === null
        && result.computedRootEffect === null && result.computedClashWinner === null, 'the wood judgment was widened');
});
test('day 午 alone supplies surface fire in the 戰局 example without importing fortune clashes', () => {
    const result = calibrationFor(springWu), signal = result.signals[0];
    assert(result.signals.length === 1 && signal.fireEvidence.length === 1 && signal.fireEvidence[0].pillarIndex === 2
        && signal.fireEvidence[0].symbol === '午' && signal.conditionStatus === 'resolved', 'fortune or hidden fire used');
    assert(result.observation.directionComparison === 'yin-to-shen-activation-not-stated', 'context treated as direct validation');
});
test('the adjacent 战局 case lacks surface fire despite hidden 丙 and retains the joint pressure on wood', () => {
    const result = calibrationFor('壬申|壬寅|壬申|辛丑');
    assert(result.signals.length === 2 && result.signals.every((row) => row.reasonCode === 'surface-element-conditions-not-met'
        && !row.fireEvidence.length && row.favoredBranchActorKey === null), 'fire inferred from 寅 or a reverse preference invented');
    assert(result.observation.observation === 'wood-cannot-withstand-joint-clash' && !result.observation.uprootedRootActorKey
        && result.computedRootEffect === null, 'joint pressure split across roots');
});
test('in 申 month the text explicitly activates 申 even though the 寅-month example does not match', () => {
    const result = calibrationFor(autumnActivation), signal = result.signals[0], observation = result.observation;
    assert(signal.reasonCode === 'target-not-month-command' && signal.favoredBranchActorKey === null
        && observation.structureRef === signal.structureRef && observation.directionComparison === 'activation-outside-example-conditions',
        'condition miss erased the observed direction or favored the reverse side');
    assert(observation.rootObservation === 'source-asserted-bing-root-uprooted' && observation.uprootedRootActorKey === null
        && result.computedRootEffect === null, 'an ambiguous 丙 root was localized');
});
test('only the month 寅 receives the signal when another natal 寅 clashes with the same 申', () => {
    const result = calibrationFor(twoYin);
    assert(result.signals.length === 2 && result.signals.find((row) => row.yinActorKey === 'surface-branch:0:寅').favoredBranchActorKey === null
        && result.signals.find((row) => row.yinActorKey === 'surface-branch:1:寅').conditionStatus === 'resolved', 'month signal spread to a repeated branch');
    assert(result.observation.id === 'YSC-04' && result.observation.yinActivatesShen === null, 'fire advice became a realized direction');
});
test('hidden-only fire does not meet the example and unknown charts may match without source calibration', () => {
    const hidden = calibrationFor('壬申|壬寅|壬子|甲辰'), other = calibrationFor('壬申|壬寅|壬午|乙巳');
    assert(!hidden.observation && !hidden.signals[0].fireEvidence.length && hidden.signals[0].reasonCode === 'surface-element-conditions-not-met', '藏丙 used as visible fire');
    assert(other.signals[0].conditionStatus === 'resolved' && other.observation === null && other.computedClashWinner === null, 'near match imported authored outcome');
    assert(calibrationFor(classical) === null, 'chart without 寅申 received calibration');
});
test('changed surface actors, mismatched chart snapshots and missing clash evidence suppress cached observations', () => {
    const model = modelFor(springWu), base = model.strengthSynthesis, inv = base.contextualForcePartyMembershipInventory;
    const evaluate = g.baziYinShenConditionCalibration.evaluate;
    for (const key of ['visible:0:壬','surface-branch:2:午']) {
        const result = evaluate(model, { ...base, contextualForcePartyMembershipInventory: {
            ...inv, actorProfiles: inv.actorProfiles.filter((row) => row.actorKey !== key) } });
        assert(result.status === 'surface-evidence-unresolved' && !result.signals.length && !result.observation, 'cached labels bypassed surface binding');
    }
    const evidence = model.strengthEvidence.evidence;
    const changed = { ...model, strengthEvidence: { ...model.strengthEvidence, evidence: {
        ...evidence, seasonalState: { ...evidence.seasonalState, monthZhi: '申' } } } };
    assert(evaluate(changed, base).status === 'surface-evidence-unresolved', 'month snapshots disagreed silently');
    assert(evaluate({ ...model, structures: [] }, base).status === 'clash-evidence-unresolved', 'missing structure retained a source outcome');
});

const warmFirst = '甲申|丙子|庚辰|戊寅', warmSecond = '己酉|丙子|庚辰|甲申', haiRescue = '壬申|辛亥|辛酉|庚寅';
const fireReview = g.baziNatalFireRootComparison.evaluate;
test('the 寒暖 first chart binds the active root of month 丙 to hour 寅 under the year-hour clash', () => {
    const base = modelFor(warmFirst).strengthSynthesis, result = base.natalFireRootComparison;
    assert(result.status === 'verified-natal-fire-root-in-use' && result.rootUse.anchorActorKey === 'visible:1:丙'
        && result.rootUse.inventoryRootActorKey === 'hidden:3:寅:丙:1' && result.rootUse.evidenceRecordIds.length
        && result.rootUse.effectiveState === 'effective' && result.clash.shenActorKey === 'surface-branch:0:申'
        && result.clash.yinActorKey === result.rootUse.bearingBranchActorKey, 'wrong holder, branch or hidden correspondence');
    assert(result.evidence.some((span) => span.passage === 'second' && span.referent === 'first')
        && result.foundation.rootEffectivenessClassification === null && base.rootActorStates.every((row) => row.effectiveState === null)
        && result.finalStrength === null, 'paired provenance or scoped outcome lost');
});
test('the second chart has a visible 丙 with neither exact nor same-element natal roots', () => {
    const result = modelFor(warmSecond).strengthSynthesis.natalFireRootComparison;
    assert(result.status === 'verified-no-natal-fire-root' && result.foundation.actorKey === 'visible:1:丙'
        && result.foundation.exactRootPresence === 'absent' && result.foundation.sameElementRootPresence === 'absent'
        && result.rootUse === null && result.clash === null && result.evidence.every((span) => span.referent === 'second'), 'fortune or preceding root imported');
});
test('absence requires all four pillars of hidden evidence and rejects both injected fortune 丁 and conflicting evidence', () => {
    const model = modelFor(warmSecond), base = model.strengthSynthesis, bridge = base.qianliQuantitySemanticBridgeInventory;
    const all = bridge.hiddenModifierInventory;
    for (const changed of [null, [], all.slice(1), [...all, all[0]], [...all, { ...all[0], gan: '丁', wuxing: '火', zhi: '戌' }]]) {
        assert(fireReview(model, { ...base, qianliQuantitySemanticBridgeInventory: { ...bridge, hiddenModifierInventory: changed } })
            .status === 'foundation-evidence-unresolved', 'unverified absence certified');
    }
    const inv = base.contextualForcePartyMembershipInventory;
    const forged = { ...inv.evidenceRecords.find((row) => row.sourceScope === 'hidden-modifier'), gan: '丁', wuxing: '火' };
    const result = fireReview(model, { ...base, contextualForcePartyMembershipInventory: { ...inv, evidenceRecords: [...inv.evidenceRecords,forged] } });
    assert(result.status === 'source-inventory-disagreement', 'contradictory fire ignored');
});
test('missing or duplicate year-hour clash and missing hidden-root identity prevent positive root use', () => {
    const model = modelFor(warmFirst), base = model.strengthSynthesis, effects = model.strengthEffects;
    const contexts = effects.branchStructureContexts, clash = contexts.find((row) => row.relationCode === 'BRANCH_SIX_CLASH');
    for (const changed of [contexts.filter((row) => row !== clash), [...contexts,clash]]) {
        assert(fireReview({ ...model, strengthEffects: { ...effects, branchStructureContexts: changed } }, base)
            .status === 'clash-evidence-unresolved', 'missing or ambiguous activation accepted');
    }
    const inv = base.contextualForcePartyMembershipInventory;
    const result = fireReview(model, { ...base, contextualForcePartyMembershipInventory: { ...inv,
        actorProfiles: inv.actorProfiles.filter((row) => row.actorKey !== 'hidden:3:寅:丙:1') } });
    assert(result.status === 'hidden-actor-unresolved' && result.rootUse === null, 'cached positive root bypassed actor identity');
});
test('亥解申冲 requires the natal clash and exact 寅亥 harmony and establishes only a branch rescue', () => {
    const model = modelFor(haiRescue), base = model.strengthSynthesis, result = base.natalFireRootComparison;
    assert(result.status === 'verified-branch-rescue' && result.rescue.rescuer === 'surface-branch:1:亥'
        && result.rescue.beneficiary === 'surface-branch:3:寅' && result.rootUse === null && result.foundation === null, 'rescue distributed over hidden stems');
    for (const ref of [result.clash.structureRef, result.rescue.harmonyStructureRef]) {
        assert(fireReview({ ...model, structures: model.structures.filter((row) => row.id !== ref) }, base)
            .status === 'rescue-structure-unresolved', 'cached rescue or partial structure accepted');
    }
});
test('near-matches and other distant clashes receive no imported fire-root or rescue judgment', () => {
    for (const key of ['甲申|丙子|庚辰|丙寅', fourJia, autumnActivation, springWu]) {
        assert(modelFor(key).strengthSynthesis.natalFireRootComparison === null, 'case-specific judgment generalized');
    }
});

const shenActivatesYin = '丁卯|辛亥|丙寅|丙申', distantSeal = '辛卯|丙申|癸卯|甲寅';
const compareActivations = g.baziYinShenConditionCalibration.compareActivations;
test('the two 闲神 passages explicitly activate opposite branches at equal spacing', () => {
    for (const pair of [[shenActivatesYin,autumnActivation],[autumnActivation,shenActivatesYin]]) {
        const result = compareActivations(...pair.map(modelFor));
        assert(result.status === 'compared-source-activations' && result.sameSpacing && result.sameDirectionByBranch === false, 'spacing determined source direction');
        for (const row of [result.left,result.right]) {
            assert(row.chartKey === pair[row === result.left ? 0 : 1] && row.placement.interveningPillarCount === 0 && row.structureRef, 'source identity or physical spacing lost');
            if (row.chartKey === shenActivatesYin) {
                assert(row.fromActorKey === 'surface-branch:3:申' && row.toActorKey === 'surface-branch:2:寅', '申→寅 reversed');
            } else assert(row.fromActorKey === 'surface-branch:2:寅' && row.toActorKey === 'surface-branch:1:申', '寅→申 reversed');
        }
    }
});
test('new 闲神 activation does not attach the other chart’s 丙 root outcome or negate the reverse direction', () => {
    const obs = calibrationFor(shenActivatesYin).observation;
    assert(obs.directionComparison === 'shen-to-yin-activation-stated' && obs.yinActivatesShen === null
        && !obs.rootObservation && obs.uprootedRootActorKey === null, 'unmentioned direction or root outcome inferred');
});
test('the distant 八格 passage binds seal damage and preserves the two possible 卯 positions', () => {
    const result = calibrationFor(distantSeal), obs = result.observation, signal = result.signals[0];
    assert(signal.placement.betweenPositions.join(',') === 'day' && signal.placement.interveningPillarCount === 1
        && signal.placement.shenPosition === 'month' && signal.placement.yinPosition === 'hour', 'wrong intervening position');
    assert(obs.structureRef === signal.structureRef && obs.aspectEvidence.holderActorKey === signal.shenActorKey
        && obs.helperCandidateActorKeys.join(',') === 'surface-branch:0:卯,surface-branch:2:卯'
        && obs.aspectEvidence.helperPositionSpecified === false && !obs.activation && !obs.uprootedRootActorKey, 'seal damage assigned a direction, helper position or root');
    assert(calibrationFor('辛卯|丙申|癸卯|壬戌') === null, 'the preceding 八格 chart inherited the later clash');
});
test('one verified placement representation follows each physical clash across R37, R38 and R39', () => {
    const base = modelFor(twoShen).strengthSynthesis;
    const joint = base.sourceNatalRootInteraction;
    assert(joint.clashes.length === 2 && joint.rootOutcome.rootActorKey === 'hidden:2:寅:甲:0', 'joint outcome lost');
    for (const clash of joint.clashes) {
        const signal = base.yinShenConditionCalibration.signals.find((row) => row.structureRef === clash.structureRef);
        assert(JSON.stringify(signal.placement) === JSON.stringify(clash.placement) && !clash.effectiveState, 'joint verdict became an individual force judgment');
    }
    assert(joint.clashes.map((row) => row.placement.interveningPillarCount).sort().join(',') === '0,1', 'distinct distances lost in the joint case');
    for (const key of [warmFirst,haiRescue]) {
        const record = modelFor(key).strengthSynthesis.natalFireRootComparison;
        assert(record.clash.placement.betweenPositions.join(',') === 'month,day' && record.clash.placement.interveningPillarCount === 2,
            'year-hour clash mislabeled');
        assert(key === warmFirst ? record.rootUse.effectiveState === 'effective' : record.rescue && record.rootUse === null, 'same spacing merged root use with branch rescue');
    }
});
test('direction comparisons reject unrelated outcomes, duplicate charts, synthetic placement and stale source views', () => {
    const model = modelFor(shenActivatesYin), other = modelFor(autumnActivation);
    for (const invalid of [model, null, modelFor('丁卯|辛亥|丙寅|甲申'), modelFor(distantSeal), modelFor(warmFirst)]) {
        const result = compareActivations(model,invalid);
        assert(result.status === 'distinct-source-activations-required' && result.sameDirectionByBranch === null, 'direction inferred without two independent activation statements');
    }
    assert(compareActivations({ ...model, structures: [] },other).left === null, 'cached source output survived missing live structure');
});

const withheld = '丙申|己亥|庚辰|戊寅';
const auditOrder = g.baziYinShenConditionCalibration.auditPillarOrder;
test('a year-to-day removal refutes a later-only positive clash claim while leaving activation open', () => {
    const findings = auditOrder([fourJia,shenActivatesYin,autumnActivation].map(modelFor));
    const removal = findings.records.find((item) => item.caseId === 'NRO-01');
    assert(removal.kind === 'removal' && removal.placements[0].fromPosition === 'year' && removal.placements[0].toPosition === 'day'
        && removal.placements[0].pillarOrder === 'earlier-to-later' && removal.span.includes('冲去'), 'removal direction not source-bound');
    assert(findings.singleSourcePositiveClash.status === 'refuted-by-reviewed-case'
        && findings.singleSourcePositiveClash.counterexampleCaseIds.join() === 'NRO-01', 'earlier removal lost');
    for (const scoped of [findings.activation, findings.adjacentActivation]) {
        assert(scoped.status === 'undetermined' && scoped.reviewedCaseIds.join() === 'YSC-03,YSC-06'
            && !scoped.counterexampleCaseIds.length, 'removal used as an activation or absence used as proof');
    }
    const pair = compareActivations(modelFor(shenActivatesYin), modelFor(autumnActivation));
    assert(pair.samePillarOrder && !pair.sameDirectionByBranch && pair.left.pillarOrder === 'later-to-earlier'
        && pair.right.pillarOrder === 'later-to-earlier', 'branch and pillar directions conflated');
});
test('何知 retains the natal year-to-hour clash and the source-withheld direction without negating its reverse', () => {
    const v = calibrationFor(withheld), w = v.observation.withheldClash;
    assert(v.signals.length === 1 && w.structureRef === v.signals[0].structureRef && w.fromActorKey === 'surface-branch:0:申'
        && w.toActorKey === 'surface-branch:3:寅' && w.pillarOrder === 'earlier-to-later'
        && v.observation.contextActorKey === 'surface-branch:1:亥', 'physical clash or author’s withheld direction missing');
    assert(!v.observation.activation && v.observation.yinActivatesShen === null && v.computedRootEffect === null, 'opposite action or root effect invented');
    const a = auditOrder([modelFor(withheld)]);
    assert(a.records[0].kind === 'withheld-clash' && a.singleSourcePositiveClash.status === 'undetermined'
        && !a.singleSourcePositiveClash.reviewedCaseIds.length, 'withheld clash counted as a positive action');
});
test('joint 申 actions straddle 寅 and remain one observation per chart in the order audit', () => {
    const audit = auditOrder([modelFor(twoShen),modelFor('壬申|壬寅|壬申|辛丑')]);
    assert(audit.records.length === 2 && audit.records.every((row) => row.kind === 'joint-clash'
        && row.placements.length === 2 && new Set(row.placements.map((x) => x.pillarOrder)).size === 2
        && new Set(row.placements.map((x) => x.toActorKey)).size === 1), 'collective scope collapsed or split');
    assert(!audit.singleSourcePositiveClash.reviewedCaseIds.length, 'one group supplied two independent direction observations');
});
test('missing context and unsupported charts cannot supply directional cases; repeated charts are counted once', () => {
    const m = modelFor(withheld), base = m.strengthSynthesis, inv = base.contextualForcePartyMembershipInventory;
    const broken = { ...m, strengthSynthesis: { ...base, contextualForcePartyMembershipInventory: { ...inv,
        actorProfiles: inv.actorProfiles.filter((row) => row.actorKey !== 'surface-branch:1:亥') } } };
    assert(!auditOrder([broken,modelFor(distantSeal),modelFor(haiRescue),null]).records.length, 'unverified assertion or branch aspect supplied an action');
    const a = modelFor(fourJia), b = modelFor(autumnActivation);
    assert(JSON.stringify(auditOrder([a,b,a,broken])) === JSON.stringify(auditOrder([b,a])), 'order or duplicated model changed audit');
    const stripped = { ...a, strengthSynthesis: { ...a.strengthSynthesis, rootActorStates: [] } };
    assert(!auditOrder([stripped]).records.length && auditOrder().activation.status === 'undetermined', 'cached removal or empty corpus accepted');
});

const liqiFirst = '丁亥|庚戌|甲辰|壬申', liqiSecond = '乙亥|庚辰|甲戌|壬申';
const generationView = (key) => modelFor(key).strengthSynthesis.sourceBranchGeneration;
test('何知 independently attests hour 寅 supporting the use-element fire', () => {
    const base = modelFor(withheld).strengthSynthesis;
    const { support } = base.sourceBranchGeneration;
    assert(support.fromActorKey === 'surface-branch:3:寅' && support.reading === 'support-attested'
        && support.target.kind === 'use-element' && support.target.element === '火' && support.target.actorKey === null
        && support.roleSpan === '以火为用' && Object.isFrozen(support.target), 'target scope or source assertion lost');
    assert(base.yinShenConditionCalibration.observation.withheldClash.toActorKey === support.fromActorKey, 'wrong shared branch');
});
test('removing the clash leaves the independently evidenced support readable even with a cached synthesis', () => {
    const model = modelFor(withheld), base = model.strengthSynthesis;
    const ref = base.yinShenConditionCalibration.observation.structureRef;
    const edited = { ...model, structures: model.structures.filter((row) => row.id !== ref) };
    const result = g.baziQualitativeComparisonEvidence.extendSynthesis(edited,base);
    assert(!result.yinShenConditionCalibration.observation && result.sourceBranchGeneration.support.reading === 'support-attested',
        'clash was a prerequisite for support or a cached clash survived');
});
test('a mislabeled or duplicated hour evidence record withholds support independently of the clash', () => {
    const model = modelFor(withheld), base = model.strengthSynthesis, se = model.strengthEvidence;
    const rows = se.evidence.branchQi, hour = rows.find((row) => row.position === 'hour');
    for (const branchQi of [rows.map((row) => row === hour ? { ...row, id: 'SE06' } : row), [...rows,hour]]) {
        const edited = { ...model, strengthEvidence: { ...se, evidence: { ...se.evidence, branchQi } } };
        const result = g.baziQualitativeComparisonEvidence.extendSynthesis(edited,base);
        assert(result.sourceBranchGeneration.status === 'branch-evidence-unresolved' && result.sourceBranchGeneration.support === null
            && result.yinShenConditionCalibration.observation.withheldClash, 'one missing witness erased or authorized both readings');
    }
});
test('理气 binds 彼 and 此 to their respective day seats and preserves the modality of 能', () => {
    const a = generationView(liqiFirst), b = generationView(liqiSecond);
    assert(a.support.fromActorKey === 'surface-branch:2:辰' && a.support.reading === 'support-possible'
        && a.support.referent === 'previous-chart-in-second-commentary' && !a.attributedReading, 'previous chart lost');
    assert(b.support.fromActorKey === 'surface-branch:2:戌' && b.support.reading === 'support-unavailable'
        && b.support.referent === 'current-chart' && b.attributedReading.status === 'reported-and-challenged'
        && b.attributedReading.span === '含合忘冲', 'second chart or attribution lost');
    assert([a,b].every((r) => r.support.target.actorKey === 'daymaster:2:甲'), 'seasonal or hidden target substituted');
});
test('a changed pillar, missing branch binding or mismatched live chart cannot inherit a reading', () => {
    for (const key of [warmFirst,haiRescue,'乙亥|庚戌|甲辰|壬申']) assert(generationView(key) === null, 'near match accepted');
    const model = modelFor(liqiSecond), base = model.strengthSynthesis, inv = base.contextualForcePartyMembershipInventory;
    const incomplete = { ...base, contextualForcePartyMembershipInventory: { ...inv,
        actorProfiles: inv.actorProfiles.filter((row) => row.actorKey !== 'surface-branch:2:戌') } };
    assert(g.baziSourceBranchGeneration.evaluate(model,incomplete).support === null, 'unbound day seat accepted');
    const se = model.strengthEvidence;
    const edited = { ...model, strengthEvidence: { ...se, evidence: { ...se.evidence,
        seasonalState: { ...se.evidence.seasonalState, monthZhi: '戌' } } } };
    assert(g.baziSourceBranchGeneration.evaluate(edited,base).status === 'chart-evidence-unresolved', 'cached chart accepted');
});

const directSource = g.baziVisibleStemFunctionRealizationSource;
test('理气 first chart refines two different incoming functions to the same 甲', () => {
    const base = modelFor(liqiFirst).strengthSynthesis, records = base.visibleStemFunctionRealizationSourceRecords;
    assert(records.length === 2 && records.every((r) => r.targetActorKey === 'daymaster:2:甲' && r.flow === 'inbound-to-daymaster'
        && r.realizationState === 'realized-in-source-context' && r.actorGlobalEffectiveState === null
        && r.sourceContext.includes(r.sourceTerm) && r.sourceProvenance.sourceUrl), 'source provenance or scope lost');
    for (const [key,type] of [['visible:1:庚','restraint'],['visible:3:壬','generation']]) {
        const row = records.find((r) => r.sourceActorKey === key);
        const refined = base.visibleStemFunctionRealizationRecords.filter((r) => r.sourcePatternId === row.sourcePatternId);
        assert(row.functionType === type && refined.length === 1 && refined[0].upstreamDirectedFunctionRecordId
            && base.visibleStemDirectedFunctionRecords.some((r) => r.id === row.upstreamDirectedFunctionRecordId),
            'source result did not refine the existing directed function');
        const contribution = base.visibleStemDaymasterContributionRecords.find((r) => r.sourceActorKey === key && r.functionType === type);
        assert(contribution?.functionRealizationState === 'realized-in-source-context'
            && contribution.resolutionStatus === 'unresolved-realized-edge-profile-context', 'source realization became a settled contribution');
    }
    assert(base.sourceBranchGeneration.support.reading === 'support-possible'
        && base.sufficiency.status === 'insufficient' && !records.some((r) => r.targetActorKey === 'visible:0:丁'),
        'branch capacity or lack of harm became a third realized edge or a final strength verdict');
});
test('理气 second chart retains unresolved 壬生甲 and 庚克甲 at identical positions', () => {
    for (const key of [liqiSecond, '丁亥|庚辰|甲戌|壬申']) {
        const base = modelFor(key).strengthSynthesis;
        assert(!base.visibleStemFunctionRealizationSourceRecords.length, 'first case transferred');
        const incoming = base.visibleStemFunctionRealizationRecords.filter((r) => r.targetActorKey === 'daymaster:2:甲'
            && ['visible:1:庚','visible:3:壬'].includes(r.sourceActorKey));
        assert(incoming.length === 2 && incoming.every((r) => r.realizationState === 'unresolved'), 'silence resolved as a verdict');
    }
});
test('each 理气 reading requires its own unique directed function and the linked realization record', () => {
    const model = modelFor(liqiFirst), base = model.strengthSynthesis, directed = base.visibleStemDirectedFunctionRecords;
    const ren = directed.find((row) => row.sourceActor?.actorKey === 'visible:3:壬');
    const existing = base.visibleStemFunctionRealizationRecords;
    for (const fields of [{ visibleStemDirectedFunctionRecords: directed.filter((row) => row !== ren) },
        { visibleStemDirectedFunctionRecords: [...directed,ren] },
        { visibleStemFunctionRealizationRecords: existing.map((row) => row.upstreamDirectedFunctionRecordId === ren.id
            ? { ...row, upstreamDirectedFunctionRecordId: 'unrelated' } : row) }]) {
        const records = directSource.buildDirectSourceRecords(model,{ ...base,...fields });
        assert(records.length === 1 && records[0].sourceActorKey === 'visible:1:庚', 'damage to one relation changed the other');
    }
});
test('a cached first-chart key cannot authorize source readings against a changed live month branch', () => {
    const model = modelFor(liqiFirst), base = model.strengthSynthesis, se = model.strengthEvidence;
    const changed = { ...model, strengthEvidence: { ...se, evidence: { ...se.evidence,
        seasonalState: { ...se.evidence.seasonalState, monthZhi:'辰' } } } };
    assert(directSource.buildStructuredChartKey(changed,base) === liqiFirst
        && !directSource.buildDirectSourceRecords(changed,base).length, 'stale branch evidence authorized the first chart');
});

const yiGengUntransformed = '乙未|庚辰|戊辰|丙辰';
const transformationFor = (key) => modelFor(key).strengthSynthesis.natalStemTransformationReading;
test('the same year 乙 and month 庚 in 辰 month have opposite explicit transformation readings', () => {
    const yes = transformationFor(liqiSecond), no = transformationFor(yiGengUntransformed);
    for (const view of [yes,no]) {
        assert(view.status === 'verified-source-reading' && view.chartKey.split('|')[1] === '庚辰' && view.combination.structureRef
            && view.combination.participantActorKeys.join(',') === 'visible:0:乙,visible:1:庚', 'pair or month mismatch');
    }
    assert(yes.reading.state === 'transformation-attested' && yes.reading.resultElement === '金'
        && yes.reading.consequenceSpan === '反助其暴', 'result or source consequence lost');
    assert(no.reading.state === 'transformation-denied' && no.reading.span.includes('合而不化') && no.reading.resultElement === null
        && no.reading.consequenceSpan === null, 'negative case inherited a product or consequence');
});
test('the 丁壬 structural pair in the first 理气 chart has no stated transformation outcome', () => {
    const base = modelFor(liqiFirst).strengthSynthesis, view = base.natalStemTransformationReading;
    assert(view.combination.participantActorKeys.join(',') === 'visible:0:丁,visible:3:壬'
        && view.reading.state === 'transformation-not-stated' && view.reading.span === null && view.reading.resultElement === null,
        'silence assigned a transformation or a denial');
    assert(base.visibleStemFunctionRealizationSourceRecords.length === 2, 'R43 directed judgments lost');
});
test('combination evidence requires its current unique structure id; display wording cannot supply a result', () => {
    const model = modelFor(liqiSecond), base = model.strengthSynthesis;
    const read = (structures) => g.baziNatalStemTransformationReadings.evaluate({ ...model,structures },base);
    const ref = base.natalStemTransformationReading.combination.structureRef;
    const pair = model.structures.find((r) => r.id === ref), rest = model.structures.filter((r) => r !== pair);
    for (const structures of [rest, [...rest,pair,pair], [...rest,{ ...pair,id:'unlinked' }], [...rest,{ ...pair,code:'STEM_CLASH' }],
        [...model.structures,{ ...pair,code:'STEM_CLASH' }]]) {
        const result = read(structures);
        assert(result.status === 'combination-evidence-unresolved' && result.reading === null,
            'missing, ambiguous or mismatched structure accepted');
    }
    assert(read([...rest,{ ...pair,text:'合而不化' }]).reading.resultElement === '金', 'display text overrode the source');
});
test('a near chart, changed month or missing operand cannot inherit a cached transformation', () => {
    assert(transformationFor('乙亥|庚辰|甲戌|甲子') === null, 'same pillars at the combination generalized');
    const model = modelFor(liqiSecond), base = model.strengthSynthesis, inv = base.contextualForcePartyMembershipInventory;
    const evaluate = g.baziNatalStemTransformationReadings.evaluate;
    const noYi = { ...base,contextualForcePartyMembershipInventory:{ ...inv,
        actorProfiles:inv.actorProfiles.filter((row) => row.actorKey !== 'visible:0:乙') } };
    const unbound = evaluate(model,noYi);
    assert(unbound.status === 'actor-evidence-unresolved' && unbound.reading === null, 'operand ignored');
    const se = model.strengthEvidence, changed = { ...model,strengthEvidence:{ ...se,evidence:{ ...se.evidence,
        seasonalState:{ ...se.evidence.seasonalState,monthZhi:'戌' } } } };
    const stale = evaluate(changed,base);
    assert(stale.status === 'chart-evidence-unresolved' && stale.reading === null, 'stale chart accepted');
});
test('the source-named metal result does not become a new actor or a directed daymaster outcome', () => {
    const base = modelFor(liqiSecond).strengthSynthesis, view = base.natalStemTransformationReading;
    assert(Object.isFrozen(view.reading) && !Object.hasOwn(view.reading,'actorKey') && !Object.hasOwn(view.combination,'targetActorKey')
        && base.contextualForcePartyTransformationResultIdentity.resolvedRuntimeSourceEndpointCount === 0
        && base.visibleStemFunctionRealizationSourceRecords.length === 0, 'transformation reading became executable');
    assert(base.sourceBranchGeneration.attributedReading.status === 'reported-and-challenged'
        && base.sourceBranchGeneration.support.reading === 'support-unavailable', 'quoted popular view replaced author attribution');
});

console.log(`\nQualitative Comparison Evidence tests: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);

