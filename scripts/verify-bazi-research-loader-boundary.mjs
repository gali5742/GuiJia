import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const migratedModules = Object.freeze([
    'js/bazi-clash-rescue-context.js',
    'js/bazi-root-clash-source-outcome.js',
    'js/bazi-root-clash-interaction-effect.js',
    'js/bazi-visible-stem-functional-availability.js',
    'js/bazi-visible-stem-function-reachability.js',
    'js/bazi-visible-stem-directed-function.js',
    'js/bazi-visible-stem-function-coverage.js',
    'js/bazi-visible-stem-function-realization.js',
    'js/bazi-visible-stem-function-realization-source.js',
    'js/bazi-visible-stem-actor-interaction-aggregation.js',
    'js/bazi-visible-stem-actor-function-composition.js',
    'js/bazi-visible-stem-actor-profile-interpretation.js',
    'js/bazi-visible-stem-daymaster-contribution.js',
    'js/bazi-qianli-strength-composition.js',
    'js/bazi-qianli-quantity-classification-audit.js',
    'js/bazi-qianli-quantity-semantic-bridge.js',
    'js/bazi-qianli-quantity-case-calibration.js',
    'js/bazi-qianli-quantity-cross-literature-research.js',
    'js/bazi-contextual-force-evidence-profile.js',
    'js/bazi-contextual-force-evidence.js',
    'js/bazi-contextual-force-interaction-adapter.js',
    'js/bazi-contextual-force-party-audit.js',
    'js/bazi-contextual-force-party-membership.js',
    'js/bazi-contextual-force-party-affiliation.js',
    'js/bazi-contextual-force-party-affiliation-expansion-audit.js',
    'js/bazi-contextual-force-party-relation-effect.js',
    'js/bazi-contextual-force-party-relative-dominance-audit.js',
    'js/bazi-contextual-force-party-side-force-profile.js',
    'js/bazi-contextual-force-party-counter-context.js',
    'js/bazi-contextual-force-party-nonstem-foundation-audit.js',
    'js/bazi-contextual-force-party-branch-substrate-quality-audit.js',
    'js/bazi-branch-element-relation-inventory.js',
    'js/bazi-contextual-force-party-branch-substrate-quality-input-adapter.js',
    'js/bazi-contextual-force-party-relation-effect-generalization-audit.js',
    'js/bazi-contextual-force-party-visible-edge-effect-type-authorization-audit.js',
    'js/bazi-contextual-force-party-visible-motif-e2e-calibration-audit.js',
    'js/bazi-contextual-force-party-collective-target-semantics-audit.js',
    'js/bazi-contextual-force-party-relation-target-semantic-level-contract-audit.js',
    'js/bazi-contextual-force-party-curated-relation-source-semantic-annotation-audit.js',
    'js/bazi-contextual-force-party-relation-semantics-modern-support-audit.js',
    'js/bazi-contextual-force-party-relation-position-provenance-audit.js',
    'js/bazi-contextual-force-party-competing-relation-path-audit.js'
]);

const bootstrap = read('js/bazi-research-bootstrap.js');
const dependencyPattern = /Object\.freeze\(\{\s*globalKey:'([^']+)',\s*src:'([^']+)'\s*\}\)/g;
const bootstrapDependencies = Object.freeze([...bootstrap.matchAll(dependencyPattern)].map((match) => Object.freeze({
    globalKey:match[1],
    src:match[2]
})));
const closureStartGlobalKey = 'baziClashRescueContext';
const closureStartIndex = bootstrapDependencies.findIndex((item) => item.globalKey === closureStartGlobalKey);
const explicitDependencies = Object.freeze(closureStartIndex >= 0 ? bootstrapDependencies.slice(closureStartIndex) : []);
const explicitModulePaths = Object.freeze(explicitDependencies.map(({ src }) => src.replace(/^\.\//, '').replace(/\?.*$/, '')));

const forbiddenLoaderPatterns = Object.freeze([
    { label:'document.write', pattern:/\bdocument\.write\s*\(/ },
    { label:'script element creation', pattern:/createElement\s*\(\s*['"]script['"]\s*\)/ },
    { label:'dynamic script src assignment', pattern:/\.src\s*=\s*['"`][^'"`]*\.js/ }
]);

const errors = [];
if (!bootstrapDependencies.length) {
    errors.push('bazi-research-bootstrap.js: no dependencies could be parsed');
}
if (closureStartIndex < 0) {
    errors.push(`bazi-research-bootstrap.js: sealed closure start ${closureStartGlobalKey} is missing`);
}

const allGlobalKeys = bootstrapDependencies.map((item) => item.globalKey);
const allModulePaths = bootstrapDependencies.map(({ src }) => src.replace(/^\.\//, '').replace(/\?.*$/, ''));
const duplicateGlobalKeys = allGlobalKeys.filter((key, index) => allGlobalKeys.indexOf(key) !== index);
const duplicateModulePaths = allModulePaths.filter((modulePath, index) => allModulePaths.indexOf(modulePath) !== index);
const synthesisIndex = allGlobalKeys.indexOf('baziStrengthSynthesis');
const recipientDamageIndex = allGlobalKeys.indexOf('baziContextualForcePartyRecipientSealDamageEffectContract');
if (recipientDamageIndex < 0 || recipientDamageIndex + 1 !== allGlobalKeys.indexOf('baziContextualForcePartyGenericRelationEffectExecutionContract')) {
    errors.push('bazi-research-bootstrap.js: recipient damage semantics must immediately precede the generic execution contract');
}
const extensionHostIndex = allGlobalKeys.indexOf('baziResearchSynthesisExtensions');
if (extensionHostIndex !== synthesisIndex + 1 || extensionHostIndex <= 0) {
    errors.push('bazi-research-bootstrap.js: research synthesis extension host must follow the base synthesis');
}
if (duplicateGlobalKeys.length) errors.push(`bazi-research-bootstrap.js: duplicate globalKey(s): ${[...new Set(duplicateGlobalKeys)].join(', ')}`);
if (duplicateModulePaths.length) errors.push(`bazi-research-bootstrap.js: duplicate dependency module(s): ${[...new Set(duplicateModulePaths)].join(', ')}`);

const explicitModulePathSet = new Set(explicitModulePaths);
for (const relative of migratedModules) {
    if (!explicitModulePathSet.has(relative)) {
        errors.push(`${relative}: migrated research module is missing from the explicit bootstrap closure`);
    }
}

for (const relative of explicitModulePaths) {
    const fullPath = path.join(root, relative);
    if (!fs.existsSync(fullPath)) {
        errors.push(`${relative}: explicit research dependency file is missing`);
        continue;
    }
    const source = fs.readFileSync(fullPath, 'utf8');
    for (const rule of forbiddenLoaderPatterns) {
        if (rule.pattern.test(source)) {
            errors.push(`${relative}: explicit research dependency still contains ${rule.label}`);
        }
    }
}

if (!bootstrap.includes("mode:'explicit-research-opt-in'")) {
    errors.push('bazi-research-bootstrap.js: research opt-in mode marker missing');
}
if (!bootstrap.includes("const VERSION = '0.62'")) {
    errors.push('bazi-research-bootstrap.js: expected research bootstrap v0.62');
}

const requiredTail = Object.freeze([
    'js/bazi-contextual-force-party-visible-motif-e2e-calibration-audit.js',
    'js/bazi-contextual-force-party-collective-target-semantics-source.js',
    'js/bazi-contextual-force-party-collective-target-semantics-audit.js',
    'js/bazi-contextual-force-party-source-actor-group-identity-contract.js',
    'js/bazi-contextual-force-party-source-actor-group-identity-profile.js',
    'js/bazi-contextual-force-party-source-actor-group-identity.js',
    'js/bazi-contextual-force-party-collective-mediation-effect-contract.js',
    'js/bazi-contextual-force-party-collective-mediation-effect-profile.js',
    'js/bazi-contextual-force-party-collective-mediation-effect.js',
    'js/bazi-contextual-force-party-source-set-mediation-e2e-calibration-contract.js',
    'js/bazi-contextual-force-party-source-set-mediation-e2e-calibration-profile.js',
    'js/bazi-contextual-force-party-source-set-mediation-e2e-calibration.js',
    'js/bazi-contextual-force-party-relation-target-semantic-level-contract-source.js',
    'js/bazi-contextual-force-party-relation-target-semantic-level-contract-audit.js',
    'js/bazi-contextual-force-party-curated-relation-source-semantic-annotation-audit.js',
    'js/bazi-contextual-force-party-hidden-single-target-binding-contract.js',
    'js/bazi-contextual-force-party-hidden-single-target-binding-profile.js',
    'js/bazi-contextual-force-party-hidden-single-target-binding.js',
    'js/bazi-contextual-force-party-actor-group-identity-contract.js',
    'js/bazi-contextual-force-party-actor-group-identity-profile.js',
    'js/bazi-contextual-force-party-actor-group-identity.js',
    'js/bazi-contextual-force-party-curated-target-resolver-contract.js',
    'js/bazi-contextual-force-party-curated-target-resolver-profile.js',
    'js/bazi-contextual-force-party-curated-target-resolver.js',
    'js/bazi-contextual-force-party-collective-relation-effect-contract.js',
    'js/bazi-contextual-force-party-collective-relation-effect-profile.js',
    'js/bazi-contextual-force-party-collective-relation-effect.js',
    'js/bazi-contextual-force-party-actor-set-opposition-e2e-calibration-contract.js',
    'js/bazi-contextual-force-party-actor-set-opposition-e2e-calibration-profile.js',
    'js/bazi-contextual-force-party-actor-set-opposition-e2e-calibration.js',
    'js/bazi-contextual-force-party-relation-endpoint-identity-contract.js',
    'js/bazi-contextual-force-party-relation-endpoint-identity-profile.js',
    'js/bazi-contextual-force-party-relation-endpoint-identity.js',
    'js/bazi-contextual-force-party-relation-semantics-modern-support-source.js',
    'js/bazi-contextual-force-party-relation-semantics-modern-support-audit.js',
    'js/bazi-contextual-force-party-relation-position-provenance-source.js',
    'js/bazi-contextual-force-party-relation-position-provenance-audit.js',
    'js/bazi-contextual-force-party-counterfactual-placement-alternative-contract.js',
    'js/bazi-contextual-force-party-counterfactual-placement-alternative-profile.js',
    'js/bazi-contextual-force-party-counterfactual-placement-alternative.js',
    'js/bazi-contextual-force-party-competing-relation-path-source.js',
    'js/bazi-contextual-force-party-competing-relation-path-audit.js',
    'js/bazi-contextual-force-party-source-scoped-sequential-composition-contract.js',
    'js/bazi-contextual-force-party-source-scoped-sequential-composition-profile.js',
    'js/bazi-contextual-force-party-source-scoped-sequential-composition.js',
    'js/bazi-contextual-force-party-counterfactual-path-pair-contract.js',
    'js/bazi-contextual-force-party-counterfactual-path-pair-profile.js',
    'js/bazi-contextual-force-party-counterfactual-path-pair.js',
    'js/bazi-contextual-force-party-effect-authorization-normalized-input-contract.js',
    'js/bazi-contextual-force-party-effect-authorization-normalized-input-profile.js',
    'js/bazi-contextual-force-party-effect-authorization-normalized-input.js',
    'js/bazi-contextual-force-party-effect-type-authorization-source-capability-source.js',
    'js/bazi-contextual-force-party-effect-type-authorization-source-capability-audit.js',
    'js/bazi-contextual-force-party-registered-motif-authorization-matcher-contract.js',
    'js/bazi-contextual-force-party-registered-motif-authorization-matcher-profile.js',
    'js/bazi-contextual-force-party-registered-motif-authorization-matcher.js',
    'js/bazi-contextual-force-party-source-position-provenance-consumer-contract.js',
    'js/bazi-contextual-force-party-source-position-provenance-consumer-profile.js',
    'js/bazi-contextual-force-party-source-position-provenance-consumer.js',
    'js/bazi-contextual-force-party-source-position-path-condition-matcher-contract.js',
    'js/bazi-contextual-force-party-source-position-path-condition-matcher-profile.js',
    'js/bazi-contextual-force-party-source-position-path-condition-matcher.js',
    'js/bazi-contextual-force-party-source-path-participant-binding-contract.js',
    'js/bazi-contextual-force-party-source-path-participant-binding-profile.js',
    'js/bazi-contextual-force-party-source-path-participant-binding.js',
    'js/bazi-contextual-force-party-source-path-target-annotation-contract.js',
    'js/bazi-contextual-force-party-source-path-target-annotation-profile.js',
    'js/bazi-contextual-force-party-source-path-target-annotation.js',
    'js/bazi-contextual-force-party-source-instance-target-calibration-contract.js',
    'js/bazi-contextual-force-party-source-instance-target-calibration-profile.js',
    'js/bazi-contextual-force-party-source-instance-target-calibration.js',
    'js/bazi-contextual-force-party-source-officer-killer-effect-calibration-contract.js',
    'js/bazi-contextual-force-party-source-officer-killer-effect-calibration-profile.js',
    'js/bazi-contextual-force-party-source-officer-killer-effect-calibration.js',
    'js/bazi-contextual-force-party-source-officer-killer-nonrealization-contract.js',
    'js/bazi-contextual-force-party-source-officer-killer-nonrealization-profile.js',
    'js/bazi-contextual-force-party-source-officer-killer-nonrealization.js',
    'js/bazi-contextual-force-party-transformed-source-blade-identity-audit-contract.js',
    'js/bazi-contextual-force-party-transformed-source-blade-identity-audit-profile.js',
    'js/bazi-contextual-force-party-transformed-source-blade-identity-audit.js',
    'js/bazi-contextual-force-party-transformation-result-identity-contract.js',
    'js/bazi-contextual-force-party-transformation-result-identity-profile.js',
    'js/bazi-contextual-force-party-transformation-result-identity.js',
    'js/bazi-contextual-force-party-source-blade-target-calibration-contract.js',
    'js/bazi-contextual-force-party-source-blade-target-calibration-profile.js',
    'js/bazi-contextual-force-party-source-blade-target-calibration.js',
    'js/bazi-contextual-force-party-source-blade-relation-realization-contract.js',
    'js/bazi-contextual-force-party-source-blade-relation-realization-profile.js',
    'js/bazi-contextual-force-party-source-blade-relation-realization.js',
    'js/bazi-contextual-force-party-source-blade-outcome-contrast-contract.js',
    'js/bazi-contextual-force-party-source-blade-outcome-contrast-profile.js',
    'js/bazi-contextual-force-party-source-blade-outcome-contrast.js',
    'js/bazi-contextual-force-party-source-branch-officer-opposition-contract.js',
    'js/bazi-contextual-force-party-source-branch-officer-opposition-profile.js',
    'js/bazi-contextual-force-party-source-branch-officer-opposition.js',
    'js/bazi-contextual-force-party-source-branch-killer-direction-audit-contract.js',
    'js/bazi-contextual-force-party-source-branch-killer-direction-audit-profile.js',
    'js/bazi-contextual-force-party-source-branch-killer-direction-audit.js',
    'js/bazi-contextual-force-party-source-branch-mediation-calibration-contract.js',
    'js/bazi-contextual-force-party-source-branch-mediation-calibration-profile.js',
    'js/bazi-contextual-force-party-source-branch-mediation-calibration.js',
    'js/bazi-contextual-force-party-source-mediation-noncommunication-contract.js',
    'js/bazi-contextual-force-party-source-mediation-noncommunication-profile.js',
    'js/bazi-contextual-force-party-source-mediation-noncommunication.js',
    'js/bazi-contextual-force-party-source-branch-restraint-nonrealization-contract.js',
    'js/bazi-contextual-force-party-source-branch-restraint-nonrealization-profile.js',
    'js/bazi-contextual-force-party-source-branch-restraint-nonrealization.js',
    'js/bazi-contextual-force-party-source-seal-obstruction-contrast-contract.js',
    'js/bazi-contextual-force-party-source-seal-obstruction-contrast-profile.js',
    'js/bazi-contextual-force-party-source-seal-obstruction-contrast.js',
    'js/bazi-contextual-force-party-source-seal-damage-effect-scope-audit-contract.js',
    'js/bazi-contextual-force-party-source-seal-damage-effect-scope-audit-profile.js',
    'js/bazi-contextual-force-party-source-seal-damage-effect-scope-audit.js',
    'js/bazi-contextual-force-party-source-recipient-seal-damage-calibration-contract.js',
    'js/bazi-contextual-force-party-source-recipient-seal-damage-calibration-profile.js',
    'js/bazi-contextual-force-party-source-recipient-seal-damage-calibration.js',
    'js/bazi-contextual-force-party-source-branch-seal-damage-nonrealization-contract.js',
    'js/bazi-contextual-force-party-source-branch-seal-damage-nonrealization-profile.js',
    'js/bazi-contextual-force-party-source-branch-seal-damage-nonrealization.js',
    'js/bazi-contextual-force-party-source-hidden-seal-target-review-contract.js',
    'js/bazi-contextual-force-party-source-hidden-seal-target-review-profile.js',
    'js/bazi-contextual-force-party-source-hidden-seal-target-review.js',
    'js/bazi-contextual-force-party-source-relation-path-review-source.js',
    'js/bazi-contextual-force-party-source-relation-path-review-profile.js',
    'js/bazi-contextual-force-party-source-relation-path-review.js',
    'js/bazi-source-strength-review-source.js',
    'js/bazi-source-strength-review-profile.js',
    'js/bazi-source-strength-review.js',
    'js/bazi-source-contribution-local-force-contract.js',
    'js/bazi-source-contribution-local-force-profile.js',
    'js/bazi-source-contribution-local-force.js',
    'js/bazi-qualitative-comparison-evidence-contract.js',
    'js/bazi-source-natal-root-outcomes.js',
    'js/bazi-yin-shen-condition-calibration.js',
    'js/bazi-qualitative-comparison-evidence-profile.js',
    'js/bazi-natal-fire-root-comparison.js',
    'js/bazi-source-branch-generation.js',
    'js/bazi-natal-stem-transformation-readings.js',
    'js/bazi-qualitative-comparison-evidence.js'
]);
let previousTailIndex = -1;
for (const relative of requiredTail) {
    const index = explicitModulePaths.indexOf(relative);
    if (index < 0) {
        errors.push(`bazi-research-bootstrap.js: missing required tail dependency ${relative}`);
        continue;
    }
    if (index <= previousTailIndex) {
        errors.push(`bazi-research-bootstrap.js: research tail order changed at ${relative}`);
    }
    previousTailIndex = index;
}

if (errors.length) {
    console.error('BaZi research loader boundary verification failed:');
    errors.forEach((error) => console.error(`- ${error}`));
    process.exit(1);
}

console.log('BaZi research loader boundary verification passed');
console.log(`- sealed closure starts at ${closureStartGlobalKey}`);
console.log(`- ${migratedModules.length} migrated module(s) remain inside the explicit bootstrap closure`);
console.log(`- ${explicitModulePaths.length} explicit dependency module(s) are free of implicit script loaders`);
console.log(`- ${explicitDependencies.length} dependency entries are explicit and ordered in the sealed research closure`);
