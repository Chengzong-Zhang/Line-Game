// Bounded matched-input diagnosis, preserving the frozen tournament and its gate.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadRuntime, restoreEngine, sha, unseal } from './multiplayer-data-lib.mjs';

const run = resolve(process.argv[2] ?? 'local_artifacts/multiplayer-20261022/runtime-pilot-v3');
const output = resolve(process.argv[3] ?? 'docs/verification/multiplayer-20261022/runtime-pilot-v3-matched-budget.json');
const frozen = resolve(run, 'frozen'), hashes = unseal(JSON.parse(await readFile(resolve(run, 'frozen-files.json'))));
for (const [name, hash] of Object.entries(hashes)) assert.equal(sha(await readFile(resolve(frozen, name))), hash);
globalThis.fetch = async input => {
  const url = new URL(input), path = fileURLToPath(url), bytes = await readFile(path);
  assert.equal(url.protocol, 'file:'); assert.equal(sha(bytes), hashes[relative(frozen, path)]);
  return new Response(bytes, { status: 200 });
};
const runtime = await loadRuntime(frozen);
const { createMediumRuntime } = await import(pathToFileURL(resolve(frozen, 'MultiplayerRuntime.js')));
const { MultiplayerRolloutAI } = await import(pathToFileURL(resolve(frozen, 'MultiplayerRollout.js')));
const rawManifest = await readFile(resolve(run, 'manifest.json')), manifest = unseal(JSON.parse(rawManifest));
assert.equal(manifest.status, 'COMPLETE');
const cases = [], started = performance.now(), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const ref of manifest.games.filter(g => g.challenger === 'ultimate' && g.opponent === 'hard' && g.players === 6)) {
  const rawGame = await readFile(resolve(run, ref.path)); assert.equal(sha(rawGame), ref.sha256);
  const game = unseal(JSON.parse(rawGame));
  for (const action of game.actions.filter(a => a.tier === 'ultimate')) {
    if (performance.now() - started > 60000) throw new Error('Bounded 60-second probe exceeded');
    const beforeBytes = action.ordinal ? await readFile(resolve(run, 'steps', game.id, `${String(action.ordinal - 1).padStart(5, '0')}.json`)) : null;
    const engine = beforeBytes ? restoreEngine(runtime, unseal(JSON.parse(beforeBytes)).after)
      : new runtime.GameEngine({ gridSize: game.gridSize, playerCount: game.players, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    assert.equal(engine.currentPlayer, action.player);
    const originalState = JSON.stringify(runtime.serializeEngineState(engine)), medium = await createMediumRuntime(engine);
    const row = { game: game.id, ordinal: action.ordinal, player: action.player, originalPoint: action.point,
      originalInferenceMs: action.search.inferenceMs, originalPhases: action.search.completedPhases,
      gameSha256: ref.sha256, previousStepSha256: beforeBytes ? sha(beforeBytes) : null, variants: {} };
    const order = cases.length % 2 ? ['deducted', 'full'] : ['full', 'deducted'];
    for (const name of order) {
      const budget = name === 'full' ? 650 : Math.max(10, 650 - action.search.inferenceMs);
      const ai = new MultiplayerRolloutAI({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
        fallbackPolicy: medium.ai, timeMs: budget, rolloutPlies: [12, 24] });
      const before = performance.now(), move = ai.getTopMoves(engine, action.player, 1)[0];
      assert(move); assert.equal(JSON.stringify(runtime.serializeEngineState(engine)), originalState);
      assert(move.point === null || engine._evaluateMove(move.point, action.player).legal);
      row.variants[name] = { budgetMs: budget, elapsedMs: performance.now() - before, point: move.point,
        completedPhases: ai.lastSearch.completedPhases, usedFallback: ai.lastSearch.usedFallback,
        timedOut: ai.lastSearch.timedOut, rootPreparationMs: ai.lastSearch.rootPreparationMs };
    }
    row.sameFullAndDeducted = same(row.variants.full.point, row.variants.deducted.point);
    row.fullMatchesOriginalUltimate = same(row.variants.full.point, row.originalPoint);
    cases.push(row);
  }
}
const phaseCount = (name, horizon) => cases.filter(r => r.variants[name].completedPhases.some(p => p.rolloutPlies === horizon)).length;
const report = { status: 'PASS_MATCHED_INPUT_BUDGET_PROBE', evidenceTier: 'DIAGNOSTIC_ONLY',
  manifestSha256: sha(rawManifest), identity: manifest.identity, cases,
  summary: { states: cases.length, fullAndDeductedSameAction: cases.filter(c => c.sameFullAndDeducted).length,
    fullMatchesOriginalUltimate: cases.filter(c => c.fullMatchesOriginalUltimate).length,
    fullPhases: { 12: phaseCount('full', 12), 24: phaseCount('full', 24) },
    deductedPhases: { 12: phaseCount('deducted', 12), 24: phaseCount('deducted', 24) }, elapsedMs: performance.now() - started },
  sourceHashes: hashes, command: ['node', 'web/tools/diagnose-multiplayer-v3-matched-budget.mjs', ...process.argv.slice(2)],
  boundaries: ['19 recorded six-player ultimate states, both variants using the hard policy and identical frozen inputs.',
    'One alternating-order pair per state; wall-clock noise means differences are not isolated causal estimates.',
    'Deducted budget uses that original decision\'s recorded GNN inference cost; neither variant performs GNN inference.',
    'Actions and phase completion are diagnostics, not counterfactual game outcomes or playing-strength estimates.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ output, summary: report.summary,
  differences: cases.filter(c => !c.sameFullAndDeducted || !c.fullMatchesOriginalUltimate).map(c => ({ game: c.game, ordinal: c.ordinal,
    original: c.originalPoint, full: c.variants.full.point, deducted: c.variants.deducted.point,
    fullPhases: c.variants.full.completedPhases.map(p => p.rolloutPlies), deductedPhases: c.variants.deducted.completedPhases.map(p => p.rolloutPlies) })) }));
