import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
const frontend = new URL('../', import.meta.url);
const repo = new URL('../../../', import.meta.url);
const replayPath = process.argv[2];
if (!replayPath) throw new Error('Pass the path to a local topology replay JSON.');
const rawReplay = await readFile(replayPath, 'utf8');
const replay = JSON.parse(rawReplay);
assert.equal(replay.format, 'lifeline-topology-replay');
const noop = () => {};
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.location = new URL('http://localhost/');
globalThis.document = { body: { classList: { add: noop, remove: noop, toggle: noop } } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.Vue = { ref: value => ({ value }), shallowRef: value => ({ value }), computed: read => ({ get value() { return read(); } }), watch: noop, nextTick: async () => {}, onMounted: noop, onBeforeUnmount: noop };
await import('../TopologyGameEngine.js?v=20261029-unified-r1');
const { default: GameEngine } = await import('../GameEngine.js?v=20261029-unified-r1');
const { GameController: CurrentController } = await import('../GameController.js');
const currentApp = await import('../OnlineApp.js');
const currentCodec = await import('../ReplayCodec.js');
const baselineRef = 'ba666b1b';
const hashes = {};
async function baselineModule(name) {
  const source = execFileSync('git', ['show', `${baselineRef}:web/web前端/${name}`], { cwd: fileURLToPath(repo), encoding: 'utf8' });
  const currentSource = await readFile(new URL(name, frontend), 'utf8');
  hashes[name] = { baseline: createHash('sha256').update(source).digest('hex'), current: createHash('sha256').update(currentSource).digest('hex') };
  const resolved = source.replace(/(\bfrom\s*["'])(\.\/[^"']+)(["'])/g, (_all, head, relative, tail) => head + new URL(relative, frontend).href + tail)
    .replace(/import\("(\.\/[^"']+)"\)/g, (_all, relative) => `import(${JSON.stringify(new URL(relative, frontend).href)})`);
  return import(`data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`);
}
const baselineApp = await baselineModule('OnlineApp.js');
const { GameController: BaselineController } = await baselineModule('GameController.js');
const baselineCodec = await baselineModule('ReplayCodec.js');
const settings = { boardDefinition: replay.initialState.topologyState.boardDefinition, playerCount: Object.keys(replay.initialState.topologyState.ruleState.startingVertices).length, startPlayer: replay.initialState.topologyState.ruleState.currentPlayer, rulesVersion: 'surface-v1' };
const actions = replay.actions.map(event => event.type === 'move'
  ? { type: 'player_move', vertexId: event.vertexId, boardHash: replay.boardHash }
  : event.type === 'skip' ? { type: 'player_skip' } : { type: 'player_resign', color: event.actor });
function controllerFor(Controller) {
  const controller = Object.create(Controller.prototype);
  Object.assign(controller, { options: { engine: settings }, engine: new GameEngine(settings), _engineEpoch: 1,
    lastAction: null, lastMoves: {}, renderer: { invalidate: noop, render: noop }, canvas: { style: {}, setAttribute: noop },
    readOnlyMode: true, multiplayerEnabled: false, _syncSnapshot: noop, _reportNetworkError: noop });
  controller._validGridPoints = controller.engine.getValidPositions();
  return controller;
}
const cursors = [0, ...actions.map((_, index) => index + 1), 0, actions.length, Math.floor(actions.length / 2), 1, actions.length - 1, actions.length];
const tasks = {
  validation: async codec => assert.equal((await codec.validateTopologyReplayDocument(replay)).success, true),
  export: async codec => { const document = await codec.createTopologyReplayDocument(settings, actions); assert.equal(document.integrity.finalStateHash, replay.integrity.finalStateHash); },
  inspection: async app => { const document = structuredClone(replay); for (let cursor = 1; cursor <= actions.length; cursor++) app.topologyReplayInspectionEffects(document, cursor); },
  navigation: async Controller => { const controller = controllerFor(Controller); const key = {}; for (const cursor of cursors) assert.equal(controller.restoreMatchState({ settings, initialTopologyState: replay.initialState.topologyState, actions: actions.slice(0, cursor) }, { replayNavigationKey: key }).success, true); },
};
const variants = { validation: [baselineCodec, currentCodec], export: [baselineCodec, currentCodec], inspection: [baselineApp, currentApp], navigation: [BaselineController, CurrentController] };
const measurements = {};
for (const [name, task] of Object.entries(tasks)) {
  const samples = [[], []];
  for (const variant of variants[name]) await task(variant);
  for (let round = 0; round < 5; round++) {
    for (const index of [round % 2, 1 - round % 2]) {
      const started = performance.now();
      await task(variants[name][index]);
      samples[index].push(performance.now() - started);
    }
  }
  measurements[name] = Object.fromEntries(['baseline', 'current'].map((label, index) => {
    const sorted = samples[index].slice().sort((a, b) => a - b);
    return [label, { samplesMs: samples[index], p50Ms: sorted[2], worstMs: sorted.at(-1) }];
  }));
}
const receipt = { measuredAt: new Date().toISOString(), node: process.version, cpu: os.cpus()[0].model,
  baselineRef, inputSha256: createHash('sha256').update(rawReplay).digest('hex'), inputFormat: replay.format,
  inputActions: actions.length, inputPreset: settings.boardDefinition.topology?.preset ?? settings.boardDefinition.topology?.family,
  navigationCursors: cursors, samples: 5, scope: 'Node actual replay codec and controller rule path; renderer and Vue lifecycle stubbed; source dependencies use current checkout', hashes, measurements };
if (process.argv[3]) await writeFile(process.argv[3], JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify(receipt, null, 2));
