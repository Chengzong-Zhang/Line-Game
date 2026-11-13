import assert from 'node:assert/strict';
import '../TopologyGameEngine.js?v=20261029-unified-r1';
import GameEngine from '../GameEngine.js?v=20261029-unified-r1';
import { GameController } from '../GameController.js';
import { createSurfacePreset } from '../BoardPresets.js';
import { serializeEngineState } from '../AIStateProtocol.js';
const noop = () => {};
globalThis.document = { body: { classList: { add: noop, remove: noop } } };
function controllerFor(settings) {
  const controller = Object.create(GameController.prototype);
  controller.options = { engine: settings };
  controller.engine = new GameEngine(settings);
  controller._validGridPoints = controller.engine.getValidPositions();
  controller._engineEpoch = 1;
  controller.lastAction = null;
  controller.lastMoves = {};
  controller.renderer = { invalidate: noop, render: noop };
  controller.canvas = { style: {}, setAttribute: noop };
  controller.readOnlyMode = true;
  controller.multiplayerEnabled = false;
  controller._syncSnapshot = noop;
  controller._reportNetworkError = noop;
  return controller;
}
function generateActions(settings, limit) {
  const engine = new GameEngine(settings);
  const actions = [];
  engine.replayBatch(candidate => {
    for (let index = 0; index < limit && !candidate.gameOver; index++) {
      const legal = candidate.getLegalMoves();
      if (!legal.length) break;
      const move = legal[(index * 7 + 3) % legal.length];
      assert.equal(candidate.playMove(move.vertexId ?? move.point).success, true);
      actions.push(candidate.isTopologyBoard
        ? { type: 'player_move', vertexId: move.vertexId, boardHash: candidate.boardHash }
        : { type: 'player_move', point: [...move.point] });
    }
    return { success: true };
  });
  return actions;
}
const settings = { playerCount: 2, gridSize: 9, rulesVersion: 'territory-v3', protectionRule: 'symmetric-v1' };
const actions = generateActions(settings, 36);
assert.ok(actions.length >= 18);
const controller = controllerFor(settings);
const navigationKey = {};
let playCalls = 0;
const originalPlayMove = GameEngine.prototype.playMove;
GameEngine.prototype.playMove = function (...args) { playCalls++; return originalPlayMove.apply(this, args); };
try {
  assert.equal(controller.restoreMatchState({ settings, actions: actions.slice(0, 10) }, { replayNavigationKey: navigationKey }).success, true);
  playCalls = 0;
  assert.equal(controller.restoreMatchState({ settings, actions: actions.slice(0, 11) }, { replayNavigationKey: navigationKey }).success, true);
  assert.equal(playCalls, 1, 'a next step must execute only the new action');
} finally { GameEngine.prototype.playMove = originalPlayMove; }
for (const cursor of [actions.length, 0, 18, 1, actions.length - 1, 10, 10]) {
  const result = controller.restoreMatchState({ settings, actions: actions.slice(0, cursor) }, { replayNavigationKey: navigationKey });
  assert.equal(result.success, true, result.reason);
  const expected = controllerFor(settings);
  assert.equal(expected.restoreMatchState({ settings, actions: actions.slice(0, cursor) }).success, true);
  assert.deepEqual(serializeEngineState(controller.engine), serializeEngineState(expected.engine));
  assert.deepEqual(result.state.snapshot.territories, expected.engine.getSnapshot().territories);
  assert.deepEqual(controller.lastMoves, expected.lastMoves);
  assert.deepEqual(controller.lastAction, expected.lastAction);
}
console.log('PASS exact controller replay navigation, history, scores and display metadata');

// Checkpoints retain dynamic roots, their quotas and terminal/pass state.
for (const rootMode of ['add', 'relocate']) {
  const rootSettings = { ...settings, rootMode };
  const rootActions = [
    { type: 'player_move', point: [1, 0] },
    { type: 'player_move', point: [7, 0] },
    { type: `player_root_${rootMode}`, point: [1, 0] },
    { type: 'player_skip' },
    { type: 'player_resign', color: 'BLACK' },
  ];
  const actual = controllerFor(rootSettings);
  const key = {};
  for (const cursor of [3, 4, 5, 2, 5, 0]) {
    const result = actual.restoreMatchState({ settings: rootSettings, actions: rootActions.slice(0, cursor) }, { replayNavigationKey: key });
    assert.equal(result.success, true, result.reason);
    const expected = controllerFor(rootSettings);
    assert.equal(expected.restoreMatchState({ settings: rootSettings, actions: rootActions.slice(0, cursor) }).success, true);
    assert.deepEqual(serializeEngineState(actual.engine), serializeEngineState(expected.engine));
  }
}

// A complete non-empty topology initial state is also part of replay identity.
for (const preset of ['sphere', 'torus', 'klein-bottle', 'cylinder']) {
  const topologySettings = { playerCount: 2, boardDefinition: createSurfacePreset(preset, { gridSize: 7 }), rulesVersion: 'surface-v1' };
  const allActions = generateActions(topologySettings, 9);
  assert.ok(allActions.length > 3);
  const start = controllerFor(topologySettings);
  assert.equal(start.restoreMatchState({ settings: topologySettings, actions: allActions.slice(0, 2) }).success, true);
  const initialTopologyState = start.engine.encodeTopologyState();
  const remaining = allActions.slice(2);
  const actual = controllerFor(topologySettings);
  const key = {};
  for (const cursor of [remaining.length, 0, 2, 1, remaining.length]) {
    const result = actual.restoreMatchState({ settings: topologySettings, initialTopologyState, actions: remaining.slice(0, cursor) }, { replayNavigationKey: key });
    assert.equal(result.success, true, result.reason);
    const expected = controllerFor(topologySettings);
    assert.equal(expected.restoreMatchState({ settings: topologySettings, actions: allActions.slice(0, cursor + 2) }).success, true);
    assert.deepEqual(actual.engine.getTopologyRuleState(), expected.engine.getTopologyRuleState());
    assert.deepEqual(result.state.snapshot.territories, expected.engine.getSnapshot().territories);
  }
}

// Document identity, changed prefixes/settings and live mode invalidate reuse.
for (const variant of ['document', 'prefix', 'settings', 'live']) {
  const actual = controllerFor(settings);
  const key = {};
  const ten = actions.slice(0, 10);
  assert.equal(actual.restoreMatchState({ settings, actions: ten }, { replayNavigationKey: key }).success, true);
  const changedSettings = variant === 'settings' ? { ...settings, rulesVersion: 'territory-v2' } : settings;
  const changedActions = variant === 'prefix' ? [{ type: 'player_skip' }] : ten;
  if (variant === 'live') actual.readOnlyMode = false;
  const result = actual.restoreMatchState({ settings: changedSettings, actions: changedActions }, { replayNavigationKey: variant === 'document' ? {} : key });
  assert.equal(result.success, true, result.reason);
  const expected = controllerFor(changedSettings);
  assert.equal(expected.restoreMatchState({ settings: changedSettings, actions: changedActions }).success, true);
  assert.deepEqual(serializeEngineState(actual.engine), serializeEngineState(expected.engine));
}
console.log('PASS roots/quotas, topology complete initial states, terminal and cache ownership');

// A presentation failure during candidate commit restores every controller
// field and leaves previously validated navigation checkpoints usable.
{
  const actual = controllerFor(settings), key = {};
  assert.equal(actual.restoreMatchState({ settings, actions: actions.slice(0, 10) }, { replayNavigationKey: key }).success, true);
  const beforeEngine = actual.engine, beforeState = serializeEngineState(actual.engine);
  const beforeServerIndex = actual._lastServerActionIndex, beforeCache = actual._replayNavigationCache;
  const syncSnapshot = actual._syncSnapshot;
  actual._syncSnapshot = () => { throw new Error('CONTROLLED_RENDER_FAILURE'); };
  const failed = actual.restoreMatchState({ settings, actions: actions.slice(0, 11) }, { replayNavigationKey: key });
  assert.equal(failed.success, false);
  assert.equal(actual.engine, beforeEngine);
  assert.deepEqual(serializeEngineState(actual.engine), beforeState);
  assert.equal(actual._lastServerActionIndex, beforeServerIndex,
    'failed replay presentation must retain the original server action index');
  assert.equal(actual._replayNavigationCache, beforeCache);
  actual._syncSnapshot = syncSnapshot;
  assert.equal(actual.restoreMatchState({ settings, actions: actions.slice(0, 11) }, { replayNavigationKey: key }).success, true);
}
console.log('PASS replay commit failure rollback and checkpoint recovery');


const sparseController = controllerFor(settings);
const sparseKey = {};
assert.equal(sparseController.restoreMatchState({ settings, actions: actions.slice(0, 2) }, { replayNavigationKey: sparseKey }).success, true);
const beforeSparse = serializeEngineState(sparseController.engine);
assert.equal(sparseController.restoreMatchState({ settings, actions: Array(2) }, { replayNavigationKey: sparseKey }).success, false);
assert.deepEqual(serializeEngineState(sparseController.engine), beforeSparse);
console.log('PASS sparse prefixes cannot inherit a validated same-length checkpoint');

// The byte budget covers every retained checkpoint, including the initial and
// currently visited state. Large real Superko histories keep full replay rules.
const smallBudget = 16 * 1024;
const budgetController = controllerFor(settings);
const budgetKey = {};
for (const cursor of [actions.length, 4, actions.length - 1, 0, actions.length]) {
  const result = budgetController.restoreMatchState({ settings, actions: actions.slice(0, cursor) },
    { replayNavigationKey: budgetKey, replayCheckpointBudgetBytes: smallBudget });
  assert.equal(result.success, true, result.reason);
  const cache = budgetController._replayNavigationCache;
  assert.ok(!cache || cache.checkpointBytes + cache.metadataBytes <= smallBudget);
  if (cache) {
    const encodedTotal = [...cache.checkpoints.values()].reduce((sum, entry) => sum + entry.encodedBytes, 0);
    assert.equal(cache.checkpointBytes, encodedTotal);
  }
  const expected = controllerFor(settings);
  assert.equal(expected.restoreMatchState({ settings, actions: actions.slice(0, cursor) }).success, true);
  assert.deepEqual(serializeEngineState(budgetController.engine), serializeEngineState(expected.engine));
}
const fullBytes = JSON.stringify(budgetController.engine._captureReplayState(), (_key, item) => item instanceof Map ? [...item] : item instanceof Set ? [...item] : item).length * 2;
assert.ok(fullBytes > smallBudget, 'fixture must contain a history larger than the cache budget');
assert.ok(!budgetController._replayNavigationCache?.checkpoints.has(actions.length), 'oversized current snapshots must not be pinned');
assert.equal(budgetController.restoreMatchState({ settings, actions }, { replayNavigationKey: budgetKey, replayCheckpointBudgetBytes: 0 }).success, true);
assert.equal(budgetController._replayNavigationCache, null);
console.log('PASS bounded UTF-16 checkpoint bytes and oversized-history fresh replay');
