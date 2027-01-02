import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const transcript = process.argv.slice(2);
if (transcript.length > 1) throw Error('Usage: npm run research:bazi -- [pinned transcript path]');
for (const file of ['yi-geng-r45/score.mjs', 'stem-combination-functions-r46/score.mjs',
    'relation-evidence-r47/verify.mjs', 'intervention-evidence-r48/verify.mjs',
    'paired-path-evidence-r49/verify.mjs', 'generation-restraint-r50/verify.mjs',
    'mediation-evidence-r51/verify.mjs', 'clash-paths-r52/verify.mjs',
    'combinations-clashes-r53/verify.mjs', 'multiple-remedies-r54/verify.mjs',
    'period-transitions-r55/verify.mjs', 'counter-intervention-r56/verify.mjs',
    'food-control-r57/verify.mjs', 'control-mediation-r58/verify.mjs',
    'seal-reception-r59/verify.mjs', 'excess-seal-r60/verify.mjs',
    'wealth-intervention-r61/verify.mjs', 'official-bridge-r62/verify.mjs',
    'multiple-seals-r63/verify.mjs', 'shared-roots-r64/verify.mjs',
    'receiving-support-r65/verify.mjs', 'theory-synthesis-r66/verify.mjs',
    'capacity-r67/verify.mjs', 'support-paths-r68/verify.mjs',
    'source-collation-r69/verify.mjs', 'restraint-outcomes-r70/verify.mjs',
    'dynamic-restraint-r71/verify.mjs', 'injury-function-r72/verify.mjs',
    'protection-r73/verify.mjs', 'multi-source-r74/verify.mjs',
    'continuity-r75/verify.mjs', 'partial-protection-r76/verify.mjs',
    'reinforcement-r77/verify.mjs', 'role-transitions-r78/verify.mjs',
    'semantics-r79/verify.mjs', 'evidence-graph-r80/verify.mjs',
    'transfer-r81/verify.mjs', 'capability-r82/verify.mjs', 'environment-r83/verify.mjs',
    'support-outcomes-r84/verify.mjs', 'downstream-r85/verify.mjs', 'recovery-r86/verify.mjs',
    'contrasts-r87/verify.mjs', 'transformation-r88/verify.mjs', 'attribution-r89/verify.mjs',
    'review-r90/verify.mjs']) {
    const { status, error } = spawnSync(process.execPath, [fileURLToPath(new URL(file, import.meta.url)), ...transcript],
        { stdio: 'inherit' });
    if (error) throw error;
    if (status !== 0) process.exit(status ?? 1);
}
console.log('R45–R90 offline research checks passed.');
