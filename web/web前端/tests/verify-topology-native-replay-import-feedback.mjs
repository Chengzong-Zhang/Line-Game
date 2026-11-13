import assert from 'node:assert/strict';
import { installReplayValidationWorkerForTests } from './fixtures/replay-validation-node-worker.mjs';
import { createHash } from 'node:crypto';
import '../TopologyGameEngine.js?v=20261029-unified-r1';
import GameEngine from '../GameEngine.js?v=20261029-unified-r1';
import { createSurfacePreset } from '../BoardPresets.js';
import { canonicalize, validateTopologyReplayDocument } from '../ReplayCodec.js';
const hash = value => `sha256:${createHash('sha256').update(canonicalize(value)).digest('hex')}`;
const definition = createSurfacePreset('cylinder', { gridSize: 5 });
definition.topology.movementStrategy = 'simple-rays-v3';
const engine = new GameEngine({ boardDefinition: definition, playerCount: 2, startPlayer: 'BLACK', rulesVersion: 'surface-v1' });
const actions = [{ type: 'move', player: 'BLACK', vertexId: 'cv:4' }, { type: 'skip', player: 'WHITE' }, { type: 'skip', player: 'BLACK' }];
for (const action of actions) assert.equal(action.type === 'move' ? engine.playMove(action.vertexId).success : engine.skipTurn().success, true);
const topologyState = engine.encodeTopologyState();
const nativeDocument = {
  format: 'lifeline-topology-replay', schemaVersion: 1, engineFamily: 'lifeline-topology-engine', rulesVersion: 'surface-v1',
  topologyProtocolVersion: 'board-topology-v1',
  config: { gridSize: 5, playerCount: 2, startPlayer: 'BLACK', boardShape: 'custom', boardDefinition: definition,
    boardHash: engine.boardHash, rulesVersion: 'surface-v1', topologyProtocolVersion: 'board-topology-v1', rootMode: 'classic', rootRulesVersion: 'root-v1' },
  actions,
  finalState: { topologyState, boardHash: engine.boardHash, stateHash: hash(topologyState) },
};
const original = JSON.stringify(nativeDocument);
const accepted = await validateTopologyReplayDocument(nativeDocument);
assert.equal(accepted.success, true, accepted.reason);
assert.equal(accepted.document.engineFamily, 'web-game-engine');
assert.equal(accepted.finalStateHash, nativeDocument.finalState.stateHash);
assert.deepEqual(accepted.sourceDocument, nativeDocument);
assert.equal(accepted.document.actions.length, actions.length);
assert.equal((await validateTopologyReplayDocument(accepted.document)).success, true);
assert.equal(JSON.stringify(nativeDocument), original);
console.log('PASS native topology schema imports through a fully validated Web navigation document');

for (const [label, mutate, rehash] of [
  ['unsupported protocol', value => { value.topologyProtocolVersion = 'board-topology-v0'; }],
  ['unsupported family', value => { value.engineFamily = 'unknown-topology-engine'; }],
  ['config board hash', value => { value.config.boardHash = '0'.repeat(64); }],
  ['final board hash', value => { value.finalState.boardHash = '0'.repeat(64); }],
  ['final checksum', value => { value.finalState.stateHash = 'sha256:' + '0'.repeat(64); }],
  ['root rule', value => { value.config.rootMode = 'add'; }],
  ['coordinate alias', value => { value.actions[0].point = value.actions[0].vertexId; }],
  ['wrong actor', value => { value.actions[0].player = 'WHITE'; }],
  ['history with a valid new checksum', value => { value.finalState.topologyState.ruleState.historyHashes.push('synthetic-history'); }, true],
  ['turn count with a valid new checksum', value => { value.finalState.topologyState.ruleState.turnCount += 1; }, true],
  ['path omission with a valid new checksum', value => { value.finalState.topologyState.ruleState.logicPaths.pop(); }, true],
]) {
  const changed = structuredClone(nativeDocument);
  mutate(changed);
  if (rehash) changed.finalState.stateHash = hash(changed.finalState.topologyState);
  const result = await validateTopologyReplayDocument(changed);
  assert.equal(result.success, false, label);
}
const sparse = structuredClone(nativeDocument);
sparse.actions = Array(actions.length);
assert.equal((await validateTopologyReplayDocument(sparse)).success, false);
const oldProtocolEnvelope = structuredClone(nativeDocument);
delete oldProtocolEnvelope.topologyProtocolVersion;
delete oldProtocolEnvelope.config.topologyProtocolVersion;
assert.equal((await validateTopologyReplayDocument(oldProtocolEnvelope)).success, true, 'older native schema 1 envelopes infer the frozen protocol');
const abort = new AbortController();
abort.abort();
await assert.rejects(validateTopologyReplayDocument(nativeDocument, { signal: abort.signal }), { name: 'AbortError' });
console.log('PASS native topology board/checksum/history/path/actor commitments, frozen legacy defaults and cancellation');

// Exercise the production Web import/review/seek/exit handlers with the Mini
// envelope. Lifecycle and drawing are stubbed, while controller/rules stay real.
const noop = () => {};
installReplayValidationWorkerForTests();
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.location = new URL('http://localhost/');
globalThis.document = { body: { classList: { add: noop, remove: noop, toggle: noop } } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.Vue = { ref: value => ({ value }), shallowRef: value => ({ value }), computed: read => ({ get value() { return read(); } }), watch: noop, nextTick: async () => {}, onMounted: noop, onBeforeUnmount: noop };
const { default: App, topologyReplayInspectionEffects } = await import('../OnlineApp.js');
const { GameController } = await import('../GameController.js');
const { serializeEngineState } = await import('../AIStateProtocol.js');
function makeController() {
  const settings = { playerCount: 2, gridSize: 9, rulesVersion: 'territory-v3', protectionRule: 'duel-first-unprotected-v1' };
  const controller = Object.assign(Object.create(GameController.prototype), {
    options: { engine: settings }, engine: new GameEngine(settings), _engineEpoch: 1,
    lastAction: null, lastMoves: {}, renderer: { invalidate: noop, render: noop, clearHintPoint: noop },
    canvas: { style: {}, setAttribute: noop }, readOnlyMode: false, multiplayerEnabled: false,
    _syncSnapshot: noop, _reportNetworkError: noop,
  });
  controller._validGridPoints = controller.engine.getValidPositions();
  return controller;
}
export async function exerciseNativeReplayImport(document) {
  const app = App.setup();
  app.tutorialActive.value = false;
  app.controller.value = makeController();
  app.gameState.value = app.controller.value.getGameState();
  const originalMatch = serializeEngineState(app.controller.value.engine);
  await app.handleImportReplay(JSON.stringify(document));
  assert.equal(app.replaySource.value, 'imported', app.replayError.value);
  assert.equal(app.replayDocument.value.engineFamily, 'web-game-engine');
  await app.handleStartReplay('imported');
  assert.equal(app.replayMode.value, true, app.replayError.value);
  const total = document.actions.length;
  const verifiedDocument = app.replayDocument.value;
  const cancelledSeek = app.handleSeekReplay(total);
  app.handleCancelReplayOperation();
  await cancelledSeek;
  assert.equal(app.replayCursor.value, 0, 'cancelled navigation keeps the last installed position');
  for (const cursor of [total, 0, Math.min(1, total), Math.floor(total / 2), total]) {
    await app.handleSeekReplay(cursor);
    assert.equal(app.replayCursor.value, cursor, app.replayError.value);
  }
  assert.equal(app.replayDocument.value, verifiedDocument, 'navigation can restart its Worker for the same verified document');
  const actualFinal = hash(app.controller.value.engine.encodeTopologyState());
  assert.equal(actualFinal, document.finalState.stateHash);
  const effects = topologyReplayInspectionEffects(app.replayDocument.value, total);
  assert.ok(effects);
  app.handleExitReplay();
  assert.equal(app.replayMode.value, false, app.replayError.value);
  assert.deepEqual(serializeEngineState(app.controller.value.engine), originalMatch);
  return { eventCount: total, finalStateHash: actualFinal, boardHash: document.finalState.boardHash, originalMatchRestored: true };
}
assert.equal((await exerciseNativeReplayImport(nativeDocument)).originalMatchRestored, true);
const firstEffects = topologyReplayInspectionEffects(accepted.document, 1);
assert.equal(firstEffects.addedEdgesByPlayer.BLACK.length, 2);
assert.equal(firstEffects.territoryDelta.BLACK, 7);
console.log('PASS production Web Mini replay import/review/random seeks/effects/exit with complete original match restoration');

const compiledEnvelope = structuredClone(nativeDocument);
compiledEnvelope.config.compiledBoard = { definition: compiledEnvelope.config.boardDefinition, boardHash: compiledEnvelope.config.boardHash };
delete compiledEnvelope.config.boardDefinition;
const compiledAccepted = await validateTopologyReplayDocument(compiledEnvelope);
assert.equal(compiledAccepted.success, true, compiledAccepted.reason);
const orderedDefinition = createSurfacePreset('cylinder', { gridSize: 5 });
orderedDefinition.startingVertices = { BLACK: ['v:0,0', 'v:1,0'], WHITE: ['v:3,3'] };
const orderedEngine = new GameEngine({ boardDefinition: orderedDefinition, playerCount: 2, startPlayer: 'WHITE', turnOrder: ['WHITE', 'BLACK'], rulesVersion: 'surface-v1' });
const orderedMove = orderedEngine.getLegalMoves()[0];
assert.ok(orderedMove);
assert.equal(orderedEngine.playMove(orderedMove.vertexId).success, true);
const orderedState = orderedEngine.encodeTopologyState();
const orderedEnvelope = {
  ...nativeDocument,
  config: { ...nativeDocument.config, boardDefinition: orderedDefinition, boardHash: orderedEngine.boardHash, startPlayer: 'WHITE', turnOrder: ['WHITE', 'BLACK'] },
  actions: [{ type: 'move', player: 'WHITE', vertexId: orderedMove.vertexId }],
  finalState: { boardHash: orderedEngine.boardHash, topologyState: orderedState, stateHash: hash(orderedState) },
};
const orderedAccepted = await validateTopologyReplayDocument(orderedEnvelope);
assert.equal(orderedAccepted.success, true, orderedAccepted.reason);
assert.deepEqual(orderedAccepted.document.initialState.topologyState.ruleState.startingVertices,
  orderedEnvelope.finalState.topologyState.ruleState.startingVertices);
assert.equal(orderedAccepted.document.initialState.topologyState.ruleState.startingVertices.BLACK.length, 2);
assert.deepEqual(orderedAccepted.document.initialState.topologyState.ruleState.turnOrder, ['WHITE', 'BLACK']);
assert.equal(orderedAccepted.document.actions[0].actor, 'WHITE');
console.log('PASS native topology full permanent roots, explicit turn order and compiled definition verification');
