import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import { performance } from "node:perf_hooks";
import { GameEngine, resolveInitialPositions } from "../GameEngine.js";
import { saveState, restoreState } from "../AIEngine.js";
import { serializeEngineState } from "../AIStateProtocol.js";
import { localPlayerProfile } from "../LocalAIModes.js";
import { HEX_SEARCH_MODEL_ID, HEX_SEARCH_MODEL_SHA256 } from "../HexSearchOptions.js";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const asset = await readFile(new URL("../assets/research-ai/hex-player-search-v5.json", import.meta.url));
const candidate = await readFile(new URL("../../tools/configs/hex-search-v5-candidate.json", import.meta.url));
assert.ok(asset.equals(candidate), "Local explicit asset must preserve the frozen candidate bytes");
assert.equal(hash(asset), HEX_SEARCH_MODEL_SHA256);
const sourceHashes = {};
for (const name of ["AIWorker.js", "AIStateProtocol.js", "GameEngine.js", "AIEngine.js", "HexPlayerAI.js", "HexFastSearchAI.js", "HexPlayerRuntime.js", "HexSearchOptions.js", "LocalAIModes.js"]) {
  sourceHashes[name] = hash(await readFile(new URL(`../${name}`, import.meta.url)));
}
// The optional campaign manifest proves byte identity, stronger than a small
// default-position behavioral sample. It does not establish custom-start skill.
let frozenRuleCompatibility = { status: "NOT_CHECKED", reason: "Pass --source-manifest PATH to bind the evaluated rules" };
const manifestIndex = process.argv.indexOf("--source-manifest");
const compatibilityIndex = process.argv.indexOf("--rule-compatibility");
assert.ok(manifestIndex === -1 || compatibilityIndex === -1, "Use one source compatibility evidence path");
if (manifestIndex !== -1) {
  const manifestBytes = await readFile(process.argv[manifestIndex + 1]), manifest = JSON.parse(manifestBytes);
  assert.equal(manifest.candidateSha256, HEX_SEARCH_MODEL_SHA256);
  for (const name of ["GameEngine.js", "AIEngine.js", "HexPlayerAI.js"]) assert.equal(sourceHashes[name], manifest.sources[name], `${name} changed since evaluation`);
  assert.equal(sourceHashes["HexFastSearchAI.js"], manifest.sources["HexSearchAI.js"]);
  frozenRuleCompatibility = { status: "PASS_BYTE_IDENTICAL_EVALUATED_SOURCES", manifestSha256: hash(manifestBytes),
    scope: "Default opening evaluation uses these exact sources; custom starts remain outside strength evidence" };
}
if (compatibilityIndex !== -1) {
  const bytes = await readFile(process.argv[compatibilityIndex + 1]);
  const hashIndex = process.argv.indexOf("--rule-compatibility-sha256");
  assert.ok(hashIndex !== -1, "A referenced rule-compatibility proof needs its recorded SHA256");
  assert.equal(hash(bytes), process.argv[hashIndex + 1]);
  const proof = JSON.parse(bytes);
  assert.equal(proof.schema, "lifeline-hex-v5-default-shape-compatibility-v1");
  assert.equal(proof.status, "PASS_SIX_CELL_REPLAY_SAMPLE"); assert.equal(proof.completedGames, 6);
  assert.equal(proof.candidateSha256, HEX_SEARCH_MODEL_SHA256); assert.deepEqual(proof.driftedFiles, []);
  for (const [name, digest] of Object.entries(proof.currentHashes)) assert.equal(sourceHashes[name], digest, `${name} drifted after compatibility sample`);
  frozenRuleCompatibility = { status: "REFERENCED_SIX_CELL_RULE_COMPATIBILITY_SAMPLE", receiptSha256: hash(bytes),
    checkedActions: proof.checkedActions, completedGames: proof.completedGames, scope: proof.scope };
}
const worker = new Worker(new URL("./fixtures/hex-v5-worker-adapter.mjs", import.meta.url));
function receive() {
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); worker.off("message", message); worker.off("error", error); worker.off("exit", exit); };
    const message = value => { cleanup(); resolve(value); };
    const error = value => { cleanup(); reject(value); };
    const exit = code => { cleanup(); reject(new Error(`Worker exited before response (${code})`)); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("Worker response exceeded 10 seconds")); }, 10000);
    worker.once("message", message); worker.once("error", error); worker.once("exit", exit);
  });
}
async function send(data) { const result = receive(); worker.postMessage(data); return result; }
function position(size, count, plies = 12, initialPositions) {
  const e = new GameEngine({ gridSize: size, playerCount: count, rulesVersion: "territory-v2",
    startPlayer: ["BLACK", "WHITE", "PURPLE", "GREEN", "ORANGE", "CYAN"][count - 1], initialPositions });
  e._isReplayingBatch = true;
  for (let i = 0; i < plies && !e.gameOver; i++) {
    const legal = e.getLegalMoves();
    assert.equal((legal.length ? e.playMove(legal[(i * 7 + 3) % legal.length].point) : e.skipTurn()).success, true);
  }
  e._isReplayingBatch = false; return e;
}
const rows = [], started = performance.now(); let sequence = 0;
async function compute(engine, modelId = HEX_SEARCH_MODEL_ID, overrides = {}) {
  const saved = structuredClone(saveState(engine)), wire = serializeEngineState(engine), wireBefore = structuredClone(wire);
  const keys = Object.keys(engine), flag = engine._isReplayingBatch, requestId = `hex-v5-worker-${++sequence}`;
  const request = { type: "COMPUTE", strategy: "hex-player", modelId, requestId, serializedState: wire,
    aiPlayer: engine.currentPlayer, topN: Infinity, ...overrides };
  const t = performance.now(), reply = await send(request), ms = performance.now() - t;
  assert.deepEqual(saveState(engine), saved); assert.deepEqual(wire, wireBefore);
  assert.deepEqual(Object.keys(engine), keys); assert.equal(engine._isReplayingBatch, flag);
  assert.equal(reply.requestId, requestId); assert.equal(reply.positionRevision, wire.positionRevision);
  assert.equal(reply.rulesVersion, wire.rulesVersion); assert.equal(reply.currentPlayer, wire.currentPlayer);
  if (reply.type === "RESULT") {
    assert.equal(reply.strategy, "hex-player");
    assert.equal(reply.modelInfo.id, request.modelId ?? "hex-player-policy-v1");
    const legal = new Set(engine.getLegalMoves().map(move => move.point.toString()));
    assert.ok(reply.moves.every(move => legal.has(move.point.toString())));
    assert.ok(reply.moves.every(move => Number.isFinite(move.score) && Number.isFinite(move.prior)));
    assert.ok(!reply.moves.length || Math.abs(reply.moves.reduce((sum, move) => sum + move.prior, 0) - 1) < 1e-12);
  }
  rows.push({ count: engine.playerCount, size: engine.gridSize, boardShape: engine.boardShape, requestedModel: request.modelId ?? "default-v1",
    customStart: engine.hasCustomInitialPositions, type: reply.type, moves: reply.moves?.length ?? null, ms: Number(ms.toFixed(3)) });
  return reply;
}
try {
  assert.equal((await receive()).fixtureControl, "ready");
  const first = position(5, 4);
  const corrupt = await compute(first); assert.equal(corrupt.type, "ERROR"); assert.match(corrupt.message, /完整性校验失败/);
  await send({ fixtureControl: "valid-assets" });
  for (const size of [5, 7]) for (const count of [4, 5, 6]) {
    const engine = position(size, count), result = await compute(engine);
    assert.equal(Object.hasOwn(serializeEngineState(engine), "initialPositions"), false, "Default roots retain the evaluated wire configuration");
    assert.equal(result.type, "RESULT", result.message); assert.ok(result.moves.length);
    assert.equal(result.modelInfo.candidateSha256, HEX_SEARCH_MODEL_SHA256);
    assert.equal(result.modelInfo.evidenceTier, "unpromoted-search-candidate");
    assert.deepEqual(result.modelInfo.runtimeBoardSizes, [5, 7]); assert.deepEqual(result.modelInfo.playerCounts, [4, 5, 6]);
    assert.equal(result.modelInfo.inheritedModelId, "hex-player-policy-v1"); assert.equal(result.modelInfo.newGradientUpdates, 0);
    const baseline = await compute(engine, "hex-player-policy-v1"); assert.equal(baseline.type, "RESULT", baseline.message);
  }
  const byDefault = await compute(first, HEX_SEARCH_MODEL_ID, { modelId: undefined });
  assert.equal(byDefault.type, "RESULT"); assert.equal(byDefault.modelInfo.id, "hex-player-policy-v1");
  for (const size of [5, 6, 7, 9, 15]) for (const count of [4, 5, 6]) {
    assert.deepEqual(localPlayerProfile({ choice: "hex-player" }, count, size), { strategy: "hex-player", modelId: "hex-player-policy-v1" });
  }
  for (const id of ["missing", "hex-player-search-v4"]) assert.equal((await compute(first, id)).type, "ERROR");
  for (const count of [4, 5, 6]) for (const id of [HEX_SEARCH_MODEL_ID, "hex-player-policy-v1"]) {
    const triangle = new GameEngine({ gridSize: 5, playerCount: count, boardShape: "triangle", rulesVersion: "territory-v2" });
    const rejection = await compute(triangle, id);
    assert.equal(rejection.type, "ERROR"); assert.match(rejection.message, /棋盘形状|六边形棋盘/);
  }
  for (const config of [{ gridSize: 6, playerCount: 4, rulesVersion: "territory-v2" },
    { gridSize: 5, playerCount: 3, rulesVersion: "territory-v2" }, { gridSize: 5, playerCount: 4, rulesVersion: "territory-v1" }]) {
    assert.equal((await compute(new GameEngine(config))).type, "ERROR");
  }
  assert.equal((await compute(first, HEX_SEARCH_MODEL_ID, { aiPlayer: first.activePlayers.find(p => p !== first.currentPlayer) })).type, "ERROR");
  const resigned = position(5, 6); assert.equal(resigned.resignPlayer("PURPLE").success, true);
  assert.equal((await compute(resigned)).type, "RESULT");
  for (const count of [4, 6]) {
    const roots = structuredClone(resolveInitialPositions(5, count));
    [roots.BLACK, roots.WHITE] = [roots.WHITE, roots.BLACK];
    const custom = position(5, count, 4, roots);
    assert.deepEqual(serializeEngineState(custom).initialPositions, roots);
    assert.equal((await compute(custom)).type, "RESULT", "Custom transport remains functional, without a strength claim");
  }
  const terminal = position(5, 4, 0);
  for (const player of terminal.activePlayers.slice(0, -1)) assert.equal(terminal.resignPlayer(player).success, true);
  assert.equal(terminal.gameOver, true); assert.deepEqual((await compute(terminal)).moves, []);
  const blocked = position(5, 4, 0), before = saveState(blocked), prohibited = [];
  blocked._isReplayingBatch = true;
  for (const move of blocked.getLegalMoves()) {
    restoreState(blocked, before); blocked.cachedTerritories = structuredClone(before.cachedTerritories);
    assert.equal(blocked.playMove(move.point).success, true);
    prohibited.push(...[...blocked.historyHashes].filter(h => !before.historyHashes.has(h)));
  }
  restoreState(blocked, before); blocked.cachedTerritories = structuredClone(before.cachedTerritories); blocked._isReplayingBatch = false;
  for (const h of prohibited) blocked.historyHashes.add(h);
  assert.equal(blocked.gameOver, false); assert.equal(blocked.getLegalMoves().length, 0);
  assert.deepEqual((await compute(blocked)).moves, [], "Full Superko history must survive Worker transport");
  assert.equal((await send({ fixtureControl: "fetch-count" })).fetches, 3, "Bad hash retry plus cached v5/v1 loads only");
} finally { await worker.terminate(); }
const report = { status: "PASS_HEX_V5_EXPLICIT_WORKER_CONTRACT", elapsedMs: Math.round(performance.now() - started),
  modelId: HEX_SEARCH_MODEL_ID, candidateSha256: HEX_SEARCH_MODEL_SHA256, sourceHashes, frozenRuleCompatibility, rows,
  testSha256: hash(await readFile(new URL(import.meta.url))),
  adapterSha256: hash(await readFile(new URL("./fixtures/hex-v5-worker-adapter.mjs", import.meta.url))),
  command: [process.execPath, ...process.argv.slice(1)],
  scope: "Actual production handler in an isolated Node Worker thread with controlled local asset fetch; defaults unchanged; native browser and main UI acceptance remain separate; custom starts have functionality coverage only" };
const receiptIndex = process.argv.indexOf("--receipt");
if (receiptIndex !== -1) await writeFile(process.argv[receiptIndex + 1], `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
console.log(JSON.stringify(report, null, 2));
