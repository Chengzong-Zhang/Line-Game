import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import GameEngine from "../GameEngine.js";
import { GameEngine as SearchGameEngine } from "../GameEngine.js?v=20261029-topology-round5";
import { saveState, restoreState } from "../AIEngine.js";
import { randomInitialPositions } from "../StartingPoints.js";
import { potentialMoves, isolatedSearchEngine, MultiplayerMinimaxAI } from "../MultiplayerSearch.js";
import { encodeMultiplayerPosition, createMultiplayerModel } from "../MultiplayerModel.js";
import { createMediumRuntime } from "../MultiplayerRuntime.js";
import { loadThreePlayerRuntime } from "../ThreePlayerRuntime.js";
import { threePlayerModelIdForBoard } from "../ThreePlayerSearchOptions.js";

// Independent engineering audit: canonical getLegalMoves/transitions and a
// separate exhaustive reference. No games/strength promotion are claimed.
let randomState = 0x43102026;
const rng = () => ((randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const positionKey = (p) => p ? p.join(",") : "PASS";
const sourceFiles = ["../MultiplayerSearch.js", "../MultiplayerModel.js", "../MultiplayerRuntime.js", "./verify-multiplayer-independent-audit.mjs"];
const sourceHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async (file) => [file, createHash("sha256").update(await readFile(new URL(file, import.meta.url))).digest("hex")])));
let positions = 0, attacks = 0, histories = 0, resignations = 0, exhaustiveCases = 0, timeoutCases = 0, optimalPasses = 0, upperBounds = 0;
const samples = [];
for (const count of [3, 4, 5, 6]) for (const boardShape of ["triangle", "hexagon"]) for (const custom of [false, true]) {
  const config = { gridSize: 5, playerCount: count, boardShape, rulesVersion: "territory-v2" };
  if (custom) config.initialPositions = randomInitialPositions(5, count, rng, boardShape);
  const engine = new GameEngine(config); engine._isReplayingBatch = true;
  for (let ply = 0; ply < 10 && !engine.gameOver; ply++) {
    if (ply === 4 && count >= 4) { engine.resignPlayer(engine.activePlayers.at(-1)); resignations++; }
    if (engine.gameOver) break;
    const before = saveState(engine), legal = engine.getLegalMoves(), fast = isolatedSearchEngine(engine);
    assert.deepEqual(fast.getLegalMoves(), legal, `canonical legal mismatch ${JSON.stringify({ count, boardShape, custom, ply })}`);
    const potential = new Set(potentialMoves(engine).map(positionKey));
    for (const action of legal) assert.ok(potential.has(positionKey(action.point)));
    for (const player of engine.activePlayers) {
      assert.deepEqual(fast.getLegalMoves(player), engine.getLegalMoves(player), `non-current/resigned seat mismatch ${player}`);
    }
    assert.deepEqual(saveState(engine), before);
    if (ply === 3 && legal.length > 1) {
      const probe = isolatedSearchEngine(engine); probe.playMove(legal[0].point);
      const forbiddenHash = [...probe.historyHashes].find((hash) => !engine.historyHashes.has(hash));
      engine.historyHashes.add(forbiddenHash);
      assert.deepEqual(isolatedSearchEngine(engine).getLegalMoves(), engine.getLegalMoves());
      assert.ok(!isolatedSearchEngine(engine).getLegalMoves().some((m) => positionKey(m.point) === positionKey(legal[0].point)));
      histories++;
    }
    if (count === 3 && boardShape === "triangle" && [0, 2, 5, 7].includes(ply)) samples.push({ config, snapshot: saveState(engine), depth: 3 });
    if (count >= 4 && !custom && ply === 5) samples.push({ config, snapshot: saveState(engine), depth: 2 });
    const next = engine.getLegalMoves(), attack = next.find((m) => m.isAttack);
    const chosen = attack ?? next[Math.floor(rng() * next.length)];
    if (chosen?.isAttack) attacks++;
    if (chosen) assert.equal(engine.playMove(chosen.point).success, true); else engine.skipTurn();
    positions++;
  }
}

function canonicalUtility(engine, player) {
  if (engine.gameOver) {
    engine._updateTerritories();
    const remaining = engine.activePlayers.filter((p) => !engine.resignedPlayers.has(p));
    const max = Math.max(...remaining.map((p) => engine.cachedTerritories[p].area));
    const winners = remaining.filter((p) => engine.cachedTerritories[p].area === max);
    return winners.includes(player) ? 100000 / winners.length : -100000;
  }
  const strength = (p) => {
    const states = engine._getPlayerStates(p), friendly = new Set([states.node, states.line]);
    const queue = engine.validPositions.filter((point) => friendly.has(engine._getState(point)));
    const seen = new Set(queue.map(positionKey));
    const coverage = queue.length, nodes = queue.filter((point) => engine._getState(point) === states.node).length;
    for (let i = 0; i < queue.length; i++) for (const next of engine.getAdjacentPositions(queue[i])) {
      if (!seen.has(positionKey(next)) && (engine._getState(next) === 0 || friendly.has(engine._getState(next)))) {
        seen.add(positionKey(next)); queue.push(next);
      }
    }
    return 15 * nodes + 8 * coverage + 20 * seen.size;
  };
  return (strength(player) - Math.max(0, ...engine.activePlayers.filter((p) => p !== player && !engine.resignedPlayers.has(p)).map(strength))) / engine.validPositions.length;
}
function canonicalScores(engine, player, depth, priors, priorWeight = 0) {
  const visit = (remaining) => {
    if (remaining === 0 || engine.gameOver) return canonicalUtility(engine, player);
    const snapshot = saveState(engine), actor = engine.currentPlayer, legal = engine.getLegalMoves();
    const values = [];
    try {
      for (const action of [...legal, { point: null }]) {
        restoreState(engine, snapshot);
        assert.equal((action.point ? engine.playMove(action.point) : engine.skipTurn()).success, true);
        values.push(visit(remaining - 1));
      }
    } finally { restoreState(engine, snapshot); }
    return actor === player ? Math.max(...values) : Math.min(...values);
  };
  const snapshot = saveState(engine), scores = [];
  try {
    for (const action of [...engine.getLegalMoves(), { point: null }]) {
      restoreState(engine, snapshot); assert.equal((action.point ? engine.playMove(action.point) : engine.skipTurn()).success, true);
      scores.push({ point: action.point, score: visit(depth - 1) + priorWeight * (priors?.get(positionKey(action.point)) ?? 0) });
    }
  } finally { restoreState(engine, snapshot); }
  return scores;
}
for (const sample of samples) {
  const engine = new GameEngine(sample.config); restoreState(engine, sample.snapshot); engine._isReplayingBatch = true;
  if (engine.gameOver || !engine.getLegalMoves().length) continue;
  const snapshot = saveState(engine), priors = new Map(engine.getLegalMoves().map((m) => [positionKey(m.point), rng()]));
  for (const priorWeight of [0, 3]) {
    const reference = canonicalScores(engine, engine.currentPlayer, sample.depth, priors, priorWeight);
    const max = Math.max(...reference.map((m) => m.score));
    const search = new MultiplayerMinimaxAI({ depth: sample.depth, timeMs: 30000, rootPrior: priors, priorWeight });
    const moves = search.getTopMoves(engine, engine.currentPlayer, 1000);
    assert.equal(search.lastSearch.completedDepth, sample.depth);
    assert.ok(Math.abs(moves[0].score - max) < 1e-10, "root shared window must retain an optimal exact score");
    assert.ok(reference.some((m) => positionKey(m.point) === positionKey(moves[0].point) && Math.abs(m.score - max) < 1e-10));
    assert.equal(moves[0].scoreBound, "exact");
    optimalPasses += Number(moves[0].point === null);
    const byPoint = new Map(reference.map((m) => [positionKey(m.point), m.score]));
    for (const move of moves) {
      const exact = byPoint.get(positionKey(move.point));
      if (move.scoreBound === "upper") { assert.ok(move.score + 1e-10 >= exact); upperBounds++; }
      else assert.ok(Math.abs(move.score - exact) < 1e-10);
    }
    assert.deepEqual(saveState(engine), snapshot); exhaustiveCases++;
  }
  const referenceByDepth = new Map(Array.from({ length: sample.depth }, (_, i) => i + 1).map((depth) => {
    const ai = new MultiplayerMinimaxAI({ depth, timeMs: 30000 });
    return [depth, ai.getTopMoves(engine, engine.currentPlayer, 1000)];
  }));
  for (const nodeBudget of [0, 1, 2, 5, 10, 20]) {
    const ai = new MultiplayerMinimaxAI({ depth: sample.depth, timeMs: 30000, nodeBudget });
    const moves = ai.getTopMoves(engine, engine.currentPlayer, 1000);
    if (ai.lastSearch.completedDepth > 0) assert.deepEqual(moves, referenceByDepth.get(ai.lastSearch.completedDepth), "partial next iteration must never replace the complete previous one");
    else assert.ok(moves.every((m) => m.point === null ? m.type === "pass" : engine._evaluateMove(m.point).legal));
    assert.deepEqual(saveState(engine), snapshot); timeoutCases++;
  }
}

const exceptionSource = new GameEngine({ gridSize: 5, playerCount: 3, rulesVersion: "territory-v2" });
const exceptionBefore = saveState(exceptionSource), originalPlay = SearchGameEngine.prototype.playMove;
SearchGameEngine.prototype.playMove = function(point) { originalPlay.call(this, point); throw new Error("injected isolated transition failure"); };
try { assert.throws(() => new MultiplayerMinimaxAI({ depth: 2 }).getTopMoves(exceptionSource), /injected isolated/); }
finally { SearchGameEngine.prototype.playMove = originalPlay; }
assert.deepEqual(saveState(exceptionSource), exceptionBefore, "an exception after a speculative transition must preserve all caller rule/cache state");

// Two preceding skips make a third voluntary skip a canonical terminal draw.
// A one-ply search must see that action even when legal placements still exist.
const passSource = new GameEngine({ gridSize: 9, playerCount: 3, rulesVersion: "territory-v2" });
passSource.skipTurn(); passSource.skipTurn();
assert.equal(passSource.gameOver, false); assert.ok(passSource.getLegalMoves().length);
const passBefore = saveState(passSource), passAI = new MultiplayerMinimaxAI({ depth: 1, timeMs: 30000 });
const passMove = passAI.getTopMoves(passSource)[0];
assert.equal(passMove.type, "pass"); assert.equal(passMove.point, null); assert.equal(passMove.score, 100000 / 3);
assert.deepEqual(saveState(passSource), passBefore); optimalPasses++;

// Reassign opponent colours, homes and edges together: the network's pooled
// opponent features/relations must be invariant even for seats beyond WHITE.
const manifest = JSON.parse(await readFile(new URL("../assets/research-ai/transfer-v1/manifest.json", import.meta.url)));
const spec = manifest.models.find((m) => m.model_kind === "topology_gnn");
const bytes = await readFile(new URL(`../assets/research-ai/${spec.asset}`, import.meta.url));
const model = createMultiplayerModel(spec, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
let opponentChecks = 0;
for (const count of [3, 4, 5, 6]) {
  const engine = new GameEngine({ gridSize: 5, playerCount: count, rulesVersion: "territory-v2" }); engine._isReplayingBatch = true;
  for (let ply = 0; ply < count * 2 && !engine.gameOver; ply++) {
    const legal = engine.getLegalMoves(); if (legal.length) engine.playMove(legal[Math.floor(rng() * legal.length)].point); else engine.skipTurn();
  }
  if (engine.gameOver) continue;
  const encoded = encodeMultiplayerPosition(engine), before = saveState(engine), output = model.evaluate(engine);
  const opponents = engine.activePlayers.filter((p) => p !== engine.currentPlayer);
  const mapping = new Map(opponents.map((p, i) => [p, opponents[(i + 1) % opponents.length]]));
  const permutation = new GameEngine({ gridSize: 5, playerCount: count, rulesVersion: "territory-v2" }); restoreState(permutation, before);
  permutation.initialPositions = { ...engine.initialPositions };
  for (const [source, target] of mapping) {
    permutation.initialPositions[target] = engine.initialPositions[source];
    permutation.edges[target] = new Set(engine.edges[source]);
  }
  for (const [key, value] of engine.grid) for (const [source, target] of mapping) {
    const from = engine._getPlayerStates(source), to = engine._getPlayerStates(target);
    if (value === from.node) permutation.grid.set(key, to.node);
    if (value === from.line) permutation.grid.set(key, to.line);
  }
  assert.deepEqual(encodeMultiplayerPosition(permutation).features, encoded.features);
  assert.deepEqual(model.evaluate(permutation).pointScores, output.pointScores, "all opponent relation ownership permutations must preserve pooled inference");
  for (const opponent of opponents) for (const point of engine._getPlayerNodes(opponent)) {
    assert.equal(encoded.features[engine._keyToIdx.get(positionKey(point)) * 11 + 3], 1);
    opponentChecks++;
  }
  assert.deepEqual(saveState(engine), before);
}

const originalFetch = globalThis.fetch;
const mediumRows = [];
globalThis.fetch = async (url) => {
  const path = new URL(url); path.search = ""; const data = await readFile(path);
  return { ok: true, json: async () => JSON.parse(data), arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
};
try {
  for (const gridSize of [5, 7, 9]) {
    const engine = new GameEngine({ gridSize, playerCount: 3, rulesVersion: "territory-v2" }); engine._isReplayingBatch = true;
    for (let ply = 0; ply < 6 && !engine.gameOver; ply++) {
      const legal = engine.getLegalMoves(); if (legal.length) engine.playMove(legal[Math.floor(rng() * legal.length)].point); else engine.skipTurn();
    }
    if (engine.gameOver) continue;
    const before = saveState(engine), original = await loadThreePlayerRuntime(threePlayerModelIdForBoard(gridSize), engine), fast = await createMediumRuntime(engine);
    const started = performance.now(), originalMoves = original.ai.getTopMoves(engine, engine.currentPlayer, 1000), oldMs = performance.now() - started;
    const newStart = performance.now(), newMoves = fast.ai.getTopMoves(engine, engine.currentPlayer, 1000), newMs = performance.now() - newStart;
    assert.deepEqual(newMoves, originalMoves, "medium v4 must retain every root score, leaf, prior, move and ordering");
    assert.deepEqual(saveState(engine), before); mediumRows.push({ gridSize, oldMs, newMs, moves: newMoves.length });
  }
} finally { globalThis.fetch = originalFetch; }
for (const [file, hash] of Object.entries(sourceHashes)) assert.equal(createHash("sha256").update(await readFile(new URL(file, import.meta.url))).digest("hex"), hash, "reviewed source changed during the audit");
const receipt = { status: "PASS_MULTIPLAYER_INDEPENDENT_AUDIT", command: "node web/web前端/tests/verify-multiplayer-independent-audit.mjs", sourceHashes,
  positions, attacks, histories, resignations, exhaustiveCases, timeoutCases, optimalPasses, upperBounds, opponentChecks, exceptionIsolation: true, mediumRows,
  actionContract: "all legal placements plus voluntary PASS at every canonical search node",
  limitation: "small deterministic engineering fixtures; no general speed or playing-strength guarantee" };
if (process.argv[2]) await writeFile(process.argv[2], `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });
console.log(JSON.stringify(receipt, null, 2));
