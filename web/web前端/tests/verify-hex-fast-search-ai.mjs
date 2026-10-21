import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { GameEngine } from "../GameEngine.js";
import { saveState, restoreState, fastTerritoryBFS } from "../AIEngine.js";
import { HexPlayerAI, createHexPlayerModel } from "../HexPlayerAI.js";
import { HexFastSearchAI, HexSearchAI, evaluateHexFastLeafV5, chooseHexFastSearchLeafV5 } from "../HexFastSearchAI.js";
import { loadRuntime, newEngine, applyAction, readChecked, sha256, validateCandidateParent } from "../../tools/hex-v4-arena-lib.mjs";

const args = process.argv.slice(2);
const option = name => args.includes(name) ? args[args.indexOf(name) + 1] : null;
const arenaRoot = option("--arena-root"), receiptPath = option("--receipt");
const sourceURL = new URL("../HexFastSearchAI.js", import.meta.url);
const candidateURL = new URL("../../tools/configs/hex-search-v5-candidate.json", import.meta.url);
const candidateBytes = await readFile(candidateURL), payload = JSON.parse(candidateBytes);
const v4 = JSON.parse(await readFile(new URL("../../tools/configs/hex-search-v4-candidate.json", import.meta.url)));
const parentBytes = await readFile(new URL("../assets/research-ai/hex-player-policy-v1.json", import.meta.url));
const parent = JSON.parse(parentBytes), base = new HexPlayerAI(await createHexPlayerModel(parent));
validateCandidateParent(candidateBytes, parentBytes);
assert.equal(HexSearchAI, HexFastSearchAI);
assert.deepEqual(payload.browser_inference, v4.browser_inference);
for (const key of Object.keys(v4.search).filter(key => !["coverageWeight", "reachWeight"].includes(key))) {
  assert.equal(payload.search[key], v4.search[key], `v4 gate drifted: ${key}`);
}
assert.equal(payload.search.coverageWeight, .3); assert.equal(payload.search.reachWeight, .7);
assert.equal(payload.search.leafEvaluation, "reach-coverage-v1");
const ai = new HexFastSearchAI(payload), records = [], started = performance.now();
// A short verification, including one frozen slow step, never starts an arena.
const deadline = started + 30000;
function position(size, count, plies = 24) {
  const e = new GameEngine({ gridSize: size, playerCount: count, rulesVersion: "territory-v2" });
  e._isReplayingBatch = true;
  let seed = 20261021 + size * 100 + count;
  for (let p = 0; p < plies && !e.gameOver; p++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const legal = e.getLegalMoves();
    assert.ok((legal.length ? e.playMove(legal[seed % legal.length].point) : e.skipTurn()).success);
  }
  e._isReplayingBatch = false; return e;
}
function probe(e, candidate, label) {
  assert.ok(performance.now() < deadline, "Short-check time budget reached");
  const before = structuredClone(saveState(e)), originalCache = e.cachedTerritories;
  const oldCache = structuredClone(originalCache), keys = Object.keys(e), flag = e._isReplayingBatch;
  const t = performance.now(), moves = candidate.getTopMoves(e, e.currentPlayer, Infinity), ms = performance.now() - t;
  assert.deepEqual(saveState(e), before, "Search altered source state");
  assert.deepEqual(originalCache, oldCache, "Search mutated original cache object");
  assert.deepEqual(Object.keys(e), keys); assert.equal(e._isReplayingBatch, flag);
  const legal = new Set(e.getLegalMoves().map(m => m.point.toString()));
  assert.ok(moves.every(m => legal.has(m.point.toString())));
  assert.ok(moves.every(m => Number.isFinite(m.score) && Number.isFinite(m.prior)));
  assert.ok(!moves.length || Math.abs(moves.reduce((s, m) => s + m.prior, 0) - 1) < 1e-12);
  assert.ok(candidate.lastSearch.simulatedActions <= payload.search.rootWidth * (1 + payload.search.maxResponsePlies));
  records.push({ label, size: e.gridSize, count: e.playerCount, turns: e.turnCount, legal: moves.length,
    ms: Number(ms.toFixed(3)), ...candidate.lastSearch, evaluated: undefined });
  return moves;
}
function prohibitNonterminalArea(Engine, body) {
  const originals = Object.fromEntries(["_updateTerritories", "_computeTerritory"].map(key => [key, Engine.prototype[key]]));
  let terminalCalls = 0;
  for (const [key, fn] of Object.entries(originals)) Engine.prototype[key] = function (...rest) {
    assert.equal(this.gameOver, true, `Nonterminal exact area call: ${key}`);
    terminalCalls++; return fn.apply(this, rest);
  };
  try { body(); return terminalCalls; }
  finally { for (const [key, fn] of Object.entries(originals)) Engine.prototype[key] = fn; }
}
for (const size of [5, 7]) for (const count of [4, 5, 6]) {
  const e = position(size, count), before = saveState(e), expected = base.getTopMoves(e, e.currentPlayer, 1);
  assert.deepEqual(saveState(e), before);
  prohibitNonterminalArea(GameEngine, () => {
    const moves = probe(e, ai, "calibration");
    if (ai.lastSearch.simulations === 0) assert.deepEqual(moves[0]?.point, expected[0]?.point);
  });
}

const forced = structuredClone(payload); forced.search.priorWindow = 100; forced.search.lowLegalThreshold = 631;
const forcedAI = new HexFastSearchAI(forced), e = position(5, 4, 16);
e._updateTerritories = () => {}; // The production worker suppresses display updates.
prohibitNonterminalArea(GameEngine, () => {
  const before = structuredClone(saveState(e)), cache = e.cachedTerritories;
  const leaf = evaluateHexFastLeafV5(e, e.currentPlayer, payload.search);
  assert.equal(leaf.terminal, false); assert.equal(leaf.scoreKind, "reach-coverage-preference");
  assert.equal(Object.hasOwn(leaf, "areas"), false); assert.deepEqual(saveState(e), before); assert.equal(e.cachedTerritories, cache);
  const strengths = e.activePlayers.map(p => {
    assert.equal(leaf.coverage[p], e._getPlayerNodes(p).length + e._getPlayerLines(p).length);
    assert.equal(leaf.reach[p], fastTerritoryBFS(e, p));
    return .7 * leaf.reach[p] + .3 * leaf.coverage[p];
  });
  const top = Math.max(...strengths), exps = strengths.map(x => Math.exp((x - top) / (e.validPositions.length * .15)));
  assert.equal(leaf.value, exps[e.activePlayers.indexOf(e.currentPlayer)] / exps.reduce((a, b) => a + b, 0));
  const first = probe(e, forcedAI, "forced-search-worker-cache"), firstStats = structuredClone(forcedAI.lastSearch);
  assert.deepEqual(probe(e, forcedAI, "deterministic-repeat"), first);
  assert.equal(firstStats.simulations, 2); assert.ok(firstStats.simulatedActions > 2);
});
const before = structuredClone(saveState(e)), cache = e.cachedTerritories, cacheBefore = structuredClone(cache);
const keysBefore = Object.keys(e), flagBefore = e._isReplayingBatch, rank = forcedAI.rank;
let calls = 0;
forcedAI.rank = function (...rest) { if (++calls === 5) throw new Error("injected after first leaf"); return rank.apply(this, rest); };
assert.throws(() => forcedAI.getTopMoves(e, e.currentPlayer, 1), /injected/); forcedAI.rank = rank;
assert.deepEqual(saveState(e), before); assert.deepEqual(cache, cacheBefore);
assert.deepEqual(Object.keys(e), keysBefore); assert.equal(e._isReplayingBatch, flagBefore);

const resigned = position(5, 6, 12), resignedPlayer = resigned.activePlayers[2];
assert.ok(resigned.resignPlayer(resignedPlayer).success);
prohibitNonterminalArea(GameEngine, () => {
  const leaves = resigned.activePlayers.filter(p => p !== resignedPlayer).map(p => evaluateHexFastLeafV5(resigned, p, payload.search));
  assert.ok(Math.abs(leaves.reduce((sum, leaf) => sum + leaf.value, 0) - 1) < 1e-12);
  assert.ok(leaves.every(leaf => !Object.hasOwn(leaf.reach, resignedPlayer)));
  probe(resigned, forcedAI, "resigned-seat");
});

// Engine-level accepted skip actions make a real terminal, symmetric shared win.
// This is a scoring contract fixture, not a naturally sampled arena game.
const shared = position(5, 4, 0);
for (let i = 0; i < shared.playerCount; i++) assert.ok(shared.skipTurn().success);
assert.equal(shared.gameOver, true);
GameEngine.prototype._updateTerritories.call(shared);
const areas = Object.fromEntries(shared.activePlayers.map(p => [p, shared.cachedTerritories[p].area]));
const winners = shared.activePlayers.filter(p => areas[p] === Math.max(...Object.values(areas)));
assert.ok(winners.length > 1, "Shared-win fixture must contain a real tie");
shared._updateTerritories = () => { throw new Error("instance updater must be bypassed"); };
for (const territory of Object.values(shared.cachedTerritories)) territory.area = -999;
const staleCache = shared.cachedTerritories, staleBefore = structuredClone(staleCache);
const terminalCalls = prohibitNonterminalArea(GameEngine, () => {
  for (const p of shared.activePlayers) {
    const leaf = evaluateHexFastLeafV5(shared, p, payload.search);
    assert.deepEqual(leaf.areas, areas); assert.equal(leaf.value, winners.includes(p) ? 1 / winners.length : 0);
    assert.equal(leaf.terminal, true); assert.equal(leaf.scoreKind, "canonical-shared-win");
  }
});
assert.ok(terminalCalls > 0); assert.deepEqual(staleCache, staleBefore);
const optimistic = { point: [0, 0], baseScore: 2, value: .99, terminal: false };
const sharedWin = { point: [1, 0], baseScore: 1, ...evaluateHexFastLeafV5(shared, winners[0], payload.search) };
assert.equal(chooseHexFastSearchLeafV5([optimistic, sharedWin], .03), sharedWin);
assert.equal(chooseHexFastSearchLeafV5([sharedWin, optimistic], .03), sharedWin);
const tiny = { ...optimistic, point: [2, 0], value: .999 };
assert.equal(chooseHexFastSearchLeafV5([optimistic, tiny], .03), optimistic);
assert.deepEqual(forcedAI.getTopMoves(shared, shared.currentPlayer, 5), []);
assert.equal(forcedAI.lastSearch.simulatedActions, 0);
const lastStanding = position(5, 4, 0);
for (const player of lastStanding.activePlayers.slice(0, -1)) assert.ok(lastStanding.resignPlayer(player).success);
assert.equal(lastStanding.gameOver, true);
assert.equal(evaluateHexFastLeafV5(lastStanding, lastStanding.activePlayers.at(-1), payload.search).value, 1);
assert.equal(evaluateHexFastLeafV5(lastStanding, lastStanding.activePlayers[0], payload.search).value, 0);
for (const size of [6, 9]) {
  const larger = position(size, 4, 4), expected = base.getTopMoves(larger, larger.currentPlayer, 1);
  assert.deepEqual(probe(larger, ai, "explicit-unlisted-size-v1")[0].point, expected[0].point);
  assert.equal(ai.lastSearch.reason, "unsupported-search-size-v1"); assert.equal(ai.lastSearch.simulatedActions, 0);
}

// Same board with a synthetic Superko history masking every legal move.
const blocked = position(5, 4, 0), blockedSnapshot = saveState(blocked), prohibited = [];
blocked._isReplayingBatch = true;
for (const move of blocked.getLegalMoves()) {
  restoreState(blocked, blockedSnapshot); blocked.cachedTerritories = structuredClone(blockedSnapshot.cachedTerritories);
  assert.ok(blocked.playMove(move.point).success);
  prohibited.push(...[...blocked.historyHashes].filter(h => !blockedSnapshot.historyHashes.has(h)));
}
restoreState(blocked, blockedSnapshot); blocked.cachedTerritories = structuredClone(blockedSnapshot.cachedTerritories); blocked._isReplayingBatch = false;
for (const hash of prohibited) blocked.historyHashes.add(hash);
assert.equal(blocked.gameOver, false); assert.equal(blocked.getLegalMoves().length, 0);
probe(blocked, ai, "synthetic-superko-no-move"); assert.equal(ai.lastSearch.simulatedActions, 0);
for (const bad of [{ ...payload, weights: [NaN] }, { ...payload, id: v4.id }, { ...payload, schema: v4.schema },
  { ...payload, search: { ...payload.search, reachWeight: .2 } }, { ...payload, search: { ...payload.search, leafEvaluation: "area" } }]) {
  assert.throws(() => new HexFastSearchAI(bad), /Invalid/);
}
assert.throws(() => ai.getTopMoves(new GameEngine({ playerCount: 3, rulesVersion: "territory-v2" }), "BLACK", 1), /4–6/);
assert.throws(() => ai.getTopMoves(e, e.activePlayers.find(p => p !== e.currentPlayer), 1), /current actor/);

let frozenSlowStep = { status: "NOT_RUN", reason: "Pass --arena-root to verify the frozen v4 slow step and actual terminal game" };
if (arenaRoot) {
  const root = resolve(arenaRoot), identity = await readChecked(resolve(root, "identity.json"));
  const gameFile = resolve(root, "games/n7-c4-black-p0-single.json"), game = await readChecked(gameFile);
  assert.equal(game.identity, identity.id); assert.equal(game.terminal, true);
  assert.equal(game.prefixLength, 12); assert.equal(game.actions.length, 581);
  for (const [name, hash] of Object.entries(identity.ruleHashes)) assert.equal(sha256(await readFile(resolve(root, "sources", name))), hash);
  const v4Bytes = await readFile(resolve(root, "candidate.json")); assert.equal(sha256(v4Bytes), identity.candidateSha256);
  assert.equal(sha256(await readFile(resolve(root, "baseline.json"))), identity.baselineSha256);
  const max = Math.max(...game.candidateTimingsMs), timingIndex = game.candidateTimingsMs.indexOf(max);
  const candidateActions = game.actions.map((action, index) => ({ action, index }))
    .filter(({ action, index }) => index >= game.prefixLength && game.unit.candidateSeats.includes(action.actor));
  assert.equal(candidateActions.length, game.candidateTimingsMs.length);
  const actionIndex = candidateActions[timingIndex].index;
  assert.equal(max, 7578); assert.equal(timingIndex, 121); assert.equal(actionIndex, 496);
  assert.deepEqual(game.actions[actionIndex], { actor: "BLACK", type: "move", point: [4, 2] });
  const fixtureParent = resolve("local_artifacts/hex-v5-short-checks"); await mkdir(fixtureParent, { recursive: true });
  const sourceRoot = await mkdtemp(resolve(fixtureParent, "sources-"));
  for (const name of ["GameEngine.js", "AIEngine.js", "HexPlayerAI.js"]) await writeFile(resolve(sourceRoot, name), await readFile(resolve(root, "sources", name)));
  await writeFile(resolve(sourceRoot, "HexSearchAI.js"), await readFile(sourceURL));
  const runtime4 = await loadRuntime(resolve(root, "sources")), runtime5 = await loadRuntime(sourceRoot);
  const state4 = newEngine(runtime4, game.unit), state5 = newEngine(runtime5, game.unit);
  for (const action of game.actions.slice(0, actionIndex)) { applyAction(state4, action); applyAction(state5, action); }
  assert.equal(state4.gameOver, false); assert.equal(state5.currentPlayer, "BLACK");
  const slowAI = new runtime4.HexSearchAI(JSON.parse(v4Bytes)), fastAI = new runtime5.HexFastSearchAI(payload);
  const slowMoves = probe(state4, slowAI, "frozen-v4-max-slow-step"); assert.deepEqual(slowMoves[0].point, [4, 2]);
  const slowMs = records.at(-1).ms, fastTimes = []; let fastMoves;
  prohibitNonterminalArea(runtime5.GameEngine, () => {
    for (let repeat = 0; repeat < 3; repeat++) {
      const moves = probe(state5, fastAI, `frozen-v5-same-step-${repeat + 1}`);
      if (fastMoves) assert.deepEqual(moves, fastMoves); else fastMoves = moves;
      fastTimes.push(records.at(-1).ms);
    }
  });
  const medianMs = [...fastTimes].sort((a, b) => a - b)[1];
  assert.ok(medianMs < slowMs * .5, "v5 must halve this fixed state's v4 latency");
  for (const action of game.actions.slice(actionIndex)) applyAction(state5, action);
  assert.equal(state5.gameOver, true);
  for (const territory of Object.values(state5.cachedTerritories)) territory.area = -999;
  state5._updateTerritories = () => { throw new Error("terminal must bypass instance updater"); };
  for (const p of state5.activePlayers) {
    const leaf = runtime5.evaluateHexFastLeafV5(state5, p, payload.search);
    assert.deepEqual(leaf.areas, { BLACK: 8, WHITE: 66, PURPLE: 16, GREEN: 33 });
    assert.equal(leaf.value, p === "WHITE" ? 1 : 0);
    if (p === "BLACK") {
      const loss = { point: [1, 0], baseScore: 1, ...leaf };
      assert.equal(chooseHexFastSearchLeafV5([loss, optimistic], .03), optimistic);
    }
  }
  frozenSlowStep = { status: "PASS_FIXED_STATE_ONLY", arenaIdentity: identity.id, gameSha256: sha256(await readFile(gameFile)),
    frozenRuleHashes: identity.ruleHashes, candidateV4Sha256: identity.candidateSha256, actionIndex, timingIndex,
    historicalV4Ms: max, repeatedV4Ms: slowMs, v5Ms: fastTimes, v5MedianMs: medianMs,
    speedup: Number((slowMs / medianMs).toFixed(3)), v4Move: slowMoves[0].point, v5Move: fastMoves[0].point,
    realTerminalActions: game.actions.length, realTerminalAreas: game.metrics.areas,
    scope: "Frozen same-rule state only; new heuristic may change actions; no global latency or strength claim" };
}
assert.ok(performance.now() < deadline, "Short check exceeded 30 second budget");
const receipt = { status: arenaRoot ? "PASS_SHORT_CHECK_AND_FIXED_STEP" : "PASS_SHORT_CHECK_PERFORMANCE_NOT_RUN",
  elapsedMs: Math.round(performance.now() - started), candidateSha256: sha256(candidateBytes),
  sourceSha256: sha256(await readFile(sourceURL)), testSha256: sha256(await readFile(new URL(import.meta.url))),
  command: [process.execPath, ...process.argv.slice(1)], records, frozenSlowStep,
  scope: "Behavior, legality, state/cache restoration, canonical terminal scoring, nonterminal area prohibition; no new games, training or strength evaluation" };
if (receiptPath) await writeFile(resolve(receiptPath), `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });
console.log(JSON.stringify(receipt, null, 2));
