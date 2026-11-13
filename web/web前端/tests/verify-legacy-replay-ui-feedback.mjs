import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import GameEngine from "../GameEngine.js";
import GameController from "../GameController.js";
import { canonicalize, serializeRuleState } from "../ReplayCodec.js";
import { serializeEngineState } from "../AIStateProtocol.js";

const noop = () => {}, values = new Map(), timers = new Map(), unmounts = [];
let timerId = 0, workerCount = 0;
globalThis.setTimeout = (callback, delay) => {
  const id = ++timerId; timers.set(id, { callback, delay });
  if (delay === 0) queueMicrotask(() => { const timer = timers.get(id); if (timer) { timers.delete(id); timer.callback(); } });
  return id;
};
globalThis.clearTimeout = id => timers.delete(id);
globalThis.localStorage = { getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
globalThis.location = new URL("http://localhost:8876/");
globalThis.document = { body: { classList: { add: noop, remove: noop, toggle: noop } } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.Vue = { ref: value => ({ value }), shallowRef: value => ({ value }),
  computed: read => ({ get value() { return read(); } }), watch: noop, nextTick: async () => {},
  onMounted: noop, onBeforeUnmount: callback => unmounts.push(callback) };
globalThis.Worker = class { constructor() { workerCount++; } postMessage() {} terminate() {} };
const { default: App } = await import("../OnlineApp.js");
const input = JSON.parse(await readFile(process.argv[2] ? resolve(process.argv[2])
  : new URL("./fixtures/replay-legacy-actor-crawl-v1.json", import.meta.url), "utf8"));
const fixture = input.samples ? input.samples.find(sample => sample.label === "server-protocol-1").replay : input;
const replayActions = fixture.actions.map(action => action.type === "move"
  ? { type: "player_move", point: [...action.point] }
  : action.type === "skip" ? { type: "player_skip" } : { type: "player_resign", color: action.actor });
const hash = engine => `sha256:${createHash("sha256").update(canonicalize(serializeRuleState(engine))).digest("hex")}`;
const settings = { gridSize: 7, playerCount: 2, rulesVersion: "territory-v3" };
const app = App.setup();
const controller = Object.assign(Object.create(GameController.prototype), {
  options: { engine: settings }, engine: new GameEngine(settings), canvas: { style: {}, setAttribute: noop },
  renderer: { invalidate: noop, render: noop, clearHintPoint: noop }, _engineEpoch: 1,
  lastAction: null, lastMoves: {}, _networkUnsubscribers: [], multiplayerEnabled: false,
  localPlayer: null, roomReady: false, opponentConnected: false, _authoritativeSnapshotValid: true,
  _cancelTerritoryRefresh: noop, _scheduleTerritoryRefresh: noop, networkErrorListener: noop,
  stateChangeListener: app.handleStateChange,
});
try {
  await app.handleControllerReady(controller);
  assert.equal(await app.skipTutorial(), true);
  app.selectedHintEnabled.value = false;
  app.updateLocalPlayer({ color: "BLACK", patch: { choice: "human" } });
  app.updateLocalPlayer({ color: "WHITE", patch: { choice: "human" } });
  assert.equal(await app.startLocalMatch(), true);
  assert.equal(controller._applyMove(controller.engine.getLegalMoves()[0].point).success, true);
  const liveState = serializeEngineState(controller.engine), savedLive = new Map(values);
  await app.handleImportReplay(JSON.stringify(fixture));
  assert.equal(app.replayError.value, "");
  assert.equal(app.replayConnectionRulesVersion.value, "actor-only-crawl-v1");
  assert.deepEqual(app.replayDocument.value, fixture);
  await app.handleStartReplay("imported");
  assert.equal(app.replayMode.value, true);
  assert.match(app.replayCompatibilityNotice.value, /历史|historical/i);
  for (const cursor of [fixture.actions.length, 0, 1, 37, 38, fixture.actions.length - 1, fixture.actions.length]
    .filter(cursor => cursor <= fixture.actions.length)) {
    app.handleSeekReplay(cursor);
    assert.equal(app.replayError.value, "");
    assert.equal(controller.engine.replayConnectionRulesVersion, "actor-only-crawl-v1");
    assert.equal(hash(controller.engine), cursor ? fixture.actions[cursor - 1].postStateHash : fixture.initialState.stateHash,
      "every visible legacy prefix must use the validated historical connections and history");
  }
  const analysisState = serializeEngineState(controller.engine), workersBefore = workerCount;
  await app.runAiComparison();
  assert.equal(workerCount, workersBefore, "unsupported historical analysis cannot dispatch a modern Worker");
  assert.match(app.aiComparisonError.value, /暂不支持|unavailable/i);
  assert.deepEqual(serializeEngineState(controller.engine), analysisState);
  assert.match(App.components.ReplayInspectorPanel.template, /:disabled="aiComparisonUnavailable \|\|/);
  assert.deepEqual(values, savedLive, "read-only legacy review cannot overwrite the live save");

  const witnessCursor = Math.min(38, fixture.actions.length);
  const modern = controller.restoreMatchState({ settings: fixture.config, actions: replayActions.slice(0, witnessCursor) },
    { replayNavigationKey: app.replayDocument.value });
  assert.equal(modern.success, true);
  assert.notEqual(hash(controller.engine), fixture.actions[witnessCursor - 1].postStateHash,
    "the same document key must not reuse a historical checkpoint under current connection rules");
  app.handleSeekReplay(fixture.actions.length);
  assert.equal(hash(controller.engine), fixture.integrity.finalStateHash);
  app.handleExitReplay();
  assert.equal(app.replayMode.value, false);
  assert.equal(controller.engine.replayConnectionRulesVersion, undefined);
  assert.equal(Object.hasOwn(controller.engine, "_connectAllCrawl"), false);
  assert.deepEqual(serializeEngineState(controller.engine), liveState);
  const rejected = controller.restoreMatchState({ settings: fixture.config, actions: replayActions },
    { replayNavigationKey: fixture, replayConnectionRulesVersion: "actor-only-crawl-v1" });
  assert.equal(rejected.success, false, "live mode cannot opt into historical replay connections");
  assert.deepEqual(serializeEngineState(controller.engine), liveState);

  assert.equal(await app.startLocalMatch(), true);
  assert.equal(controller.engine.replayConnectionRulesVersion, undefined);
  assert.equal(Object.hasOwn(controller.engine, "_connectAllCrawl"), false);
  assert.equal(controller._applyMove(controller.engine.getLegalMoves()[0].point).success, true);
  await app.handleStartReplay("current");
  assert.equal(app.replayMode.value, true);
  assert.equal(app.replayConnectionRulesVersion.value, null);
  assert.equal(app.replayCompatibilityNotice.value, "");
  assert.equal(app.replayDocument.value.engineBuild.connectionRulesVersion, "all-player-crawl-v2");
  app.handleExitReplay();
  console.log(`PASS historical App import (${fixture.actions.length} original events), exact seek/checkpoint identity, visible analysis restriction, exit restoration and fresh current games`);
} finally { for (const unmount of unmounts) unmount(); }
