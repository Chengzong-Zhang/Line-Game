import assert from 'node:assert/strict';
import { isNativeSearchSamplingEligible, sampleNativeSearchAction } from './native-search-sampling-v1.mjs';

const state = 'a'.repeat(64);
const search = { root_state_sha256: state, decision_source: 'PUCT_APPROX_VISITS',
  legal_mask: [true, false, true, true], budget: { rootCoverageComplete: true },
  roots: [
    { index: 0, action: { type: 'move', point: [0, 0] }, visits: 1 },
    { index: 2, action: { type: 'move', point: [1, 1] }, visits: 3 },
    { index: 3, action: { type: 'pass', point: null }, visits: 2 },
  ] };
const before = structuredClone(search);
const args = { search, runSeed: 7, gameId: 'game-1', decisionIndex: 3, stateSha256: state };
const result = sampleNativeSearchAction(args);
assert.equal(result.selection.draw_sha256, 'aba9e747481289d741d842a8aca801cf01579c1e0c0298fbab759ca071f724f1');
assert.equal(result.selection.sampled_index, 3);
assert.deepEqual(result.action, { type: 'pass', point: null });
assert.deepEqual(sampleNativeSearchAction(args), result);
assert.deepEqual(search, before);
assert.notEqual(sampleNativeSearchAction({ ...args, decisionIndex: 4 }).selection.draw_sha256, result.selection.draw_sha256);
assert.notEqual(sampleNativeSearchAction({ ...args, gameId: 'game-2' }).selection.draw_sha256, result.selection.draw_sha256);
assert.notEqual(sampleNativeSearchAction({ ...args, runSeed: 8 }).selection.draw_sha256, result.selection.draw_sha256);
const outcomes = new Set();
for (let seed = 0; seed < 100; seed++) outcomes.add(sampleNativeSearchAction({ ...args, runSeed: seed }).selection.sampled_index);
assert.deepEqual([...outcomes].sort(), [0, 2, 3]);
for (const changed of [
  s => { s.decision_source = 'IMMEDIATE_NATURAL_WIN'; },
  s => { s.decision_source = 'PRIORS_FALLBACK'; },
  s => { s.budget.rootCoverageComplete = false; },
  s => { s.roots[0].visits = 0; },
  s => { s.roots.pop(); },
  s => { s.legal_mask[1] = true; },
  s => { s.legal_mask[3] = false; s.roots.pop(); },
  s => { s.roots[1].visits = Number.MAX_SAFE_INTEGER; },
]) {
  const bad = structuredClone(search); changed(bad);
  assert.throws(() => sampleNativeSearchAction({ ...args, search: bad }));
}
assert.equal(isNativeSearchSamplingEligible({ ...search, decision_source: 'LEGAL_FALLBACK' }), false);
assert.throws(() => sampleNativeSearchAction({ ...args, stateSha256: 'b'.repeat(64) }));
console.log(JSON.stringify({ status: 'PASS_NATIVE_SEARCH_SAMPLING_V1', scope: 'synthetic data only; no game or model' }));
