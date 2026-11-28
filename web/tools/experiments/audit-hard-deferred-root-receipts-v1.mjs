// Independent file-only receipt audit. Does not import or execute any game/AI code.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const repo = new URL('../../../', import.meta.url);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = name => readFile(new URL(name, repo));
const json = async name => JSON.parse(await read(name));
const directory = 'docs/verification/multiplayer-20261022/';
const manifestPath = 'web/tools/experiments/hard-deferred-root-v1.manifest.json';
const correctnessPath = directory + 'hard-deferred-root-correctness-v1.json';
const latencyPath = directory + 'hard-deferred-root-large-latency-v1.json';
const manifest = await json(manifestPath), correctness = await json(correctnessPath), latency = await json(latencyPath);
const recordedHashes = {};
async function checkHash(name, expected) {
  const actual = sha(await read(name));
  if (expected !== undefined) assert.equal(actual, expected, name);
  recordedHashes[name] = actual;
  return actual;
}
const manifestHash = await checkHash(manifestPath);
assert.equal(correctness.manifestSha256, manifestHash);
assert.equal(latency.manifestSha256, manifestHash);
assert.equal(Object.keys(manifest.sourceHashes).length, 34);
for (const [name, expected] of Object.entries(manifest.sourceHashes)) {
  const bytes = await readFile(new URL(name, new URL(manifestPath, repo)));
  assert.equal(sha(bytes), expected, `current manifest source ${name}`);
}
assert.deepEqual(correctness.sourceHashes, manifest.sourceHashes);
assert.deepEqual(latency.sourceHashes, manifest.sourceHashes);
assert.deepEqual(latency.endSourceHashes, manifest.sourceHashes);
await checkHash('web/tools/experiments/verify-hard-deferred-root-v1.mjs', correctness.verifierSha256);
await checkHash('web/tools/experiments/benchmark-hard-deferred-root-v1.mjs', latency.harnessSha256);
await checkHash('web/tools/experiments/hard-heuristic-anytime-v2.manifest.json', manifest.predecessorManifestSha256);
await checkHash(correctnessPath);
await checkHash(latencyPath);
assert.equal(Object.keys(latency.inputs).length, 1);
for (const [name, expected] of Object.entries(latency.inputs)) await checkHash(name, expected);

// Reconstruct the complete source delta as bytes instead of running the generator.
const priorRollout = (await read('web/tools/experiments/MultiplayerHardHeuristicRolloutV2.generated.mjs')).toString();
const nextRollout = (await read('web/tools/experiments/MultiplayerHardDeferredRootRollout.generated.mjs')).toString();
const from = 'if (completeLinearRanking) {\n          for (let index = fallback.length;';
const to = '// The isolated adapter enables native-on-use only for the complete ranking\n' +
  '        // it has just obtained from native legal probes on this same state.\n' +
  '        // Returned fallback moves retain the independent checks above. Every\n' +
  '        // evaluated root still goes through native playMove with Superko.\n' +
  '        if (completeLinearRanking && !this.nativeOnUseRootValidation) {\n          for (let index = fallback.length;';
assert.equal(priorRollout.split(from).length, 2);
assert.equal(nextRollout, priorRollout.replace(from, to));
let expectedRuntime = (await read('web/tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs')).toString();
expectedRuntime = expectedRuntime.replace('./MultiplayerHardHeuristicRolloutV2.generated.mjs', './MultiplayerHardDeferredRootRollout.generated.mjs');
expectedRuntime = expectedRuntime.replace('search.absoluteDeadline = deadline;',
  'search.absoluteDeadline = deadline;\n' +
  '        // This closure owns the complete result from this call; no external\n' +
  '        // policy or cached result can select the optimized validation path.\n' +
  '        search.nativeOnUseRootValidation = !fallback.searchV4 && fallback.lastSearch.baselineComplete;');
expectedRuntime = expectedRuntime.replace('id: "multiplayer-hard-heuristic-deadline-v2-experiment",', 'id: "multiplayer-hard-deferred-root-v1-experiment",');
assert.equal((await read('web/tools/experiments/MultiplayerHardDeferredRootRuntime.generated.mjs')).toString(), expectedRuntime);

assert.equal(correctness.schema, 'lifeline-hard-deferred-root-verification-v1');
assert.equal(correctness.status, 'PASS_DEFERRED_ROOT_FIXED_WORK_AND_NATIVE_RULES');
assert.equal(correctness.workerTerminated, true);
const expectedCases = [
  ...[3,4,5,6].map(p => `p${p}-fixed-work-identical`),
  'unreturned-occupied-root-rejected-by-native-application',
  'unreturned-superko-root-rejected-by-native-application',
  ...[3,4].map(p => `p${p}-adapter-enables-only-complete-linear-native-on-use`),
  ...[3,4,5,6].map(p => `p${p}-real-adapter-shared-expired-budget-and-source-isolation`),
];
assert.deepEqual(correctness.rows.map(row => row.name), expectedCases);
for (const row of correctness.rows.slice(0,4)) {
  assert(row.roots >= 2 && row.comparisons > 0);
  assert.equal(row.comparisons, row.work.completedRootComparisons);
}

assert.equal(latency.schema, 'lifeline-hard-deferred-root-bounded-latency-v1');
assert.equal(latency.status, 'COMPLETE_NATIVE_LEGAL_TIMING');
assert.equal(latency.sourcesUnchanged, true);
assert.equal(latency.candidateUnderSecondOnThisPool, true);
assert.equal(latency.group, 'large');
assert.equal(latency.settings.setupIncludedInDecision, false);
assert.equal(latency.rows.length, 24);
const fixtures = await json(Object.keys(latency.inputs)[0]);
assert.equal(fixtures.length, 12);
const summary = {}, byPlayerCount = {};
for (let index = 0; index < 12; index++) {
  const pair = latency.rows.slice(index * 2, index * 2 + 2);
  const fixture = fixtures[index], state = fixture.state;
  assert.equal(state.gridSize, 15);
  assert([3,4,5,6].includes(state.playerCount));
  assert([32,96,128].includes(state.turnCount));
  assert.deepEqual(pair.map(row => row.variant), index % 2 ? ['candidate-hard','baseline-hard'] : ['baseline-hard','candidate-hard']);
  assert.equal(pair[0].ready.sourceStateSha256, pair[1].ready.sourceStateSha256);
  for (const row of pair) {
    assert.equal(row.index, index);
    assert.equal(row.fixture, fixture.id ?? `p${state.playerCount}-s${state.gridSize}-t${state.turnCount}`);
    assert.equal(row.ready.playerCount, state.playerCount);
    assert.equal(row.ready.gridSize, state.gridSize);
    assert.equal(row.ready.turnCount, state.turnCount);
    assert.equal(row.status, 'COMPLETE');
    assert.equal(row.workerTerminated, true);
    assert.equal(row.result.legal, true);
    assert.equal(row.result.callerUnchanged, true);
    assert(Number.isFinite(row.result.elapsedMs) && row.result.elapsedMs >= 0 && row.result.elapsedMs < 1000);
    assert.equal(row.result.belowSecond, true);
    assert.equal(row.pendingDecision.elapsedMs, row.result.elapsedMs);
    assert.equal(row.pendingDecision.moveCount, row.result.moves.length);
    assert.equal(row.ready.modelInfo.id, row.variant === 'baseline-hard'
      ? 'multiplayer-hard-heuristic-deadline-v2-experiment' : 'multiplayer-hard-deferred-root-v1-experiment');
    assert.equal(row.ready.modelInfo.strengthPreservationClaim, false);
    assert.equal(row.ready.modelInfo.lineage, state.playerCount === 3 ? 'three-player-policy-v1' : 'hex-player-policy-v1');
    assert.equal(row.result.stats.fallbackSearch.algorithm, 'interruptible-original-linear');
    assert.equal(row.result.stats.fallbackSearch.baselineComplete, true);
    assert(row.result.moves.length > 0 && row.result.moves.length <= 5);
  }
}
for (const variant of ['baseline-hard','candidate-hard']) {
  const rows = latency.rows.filter(row => row.variant === variant);
  summary[variant] = {
    requested: rows.length, complete: rows.length, belowSecond: rows.length,
    candidateCount: rows.reduce((sum,row) => sum + row.result.moves.length,0),
    maxMs: Math.max(...rows.map(row => row.result.elapsedMs)),
    fallbackOnly: rows.filter(row => row.result.stats.selectedEvaluation === 'fallback-only').length,
    completedComparisons: rows.reduce((sum,row) => sum + (row.result.stats.completedRootComparisons ?? 0),0),
  };
  assert.deepEqual(summary[variant], latency.summary[variant]);
  byPlayerCount[variant] = Object.fromEntries([3,4,5,6].map(players => {
    const subset = rows.filter(row => row.ready.playerCount === players);
    assert.equal(subset.length, 3);
    const comparisons = subset.reduce((sum,row) => sum + (row.result.stats.completedRootComparisons ?? 0),0);
    const fallbackOnly = subset.filter(row => row.result.stats.selectedEvaluation === 'fallback-only').length;
    if (players > 3) { assert.equal(comparisons, 0); assert.equal(fallbackOnly, 3); }
    return [players, { decisions: subset.length, completedComparisons: comparisons, fallbackOnly }];
  }));
}
assert.equal(summary['baseline-hard'].completedComparisons,8);
assert.equal(summary['candidate-hard'].completedComparisons,10);
const report = {
  schema: 'lifeline-hard-deferred-root-independent-receipt-audit-v1',
  status: 'PASS_FILE_HASH_COVERAGE_AND_ARITHMETIC_AUDIT',
  auditedAt: new Date().toISOString(), command: [process.execPath,...process.argv.slice(1)],
  auditorSha256: sha(await readFile(new URL(import.meta.url))),
  inputs: recordedHashes, currentManifestSourcesChecked: 34,
  correctnessCases: expectedCases.length, decisions: latency.rows.length, summary, byPlayerCount,
  boundaries: [
    'File-only independent review of existing evidence; no AI/engine execution, native replay or timing rerun by this auditor.',
    'The baseline in these latency receipts is frozen Hard V2, not the old canonical Hard.',
    'All 9 size15 positions for 4-6 players remained fallback-only with zero root comparisons in both variants.',
    'All size15 cases use complete linear fallback (including 3 players); the deferred-root flag is eligible. The size5 3-player adapter test uses v4 and must not be extrapolated to size15.',
    'The 2 additional comparisons occurred only in 3-player states; this single timing run is insufficient for a statistical or causal optimization gain claim.',
    'Same-work equality is covered only by the four recorded size5 cases, not a theorem for arbitrary states.',
    'These receipts do not establish strength preservation, model qualification, production integration, browser responsiveness or a universal one-second guarantee.',
  ],
};
assert(process.argv[2], 'Supply a fresh audit receipt path');
await writeFile(resolve(process.argv[2]),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,sources:34,cases:12,decisions:24,summary}));
