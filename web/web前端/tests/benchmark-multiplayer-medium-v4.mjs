import assert from "node:assert/strict";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../GameEngine.js";
import { saveState } from "../AIEngine.js";
import { serializeEngineState } from "../AIStateProtocol.js";
import { loadMultiplayerRuntime } from "../MultiplayerRuntime.js";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const assetUrl = new URL("../assets/research-ai/three-player-search-v4-round12.json", import.meta.url);
const sources = ["GameEngine.js", "AIEngine.js", "AIStateProtocol.js", "ResearchAI.js", "MultiplayerSearch.js", "MultiplayerModel.js", "MultiplayerRuntime.js", "ThreePlayerRuntime.js", "ThreePlayerModels.js", "ThreePlayerAI.js", "ThreePlayerSearchAI.js", "ThreePlayerSearchOptions.js", "HexPlayerAI.js"];
const hashes = async () => ({...Object.fromEntries(await Promise.all(sources.map(async f => [f, sha(await readFile(new URL(`../${f}`, import.meta.url)))]))),
  "three-player-search-v4-round12.json": sha(await readFile(assetUrl)),
  "benchmark-multiplayer-medium-v4.mjs": sha(await readFile(fileURLToPath(import.meta.url)))});

if (!isMainThread) {
  try {
    assert.deepEqual(await hashes(), workerData.sourceHashes);
    globalThis.fetch = async input => {
      const url = new URL(input);
      assert.equal(url.protocol, "file:");
      assert.equal(fileURLToPath(url), fileURLToPath(assetUrl), "Only the pinned v4 asset may be loaded");
      const bytes = await readFile(url);
      assert.equal(sha(bytes), workerData.sourceHashes["three-player-search-v4-round12.json"]);
      return new Response(bytes, {status: 200});
    };
    const engine = new GameEngine({...workerData.fixture.settings, deferTerritoryUpdates: true});
    engine._isReplayingBatch = true;
    for (const point of workerData.fixture.actions) assert.equal((point === null ? engine.skipTurn() : engine.playMove(point)).success, true);
    assert.equal(engine.gameOver, false);
    const {ai, modelInfo} = await loadMultiplayerRuntime("multiplayer-medium-v1", engine);
    assert.equal(modelInfo.lineage, "three-player-search-v4-round12");
    const before = saveState(engine), serialized = serializeEngineState(engine);
    parentPort.postMessage({status: "READY"});
    const start = performance.now(), moves = ai.getTopMoves(engine, engine.currentPlayer, 1), elapsedMs = performance.now() - start;
    assert.deepEqual(saveState(engine), before);
    assert.deepEqual(serializeEngineState(engine), serialized);
    assert(moves.length > 0);
    const move = moves[0];
    assert.equal((move.point === null && move.type === "pass" ? engine.skipTurn() : engine.playMove(move.point)).success, true);
    parentPort.postMessage({status: "COMPLETE", elapsedMs, legal: true, sourceUnchanged: true, modelId: modelInfo.lineage,
      chosen: move.point, search: ai.lastSearch});
  } catch (error) { parentPort.postMessage({status: "ERROR", error: error.stack}); }
} else {
  const sourceHashes = await hashes(), fixtures = [];
  for (const gridSize of [7, 9]) {
    let seed = 20261022 + gridSize;
    const settings = {gridSize, playerCount: 3, rulesVersion: "territory-v2"};
    const engine = new GameEngine({...settings, deferTerritoryUpdates: true});
    engine._isReplayingBatch = true;
    const actions = [], prefixes = [];
    for (let step = 0; step < 96 && !engine.gameOver; step++) {
      const legal = engine.getLegalMoves();
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const point = legal.length ? legal[seed % legal.length].point : null;
      assert.equal((point === null ? engine.skipTurn() : engine.playMove(point)).success, true);
      actions.push(point);
      if (!engine.gameOver) prefixes.push([...actions]);
    }
    assert(prefixes.length >= 3);
    for (const [phase, fraction] of [["middle", 1 / 3], ["late", 2 / 3], ["last-nonterminal", 1]]) {
      const prefix = prefixes[Math.max(0, Math.ceil(prefixes.length * fraction) - 1)];
      fixtures.push({id: `p3-s${gridSize}-${phase}`, settings, actions: prefix,
        generatingGameActions: actions.length, generatingGameTerminal: engine.gameOver});
    }
  }
  const local = new URL("../../../local_artifacts/multiplayer-20261022/medium-v4-stress/", import.meta.url);
  await mkdir(local, {recursive: true});
  await writeFile(new URL("fixtures.json", local), JSON.stringify(fixtures) + "\n");
  const rows = [];
  for (const fixture of fixtures) {
    const result = await new Promise(resolve => {
      const worker = new Worker(new URL(import.meta.url), {workerData: {fixture, sourceHashes}});
      let done = false, timer;
      const finish = async result => {
        if (done) return;
        done = true; clearTimeout(timer);
        await worker.terminate(); resolve(result);
      };
      timer = setTimeout(() => finish({status: "PREPARATION_TIMEOUT", timeoutMs: 10000}), 10000);
      worker.on("message", message => {
        if (message.status === "READY") {
          clearTimeout(timer); timer = setTimeout(() => finish({status: "DECISION_TIMEOUT", timeoutMs: 3000}), 3000);
        } else finish(message);
      });
      worker.on("error", error => finish({status: "ERROR", error: error.stack}));
      worker.on("exit", code => { if (!done) finish({status: "UNEXPECTED_EXIT", exitCode: code}); });
    });
    const row = {id: fixture.id, gridSize: fixture.settings.gridSize, actions: fixture.actions.length,
      generatingGameActions: fixture.generatingGameActions, generatingGameTerminal: fixture.generatingGameTerminal,
      fixture_sha256: sha(JSON.stringify(fixture)), ...result};
    if (result.status !== "COMPLETE" || result.elapsedMs >= 1000) row.reproduction = {settings: fixture.settings, actions: fixture.actions};
    rows.push(row); console.log(JSON.stringify(row));
  }
  assert.deepEqual(await hashes(), sourceHashes, "Source changed during stress check");
  const pass = rows.every(row => row.status === "COMPLETE" && row.elapsedMs < 1000 && row.legal && row.sourceUnchanged);
  const report = {status: pass ? "PASS-MEDIUM-V4-SIX-MID-LATE-POSITIONS" : "FAIL-MEDIUM-V4-LATENCY-OR-CORRECTNESS",
    command: "node web/web前端/tests/benchmark-multiplayer-medium-v4.mjs", sourceHashes, node: process.version,
    workerDecisionTimeoutMs: 3000, rows,
    boundaries: "Six deterministic canonical random prefixes on 3-player size 7/9, production medium v4. Decision time includes complete getTopMoves but excludes asset load and fixture replay; Node workers, not browser interaction or every position."};
  const out = new URL("../../../docs/verification/multiplayer-20261022/medium-v4-stress.json", import.meta.url);
  await mkdir(new URL(".", out), {recursive: true});
  await writeFile(out, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({status: report.status, cases: rows.length, maxMs: Math.max(...rows.filter(r => r.status === "COMPLETE").map(r => r.elapsedMs))}));
  if (!pass) process.exitCode = 1;
}
