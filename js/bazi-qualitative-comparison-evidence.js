(function (global) {
    'use strict';
    const GuiJia = global.GuiJia = global.GuiJia || {};
    if (GuiJia.baziQualitativeComparisonEvidence?.installed) return;
    const profile = GuiJia.baziQualitativeComparisonEvidenceProfile;
    const synthesis = GuiJia.baziStrengthSynthesis;
    const roots = GuiJia.baziSourceNatalRootOutcomes;
    const calibration = GuiJia.baziYinShenConditionCalibration;
    const fireRoot = GuiJia.baziNatalFireRootComparison;
    const generation = GuiJia.baziSourceBranchGeneration;
    const transformation = GuiJia.baziNatalStemTransformationReadings;
    if (!profile || !synthesis || !roots || !calibration || !fireRoot || !generation || !transformation) return;
    const extendSynthesis = (model = {}, base = {}) => {
        if (!base || base.state === 'unavailable') return base;
        return Object.freeze({ ...base, qualitativeComparisonEvidence: profile.buildProfile(model, base),
            sourceNatalRootInteraction: roots.evaluate(model, base),
            yinShenConditionCalibration: calibration.evaluate(model, base),
            natalFireRootComparison: fireRoot.evaluate(model, base),
            sourceBranchGeneration: generation.evaluate(model, base),
            natalStemTransformationReading: transformation.evaluate(model, base),
            boundaries: Object.freeze([...new Set([...(base.boundaries || []), profile.CONTRACT.boundary])]) });
    };
    synthesis.registerExtension('qualitative-comparison-evidence-v01', extendSynthesis);
    GuiJia.baziQualitativeComparisonEvidence = Object.freeze({ installed: true, CONTRACT: profile.CONTRACT, extendSynthesis });
})(typeof window !== 'undefined' ? window : globalThis);
