// Prepared correctness suite: mocked loader/session and VM message contracts.
// No actual board search, asset download, browser or latency acceptance.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { MultiplayerWarmupSession, createMultiplayerWarmupLoader } from "./MultiplayerAIWarmup.candidate.mjs";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const manifest = JSON.parse(await readFile(new URL("./multiplayer-warmup-v1.manifest.json", import.meta.url), "utf8"));
const hashes = async () => Object.fromEntries(await Promise.all(Object.keys(manifest.sourceHashes).map(async name =>
  [name, sha(await readFile(new URL(name, import.meta.url)))])));
assert.ok(process.argv[2], "Choose a fresh receipt path");
const sourceHashes = await hashes(); assert.deepEqual(sourceHashes, manifest.sourceHashes);
const cases = [], record = name => cases.push({ name, pass: true });
const context = { playerCount: 4, gridSize: 15, boardShape: "hexagon", rulesVersion: "territory-v2" };
const medium = { strategy: "multiplayer", modelId: "multiplayer-medium-v1" }, hard = { ...medium, modelId: "multiplayer-hard-v1" };
const warm = { type: "WARMUP", ...medium, context };

{
  const session = new MultiplayerWarmupSession(), messages = [], worker = { postMessage: message => messages.push(structuredClone(message)) };
  let ensures = 0;
  const options = { started: true, allowed: true, humanTurn: true, idle: true, context: { ...context, grid: "must-not-send", historyHashes: ["private-board"] },
    profiles: [null, medium, medium, hard, { strategy: "model-free", modelId: "dqn-all-sizes-e2000" }, { strategy: "greedy" }],
    ensureWorker: () => { ensures++; return worker; } };
  const before = JSON.stringify({ context: options.context, profiles: options.profiles });
  for (const field of ["started", "allowed", "humanTurn", "idle"]) assert.equal(session.request({ ...options, [field]: false }), 0);
  for (const invalid of [{ ...context, playerCount: 2 }, { ...context, gridSize: 16 }, { ...context, rulesVersion: "territory-v1" }, null])
    assert.equal(session.request({ ...options, context: invalid }), 0);
  assert.equal(session.request({ ...options, profiles: [null, { strategy: "neural-puct", modelId: "x" }] }), 0);
  assert.equal(ensures, 0); record("inactive/setup/AI-turn/busy/two-player/invalid/non-multiplayer exclusion");
  assert.equal(session.request(options), 2); assert.equal(session.request(options), 0);
  assert.equal(messages.length, 2); assert.deepEqual(messages[0], warm);
  assert.deepEqual(Object.keys(messages[0].context), Object.keys(context));
  assert.equal(JSON.stringify({ context: options.context, profiles: options.profiles }), before);
  assert.equal(session.hasRequested(worker), true); record("actual-model-and-geometry-dedup-without-board-history-or-input-mutation");
  assert.equal(session.request({ ...options, context: { ...context, gridSize: 9 } }), 2);
  const replacement = { postMessage: message => messages.push(structuredClone(message)) };
  assert.equal(session.request({ ...options, ensureWorker: () => replacement }), 2); record("new-geometry-and-replaced-worker-rewarm");
  assert.equal(session.request({ ...options, ensureWorker: () => { throw new Error("constructor failed"); } }), 0);
  assert.equal(session.request({ ...options, ensureWorker: () => ({ postMessage() { throw new Error("clone failed"); } }) }), 0);
  record("speculative-constructor-and-postMessage-failure-contained");
}
{
  let imports = 0, loads = 0, release, searches = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const loader = createMultiplayerWarmupLoader(async () => {
    imports++; return { async loadMultiplayerRuntime(id, descriptor) {
      loads++; assert.deepEqual(descriptor, context); await gate;
      return { modelInfo: { id }, ai: { getTopMoves() { searches++; throw new Error("prewarm searched"); } } };
    } };
  });
  const first = loader(warm), second = loader(structuredClone(warm)); assert.equal(first, second);
  release(); assert.equal(await first, true); assert.equal(imports, 1); assert.equal(loads, 1); assert.equal(searches, 0);
  assert.equal(await loader(warm), true); assert.equal(loads, 1); record("concurrent-and-completed-worker-warmup-dedup-no-search");
  for (const item of [{ ...warm, strategy: "model-free" }, { ...warm, modelId: "unknown" }, { ...warm, context: { ...context, playerCount: 2 } }])
    assert.equal(await loader(item), false);
  assert.equal(imports, 1); record("unsupported-warmup-does-not-import");
  let attempts = 0;
  const retry = createMultiplayerWarmupLoader(async () => {
    attempts++; if (attempts === 1) throw new Error("load failed");
    return { loadMultiplayerRuntime: async id => ({ modelInfo: { id } }) };
  });
  await assert.rejects(retry(warm), /load failed/); assert.equal(await retry(warm), true); assert.equal(attempts, 2);
  const mismatch = createMultiplayerWarmupLoader(async () => ({ loadMultiplayerRuntime: async () => ({ modelInfo: { id: "wrong" } }) }));
  await assert.rejects(mismatch(warm), /identity mismatch/); record("import-failure-retry-and-model-identity-rejection");
}

const helperSource = await readFile(new URL("./MultiplayerAIWarmup.candidate.mjs", import.meta.url), "utf8");
const oracleSource = await readFile(new URL("./AIWorkerWarmupOracle.generated.mjs", import.meta.url), "utf8");
const candidateSource = await readFile(new URL("./AIWorkerWarmup.generated.mjs", import.meta.url), "utf8");
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
async function makeWorker(source, name, control = {}) {
  const messages = [], calls = [], modules = new Map(), imports = [];
  let runtimeSerial = 0;
  const contextVM = vm.createContext({ self: { postMessage: message => messages.push(structuredClone(message)) } });
  const ai = runtimeId => ({ getTopMoves(engine, player, n) {
    calls.push({ kind: "compute", runtimeId, revision: engine.positionRevision, player, n, hashHistory: [...engine.historyHashes] });
    return [{ point: [2, 3], score: 7, visits: 1 }];
  } });
  const providers = {
    "GameEngine.js": { GameEngine: class { constructor(options) {
      calls.push({ kind: "construct", options: structuredClone(options) }); Object.assign(this, options);
      this.activePlayers = ["BLACK", "WHITE", "PURPLE", "GREEN"].slice(0, options.playerCount); this.cachedTerritories = {};
    } } },
    "AIStateProtocol.js": { deserializeEngineEdges: state => state.edges },
    "AIEngine.js": { restoreState: (engine, state) => { calls.push({ kind: "restore", revision: state.positionRevision }); Object.assign(engine, state); },
      GreedyAI: class { getTopMoves(...args) { return ai("greedy").getTopMoves(...args); } }, MCTSAI: class {}, MinimaxAI: class {} },
    "MultiplayerRuntime.js": { async loadMultiplayerRuntime(id, engine) {
      const serial = ++runtimeSerial;
      calls.push({ kind: "load", serial, id, keys: Object.keys(engine), revision: engine.positionRevision ?? null });
      control.started?.resolve(); if (control.gate) await control.gate.promise;
      if (control.fail) throw new Error("injected model failure");
      return { modelInfo: { id: control.mismatch ? "wrong" : id }, ai: ai(serial) };
    } },
  };
  const load = async (specifier, referencing) => {
    const url = new URL(specifier, referencing.identifier), filename = url.pathname.split("/").at(-1);
    imports.push(url.href);
    if (control.importFailure === filename) throw new Error("injected import failure");
    if (modules.has(url.href)) return modules.get(url.href);
    let child;
    if (filename === "MultiplayerAIWarmup.candidate.mjs") child = new vm.SourceTextModule(helperSource, {
      context: contextVM, identifier: url.href, importModuleDynamically: load });
    else {
      const exports = providers[filename]; assert.ok(exports, `Unexpected VM provider: ${filename}`);
      child = new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
      }, { context: contextVM, identifier: url.href });
    }
    modules.set(url.href, child); await child.link(load); await child.evaluate(); return child;
  };
  const module = new vm.SourceTextModule(source, { context: contextVM,
    identifier: new URL(`./${name}`, import.meta.url).href, importModuleDynamically: load });
  await module.link(load); await module.evaluate();
  return { messages, calls, imports, send: data => contextVM.self.onmessage({ data: structuredClone(data) }) };
}
const compute = { type: "COMPUTE", requestId: 98, ...medium, aiPlayer: "GREEN", topN: 5,
  serializedState: { ...context, startPlayer: "BLACK", gridEntries: [["0,0", 1]], edges: {}, historyHashes: ["fresh-history"],
    consecutiveSkips: 0, resignedPlayers: [], currentPlayer: "GREEN", gameOver: false, turnCount: 37, positionRevision: 901 } };

{
  for (const controls of [{}, { fail: true }, { mismatch: true }]) {
    const original = await makeWorker(oracleSource, "AIWorkerWarmupOracle.generated.mjs", controls);
    const candidate = await makeWorker(candidateSource, "AIWorkerWarmup.generated.mjs", controls);
    await original.send(compute); await candidate.send(compute);
    assert.deepEqual(candidate.messages, original.messages); assert.deepEqual(candidate.calls, original.calls);
  }
  record("untouched-COMPUTE-success-load-failure-and-identity-failure-contract");
  const host = await makeWorker(candidateSource, "AIWorkerWarmup.generated.mjs");
  await host.send(warm);
  assert.deepEqual(host.messages, []); assert.equal(host.calls.length, 1); assert.equal(host.calls[0].kind, "load");
  assert.deepEqual(host.calls[0].keys, Object.keys(context));
  await host.send(compute);
  assert.deepEqual(host.messages.map(message => message.type), ["READY", "RESULT"]);
  assert.equal(host.calls.filter(row => row.kind === "construct").length, 1);
  const executed = host.calls.find(row => row.kind === "compute");
  assert.equal(executed.runtimeId, 2); assert.equal(executed.revision, 901); assert.equal(executed.n, 5);
  assert.deepEqual(executed.hashHistory, ["fresh-history"]); record("warmup-no-engine-no-replies-and-fresh-formal-state-and-runtime");
  const control = { started: deferred(), gate: deferred() }, concurrent = await makeWorker(candidateSource, "AIWorkerWarmup.generated.mjs", control);
  const pendingWarm = concurrent.send(warm); await control.started.promise;
  const pendingCompute = concurrent.send(compute); control.gate.resolve(); await Promise.all([pendingWarm, pendingCompute]);
  assert.deepEqual(concurrent.messages.map(message => message.type), ["READY", "RESULT"]);
  assert.equal(concurrent.calls.filter(row => row.kind === "compute").length, 1);
  assert.equal(concurrent.calls.find(row => row.kind === "compute").revision, 901);
  record("COMPUTE-arriving-during-pending-prewarm-remains-independent");
  for (const control of [{ fail: true }, { mismatch: true }, { importFailure: "MultiplayerRuntime.js" }]) {
    const failed = await makeWorker(candidateSource, "AIWorkerWarmup.generated.mjs", control);
    await failed.send(warm); assert.deepEqual(failed.messages, [{ type: "WARMUP_FAILED" }]);
    assert.equal(failed.calls.some(row => ["construct", "restore", "compute"].includes(row.kind)), false);
  }
  record("all-prewarm-failures-use-only-WARMUP_FAILED-no-formal-request-message");
}

{
  const app = await readFile(new URL("./OnlineAppWarmup.production.js", import.meta.url), "utf8");
  const begin = app.indexOf("    const ensureAiWorker = () => {"), end = app.indexOf("    const scheduleAiMove =", begin);
  assert.ok(begin > 0 && end > begin);
  const body = app.slice(begin, end).replaceAll("import.meta.url", '"file:///web/OnlineApp.js"');
  const events = [], env = vm.createContext({ URL,
    Worker: class { terminate() { events.push("worker-terminated"); } },
    aiWorker: null, activeAiRequest: null, activeAiRequestId: null, aiScheduleId: 123, aiTimeoutId: null,
    aiThinking: { value: true }, aiLoading: { value: false }, aiDuelPaused: { value: false },
    multiplayerWarmup: { hasRequested: () => true }, canRunLocalAI: () => true,
    gameState: { value: { currentPlayer: "BLACK" } }, language: { value: "zh" }, uiStyle: { value: "default" },
    terminateAiWorker: () => events.push("formal-termination"), saveLocalMatch: () => events.push("save"),
    showLocalGameNotice: () => events.push("notice"), formatAppPlayerName: value => value,
    getAppTexts: () => ({ localAiFailure: () => "formal-error" }), console: { error() {} },
  });
  vm.runInContext(`${body}\n globalThis.makeWorker=ensureAiWorker;`, env);
  let worker = env.makeWorker(); worker.onmessage({ data: { type: "WARMUP_FAILED" } });
  assert.equal(env.aiWorker, null); assert.equal(env.aiScheduleId, 123); assert.equal(env.aiThinking.value, true);
  assert.deepEqual(events, ["worker-terminated"]); record("prewarm-failure-drops-idle-worker-without-cancelling-queued-COMPUTE");
  worker = env.makeWorker(); env.activeAiRequest = { requestId: 7 }; env.activeAiRequestId = 7;
  worker.onmessage({ data: { type: "WARMUP_FAILED" } });
  assert.equal(env.aiWorker, worker); assert.equal(env.activeAiRequestId, 7); assert.equal(events.length, 1);
  record("late-prewarm-failure-cannot-touch-live-formal-request");
  worker.onerror({ message: "actual worker failure" });
  assert.deepEqual(events.slice(1), ["formal-termination", "save", "notice"]); assert.equal(env.aiDuelPaused.value, true);
  record("active-worker-error-keeps-original-visible-failure-path");
  env.activeAiRequest = null; env.activeAiRequestId = null; env.aiDuelPaused.value = false; events.length = 0;
  worker.onerror({ message: "idle worker failure" });
  assert.deepEqual(events, ["worker-terminated"]); assert.equal(env.aiDuelPaused.value, false); assert.equal(env.aiScheduleId, 123);
  worker = env.makeWorker(); env.multiplayerWarmup.hasRequested = () => false; events.length = 0;
  worker.onerror({ message: "non-prewarmed worker failure" });
  assert.deepEqual(events, ["formal-termination", "save", "notice"]);
  record("idle-native-prewarm-error-silent-non-prewarmed-behavior-unchanged");
}
const endSourceHashes = await hashes(); assert.deepEqual(endSourceHashes, sourceHashes);
const report = { schema: manifest.schema, status: "PASS_RESOURCE_ONLY_WARMUP_MOCK_AND_VM_CONTRACT", sourceHashes, endSourceHashes,
  cases, command: [process.execPath, ...process.execArgv, ...process.argv.slice(1)],
  limits: ["Mock/VM correctness only; actual asset-promise sharing and real Worker replay need separate validation", "No browser or latency claim", "Production not modified"] };
await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, cases: cases.length }));
