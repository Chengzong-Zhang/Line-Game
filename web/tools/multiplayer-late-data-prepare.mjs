import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, immutable, sha } from './multiplayer-data-lib.mjs';
import { freezeLateSnapshot, loadLateRuntime, encodedState, sampleSignatures, tasksFor } from './multiplayer-late-data-lib.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const option = (key, fallback) => process.argv.includes(key) ? process.argv[process.argv.indexOf(key) + 1] : fallback;
const run = resolve(option('--run-root', 'local_artifacts/multiplayer-20261023/late-data-v1'));
const configPath = resolve(option('--config', 'web/tools/configs/multiplayer-late-data-v1.json'));
const config = await json(configPath); assert.equal(config.schema, 'lifeline-multiplayer-late-data-config-v1');
await mkdir(run, { recursive: true });
const frozen = await freezeLateSnapshot(resolve(root, config.sourceRun), run);
assert.equal(frozen['GameEngine.js'], config.expectedGameEngineSha256);
assert.equal(frozen['MultiplayerRuntime.js'], config.expectedRuntimeSha256);
assert.equal(frozen['assets\\research-ai\\multiplayer-v1\\multiplayer-ultimate-v1.f32'], config.expectedModelSha256);
const { runtime } = await loadLateRuntime(run), states = new Map(), observations = new Map(), sources = {}, counts = {};
const add = (state, encoded, reason) => {
  const hashes = sampleSignatures(state, encoded);
  if (!states.has(hashes.stateHash)) states.set(hashes.stateHash, reason);
  if (!observations.has(hashes.modelObservationHash)) observations.set(hashes.modelObservationHash, reason);
  counts[reason] = (counts[reason] ?? 0) + 1;
};
const addState = (state, reason) => {
  if (state.gridSize !== config.gridSize || !config.playerCounts.includes(state.playerCount)) return;
  const item = encodedState(runtime, state); add(item.state, item.encoded, reason);
};
async function sourceJson(path) {
  const full = resolve(root, path), bytes = await readFile(full); sources[full] = sha(bytes); return JSON.parse(bytes);
}
if (config.oldDatasetManifest) {
  const manifest = unseal(await sourceJson(config.oldDatasetManifest)); assert.equal(manifest.status, 'COMPLETE');
  if (config.evidenceTier !== 'RECOVERY-FIXTURE') assert.equal(manifest.episodes.length, 110);
  for (const ref of manifest.episodes) {
    const path = resolve(dirname(resolve(root, config.oldDatasetManifest)), ref.path), episode = unseal(await sourceJson(path));
    assert.equal(sources[path], ref.sha256);
    for (const sample of episode.samples) add(sample.state, sample, 'old-training-data');
  }
}
for (const name of config.excludeEvaluationRuns ?? []) {
  const base = resolve(root, 'local_artifacts/multiplayer-20261022', name);
  const manifest = unseal(await sourceJson(resolve(base, 'manifest.json'))); assert.equal(manifest.status, 'COMPLETE');
  for (const ref of manifest.games) {
    const path = resolve(base, ref.path), game = unseal(await sourceJson(path)); assert.equal(sources[path], ref.sha256);
    if (game.gridSize !== config.gridSize || !config.playerCounts.includes(game.players)) { counts['evaluation-dimension-disjoint'] = (counts['evaluation-dimension-disjoint'] ?? 0) + 1; continue; }
    for (let ordinal = 0; ordinal < game.actions.length; ordinal++) {
      const step = unseal(await sourceJson(resolve(base, 'steps', game.id, `${String(ordinal).padStart(5, '0')}.json`)));
      addState(step.after, 'evaluation-trajectory');
    }
  }
}
const fixtureStates = [];
function walk(value) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value.gridEntries) && Array.isArray(value.historyHashes)) { fixtureStates.push(value); return; }
  for (const item of Object.values(value)) walk(item);
}
for (const path of config.excludeStateFiles ?? []) walk(await sourceJson(path));
for (const state of fixtureStates) {
  addState(state, 'evaluation-fixture');
  if (state.gridSize === 15 && state.turnCount === 128 && config.playerCounts.includes(state.playerCount)) {
    const { state: canonical } = encodedState(runtime, state);
    const { restoreEngine } = await import('./multiplayer-data-lib.mjs');
    const engine = restoreEngine(runtime, canonical);
    for (let i = 0; i < engine.playerCount - 1 && !engine.gameOver; i++) assert(engine.skipTurn().success);
    addState(runtime.serializeEngineState(engine), 'evaluation-terminal-threat');
  }
}
for (const path of config.excludeActionFixtures ?? []) {
  const fixture = await sourceJson(path), engine = runtime.isolatedSearchEngine(new runtime.GameEngine({ ...fixture.settings, deferTerritoryUpdates: true }));
  addState(runtime.serializeEngineState(engine), 'evaluation-action-fixture');
  for (const point of fixture.actions) { assert((point === null ? engine.skipTurn() : engine.playMove(point)).success); addState(runtime.serializeEngineState(engine), 'evaluation-action-fixture'); }
}
for (const playerCount of config.playerCounts) {
  const engine = runtime.isolatedSearchEngine(new runtime.GameEngine({ gridSize: config.gridSize, playerCount, rulesVersion: 'territory-v2', deferTerritoryUpdates: true }));
  addState(runtime.serializeEngineState(engine), 'evaluation-initial-position');
}
const exclusion = seal({ schema: 'lifeline-multiplayer-late-exclusion-v1',
  stateHashes: [...states], modelObservationHashes: [...observations], sourceHashes: sources, counts,
  boundaries: 'Hash-only negative filter. These states, actions, scores and labels never select behavior or become a starting position. Observation signature conservatively ignores legal mask.' });
await immutable(resolve(run, 'exclusion-index.json'), exclusion);
const receipt = seal({ schema: 'lifeline-multiplayer-late-preparation-v1', status: 'PREPARED-NOT-RUN',
  prepareSourceSha256: sha(await readFile(fileURLToPath(import.meta.url))),
  signatureLibrarySha256: sha(await readFile(new URL('./multiplayer-late-data-lib.mjs', import.meta.url))),
  configSha256: sha(await readFile(configPath)), frozenIndexSha256: sha(await readFile(resolve(run, 'frozen-files.json'))),
  exclusionIndexSha256: sha(await readFile(resolve(run, 'exclusion-index.json'))), tasks: tasksFor(config),
  maximumActions: tasksFor(config).length * config.maxSteps, maximumSampleSlots: tasksFor(config).length * config.samplePlies.length,
  exclusionCounts: counts, uniqueExcludedStates: states.size, uniqueExcludedObservations: observations.size });
await immutable(resolve(run, 'preparation.json'), receipt);
console.log(JSON.stringify(receipt));
