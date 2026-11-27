// Fast differential message-contract test with explicit VM stub providers.
// This does not execute the rule engine, models, browser or actual Worker.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const originalURL = new URL("../../web前端/AIWorker.js", import.meta.url);
const candidateURL = new URL("./AIWorkerLazy.generated.mjs", import.meta.url);
const original = await readFile(originalURL, "utf8"), candidate = await readFile(candidateURL, "utf8");
assert.equal(sha(original), "06ea847818f03d1f06368000a7f4f63bdde9179d075977e519fcc72244356926");
assert.equal(sha(candidate), "5cbc08d6fbc9db8f0ac847f0ec31f05e7eb04730f5fb6775eea0df5977ffe9ca");
const fixtures = [];
const strategies = ["greedy", "minimax", "mcts", "neural-puct", "model-free", "multiplayer", "three-player", "hex-player"];
function request(strategy) {
  const players = strategy === "hex-player" ? 4 : strategy === "multiplayer" || strategy === "three-player" ? 3 : 2;
  return { type: "COMPUTE", requestId: 83, strategy, modelId: `${strategy}-test`, aiPlayer: "BLACK", depth: 2, topN: 2,
    simulations: 3, rolloutDepth: 5, seed: 17, cPuct: 1.8,
    serializedState: { gridSize: 5, playerCount: players, boardShape: players >= 4 ? "hexagon" : "triangle",
      startPlayer: "BLACK", initialPositions: [[0, 0], [4, 0]], rulesVersion: "territory-v2",
      gridEntries: [["0,0", "BLACK"]], edges: { BLACK: [[0, 1]] }, historyHashes: ["history-a", "history-b"],
      resignedPlayers: ["PURPLE"], consecutiveSkips: 1, currentPlayer: "BLACK", gameOver: false, turnCount: 8, positionRevision: 9 } };
}
for (const strategy of strategies) {
  fixtures.push({ name: `success-${strategy}`, request: request(strategy) });
  fixtures.push({ name: `compute-error-${strategy}`, request: request(strategy), throwAt: "compute" });
}
for (const strategy of strategies.slice(3)) fixtures.push({ name: `load-error-${strategy}`, request: request(strategy), throwAt: "load" });
for (const strategy of ["neural-puct", "model-free", "three-player", "hex-player"]) {
  const input = request(strategy); input.serializedState.boardShape = "square";
  fixtures.push({ name: `unsupported-shape-${strategy}`, request: input });
}
const defaults = request("minimax");
for (const name of ["strategy", "requestId", "depth", "topN"]) delete defaults[name];
delete defaults.serializedState.positionRevision; delete defaults.serializedState.resignedPlayers;
fixtures.push({ name: "default-fields", request: defaults });
fixtures.push({ name: "ignored-message", request: { type: "CANCEL", requestId: 14 } });
fixtures.push({ name: "unknown-strategy", request: request("unknown") });
fixtures.push({ name: "malformed-state", request: { type: "COMPUTE", requestId: 92 } });
fixtures.push({ name: "constructor-error", request: request("multiplayer"), throwAt: "construct" });
fixtures.push({ name: "restore-error", request: request("multiplayer"), throwAt: "restore" });
fixtures.push({ name: "model-identity-error", request: request("multiplayer"), mismatch: true });

async function execute(source, identifier, scenario) {
  const messages = [], calls = [], imports = [], modules = new Map();
  const context = vm.createContext({ __scenario: structuredClone(scenario),
    __record: value => calls.push(structuredClone(value)), self: { postMessage: value => messages.push(structuredClone(value)) } });
  const makeExports = vm.runInContext(`(moduleName) => {
    const mark = (name, value) => __record({ name, value });
    const fail = where => { if (__scenario.throwAt === where) throw new Error('Injected ' + where + ' error'); };
    const ai = name => class {
      constructor(...args) { this.name=name; mark('AI:' + name,args); this.lastSearch={algorithm:name,nodes:4}; }
      getTopMoves(engine, player, count) { mark('compute',{name:this.name,player,count,revision:engine.positionRevision}); fail('compute');
        return [{point:[2,3],score:7,prior:1,visits:4}]; }
    };
    const load = async (name, id) => { mark('load',{name,id}); fail('load');
      return {spec:{id,seed:19,trained_board_sizes:[5],evidence_tier:'fixture',compatibility:'fixture',checkpoint:'fixture'}}; };
    const runtime = name => async (id, engine) => { const model=await load(name,id);
      return {ai:new (ai(name))(model),modelInfo:{id:__scenario.mismatch?'incorrect':id,players:engine.playerCount}}; };
    if(moduleName==='GameEngine.js') return {GameEngine:class {
      constructor(options) { mark('construct',options); fail('construct'); Object.assign(this,options);
        this.activePlayers=['BLACK','WHITE','PURPLE','BLUE','GREEN','ORANGE'].slice(0,options.playerCount); this.cachedTerritories={BLACK:{area:2}}; }
    }};
    if(moduleName==='AIStateProtocol.js') return {deserializeEngineEdges:(state,players)=>{mark('edges',players);return state.edges;}};
    if(moduleName==='AIEngine.js') return {GreedyAI:ai('greedy'),MCTSAI:ai('mcts'),MinimaxAI:ai('minimax'),restoreState:(engine,state)=>{
      mark('restore',{...state,grid:[...state.grid],historyHashes:[...state.historyHashes],resignedPlayers:[...state.resignedPlayers]});
      fail('restore');Object.assign(engine,state);
    }};
    if(moduleName==='ResearchAI.js') return {loadResearchModel:id=>load('neural-puct',id),NeuralPUCTAI:ai('neural-puct')};
    if(moduleName==='ModelFreeAI.js') return {loadModelFreeModel:id=>load('model-free',id),ModelFreeAI:ai('model-free')};
    if(moduleName==='MultiplayerRuntime.js') return {loadMultiplayerRuntime:runtime('multiplayer')};
    if(moduleName==='ThreePlayerRuntime.js') return {loadThreePlayerRuntime:runtime('three-player')};
    if(moduleName==='HexPlayerRuntime.js') return {loadHexPlayerRuntime:runtime('hex-player')};
    throw new Error('Unexpected stub provider '+moduleName);
  }`, context);
  async function load(specifier, referencing, phase) {
    const url = new URL(specifier, referencing.identifier), filename = url.pathname.split("/").at(-1);
    imports.push({ phase, url: url.href, filename });
    if (scenario.importFailure === filename) throw vm.runInContext(`new Error(${JSON.stringify(`Injected import ${filename}`)})`, context);
    if (!modules.has(url.href)) {
      const exports = makeExports(filename);
      const child = new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
      }, { context, identifier: url.href });
      modules.set(url.href, child); await child.link(() => { throw new Error("Unexpected stub dependency"); });
      await child.evaluate();
    }
    return modules.get(url.href);
  }
  const worker = new vm.SourceTextModule(source, { context, identifier: identifier.href,
    importModuleDynamically: (specifier, referencing) => load(specifier, referencing, "dynamic") });
  try { await worker.link((specifier, referencing) => load(specifier, referencing, "static")); await worker.evaluate(); }
  catch (error) { return { bootError: String(error), messages, calls, imports }; }
  await context.self.onmessage({ data: structuredClone(scenario.request) });
  return { bootError: null, messages, calls, imports };
}

const rows = [];
for (const fixture of fixtures) {
  const expected = await execute(original, originalURL, fixture), actual = await execute(candidate, candidateURL, fixture);
  assert.equal(actual.bootError, expected.bootError, fixture.name);
  assert.deepEqual(actual.messages, expected.messages, `${fixture.name}: exact READY/RESULT/ERROR payload and sequence`);
  assert.deepEqual(actual.calls, expected.calls, `${fixture.name}: exact constructor, restore, model and inference calls`);
  assert.equal(actual.imports.filter(row => row.phase === "static").length, 3);
  assert.equal(expected.imports.filter(row => row.phase === "static").length, 8);
  const dynamic = actual.imports.filter(row => row.phase === "dynamic");
  assert.ok(dynamic.length <= 1, "Only the selected strategy may load a runtime");
  rows.push({ name: fixture.name, exactMessagesAndCalls: true, replies: actual.messages.map(row => row.type),
    deferredDirectImports: 5, dynamicDirectImports: dynamic.map(row => row.filename) });
}

// Loading failures intentionally move from whole-Worker bootstrap failure to
// request-scoped ERROR. An unrelated model failure no longer breaks greedy.
const importFailures = [];
for (const [strategy, file] of [["neural-puct", "ResearchAI.js"], ["model-free", "ModelFreeAI.js"],
  ["multiplayer", "MultiplayerRuntime.js"], ["three-player", "ThreePlayerRuntime.js"], ["hex-player", "HexPlayerRuntime.js"]]) {
  const broken = { request: request(strategy), importFailure: file };
  const old = await execute(original, originalURL, broken), selected = await execute(candidate, candidateURL, broken);
  assert.ok(old.bootError); assert.equal(selected.bootError, null);
  assert.equal(selected.messages.length, 1); assert.equal(selected.messages[0].type, "ERROR");
  assert.equal(selected.messages[0].requestId, broken.request.requestId);
  assert.equal(selected.messages[0].positionRevision, broken.request.serializedState.positionRevision);
  assert.equal(selected.messages[0].rulesVersion, broken.request.serializedState.rulesVersion);
  assert.equal(selected.messages[0].currentPlayer, broken.request.serializedState.currentPlayer);
  const unrelated = await execute(candidate, candidateURL, { request: request("greedy"), importFailure: file });
  assert.equal(unrelated.bootError, null); assert.equal(unrelated.messages[0].type, "RESULT");
  importFailures.push({ file, originalBootstrapFailure: true, selectedRequestScopedError: true, unrelatedGreedyUnaffected: true });
}
assert.equal(sha(await readFile(originalURL)), sha(original));
assert.equal(sha(await readFile(candidateURL)), sha(candidate));
const report = { status: "PASS_LAZY_WORKER_VM_CONTRACT", originalSha256: sha(original), candidateSha256: sha(candidate), rows, importFailures,
  command: [process.execPath, ...process.execArgv, ...process.argv.slice(1)],
  limits: ["VM stub-provider differential test only; no actual rule/model/Worker/browser or timing acceptance",
    "Preserves existing full module URLs; does not unify GameEngine class/prototype identity",
    "Import failures deliberately become request-scoped ERROR; original search/model errors retain exact payloads",
    "Direct import counts do not measure transitive module graph or downloaded byte savings"] };
assert.ok(process.argv[2], "Choose a new receipt path");
await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, cases: rows.length, importFaults: importFailures.length }));
