import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { validNativePvProfile } from './native-pv-arena-adapter-v1.mjs';
import { selectOpenings, searchProfile, prepareNativeSearchPilot } from './prepare-native-search-pilot-v1.mjs';

const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const settings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', deferTerritoryUpdates: true, protectionRule: 'duel-first-unprotected-v1' };
const openings = selectOpenings();
assert.equal(openings.length, 6);
assert.equal(new Set(openings.map(row => row.state_sha256)).size, 6);
assert.equal(new Set(openings.map(row => row.actions[0].point.join(','))).size, 6);
for (const row of openings) {
  const engine = new GameEngine(settings); engine._isReplayingBatch = true;
  assert.equal(row.actions.length, 4);
  for (const action of row.actions) {
    assert.equal(action.actor, engine.currentPlayer);
    assert.ok(engine.playMove(action.point).success);
  }
  assert.equal(engine.gameOver, false);
  assert.equal(sha(serializeEngineState(engine)), row.state_sha256);
}
const candidate = resolve(root, 'working/tmp/unused-synthetic-candidate.json');
assert.ok(validNativePvProfile(searchProfile(candidate, 'a'.repeat(64), true)));
assert.ok(validNativePvProfile(searchProfile(candidate, 'a'.repeat(64), false)));
assert.equal(searchProfile(candidate, 'a'.repeat(64), true).maxSimulations, 256);
assert.equal(searchProfile(candidate, 'a'.repeat(64), false).maxSimulations, 64);
// An old window or a future unstarted window cannot create a new pilot.
for (const [startEpochMs, deadlineEpochMs] of [[1, 3600001], [Date.now() + 60000, Date.now() + 3660000]]) {
  await assert.rejects(prepareNativeSearchPilot({ stage: 'data', pilotRoot: resolve(root, 'working/tmp/never-created'),
    parentCandidate: candidate, startEpochMs, deadlineEpochMs }), /active fixed window/);
}
console.log(JSON.stringify({ status: 'PASS_NATIVE_SEARCH_PILOT_CONFIGURATION', openings: 6, setup_actions: 24,
  scope: 'native setup replay and configuration only; no worker, inference, training or new compute window' }));
