import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import "../TopologyGameEngine.js";
import GameEngine from "../GameEngine.js";
import { GreedyAI, MinimaxAI } from "../AIEngine.js";
import { createTorusBoardDefinition } from "../BoardPresets.js";
import { searchTopologyMoves } from "../TopologySearchAI.js";
import { serializeRuleState } from "../ReplayCodec.js";

const originalFetch = globalThis.fetch;
globalThis.fetch = async input => new Response(await readFile(fileURLToPath(input instanceof URL ? input : new URL(input))));
const { loadMultiplayerRuntime } = await import("../MultiplayerRuntime.js");
const runId = new Date().toISOString().replace(/[:.]/g, "-");
const artifactRoot = resolve(process.argv[2] ?? `working/tmp/player-feedback-20261112/async/ai-games-${runId}`);
await mkdir(artifactRoot, { recursive: true });
const rows = [];
const ruleState = engine => engine.isTopologyBoard ? engine.encodeTopologyState() : serializeRuleState(engine);
const cases = [
  { id: "duel-minimax-vs-greedy", players: 2, shape: "triangle" },
  { id: "duel-greedy-vs-minimax", players: 2, shape: "triangle", swap: true },
  { id: "three-easy", players: 3, shape: "triangle" },
  { id: "four-easy", players: 4, shape: "hexagon" },
  { id: "torus-two-search", players: 2, topology: true },
];
const sourceFiles = ["GameEngine.js", "AIEngine.js", "TopologyGameEngine.js", "TopologySearchAI.js",
  "MultiplayerRuntime.js", "MultiplayerStandardDefense.js", "AIPassDiscipline.js", "AIPassDisciplineV2.js",
  "AIPassDisciplineV3.js", "AIPassDisciplineV4.js", "PassTrainedPolicies.js"];
const hashes = await Promise.all(sourceFiles.map(async name => [name,
  createHash("sha256").update(await readFile(new URL(`../${name}`, import.meta.url))).digest("hex")]));
const sourceIdentity = createHash("sha256").update(JSON.stringify({ hashes, cases })).digest("hex");
let previousRows = [];
try {
  const previous = JSON.parse(await readFile(resolve(artifactRoot, "summary.json"), "utf8"));
  assert.equal(previous.sourceIdentity, sourceIdentity, "Saved diagnostic source/config differs. Use a fresh output directory.");
  previousRows = previous.rows ?? [];
} catch (error) { if (error.code !== "ENOENT") throw error; }
try {
  for (const fixture of cases) {
    const completed = previousRows.find(row => row.id === fixture.id && row.status === "natural-terminal");
    if (completed) {
      const evidence = JSON.parse(await readFile(resolve(artifactRoot, `${fixture.id}.json`), "utf8"));
      assert.equal(evidence.gameOver, true, "A resumed completed game needs its terminal evidence");
      assert.deepEqual(evidence.fixture, fixture);
      rows.push(completed);
      continue;
    }
    const engine = new GameEngine({ gridSize: 5, playerCount: fixture.players,
      ...(fixture.topology ? { boardDefinition: createTorusBoardDefinition({ gridSize: 5 }), rulesVersion: "surface-v1" }
        : { boardShape: fixture.shape, rulesVersion: "territory-v3" }), deferTerritoryUpdates: true });
    const policies = fixture.players === 2 ? [new MinimaxAI(2), new GreedyAI()] : [];
    if (fixture.swap) policies.reverse();
    if (fixture.players > 2) for (const player of engine.activePlayers) {
      policies.push((await loadMultiplayerRuntime("multiplayer-easy-v1", engine)).ai);
    }
    const started = performance.now(), actions = [], elapsed = [], decisions = [];
    while (!engine.gameOver && actions.length < 120 && performance.now() - started < 60000) {
      const actor = engine.currentPlayer, source = JSON.stringify(ruleState(engine));
      const decisionStarted = performance.now();
      let move, searchInfo;
      if (fixture.topology) {
        const search = searchTopologyMoves(engine, { aiPlayer: actor, maxDepth: 3, topN: 1, timeLimitMs: 100 });
        move = search.moves[0]; searchInfo = search.searchInfo;
      } else {
        const policy = policies[engine.activePlayers.indexOf(actor)];
        move = policy.getTopMoves(engine, actor, 1, { deadline: performance.now() + 100 })[0];
        searchInfo = policy.lastSearch;
      }
      elapsed.push(performance.now() - decisionStarted);
      assert.equal(JSON.stringify(ruleState(engine)), source, `${fixture.id}: speculative state leaked`);
      assert.ok(move, `${fixture.id}: a missing decision cannot become PASS`);
      const isPass = move.point === null && move.type === "pass";
      const point = move.vertexId ?? move.point;
      if (!isPass) assert.equal(engine._evaluateMove(point, actor).legal, true, `${fixture.id}: illegal policy move`);
      const result = isPass ? engine.skipTurn() : engine.playMove(point);
      assert.equal(result.success, true, `${fixture.id}: canonical submission failed`);
      actions.push({ actor, type: isPass ? "pass" : "move", point });
      decisions.push({ actor, completedDepth: searchInfo?.completedDepth, partial: searchInfo?.partial,
        fallbackReason: searchInfo?.fallbackReason, passDiscipline: searchInfo?.passDiscipline?.status });
      // Persist completed units incrementally so interrupted diagnostics retain their prefix.
      await writeFile(resolve(artifactRoot, `${fixture.id}.json`), JSON.stringify({ sourceIdentity, fixture, actions, decisions,
        state: ruleState(engine), gameOver: engine.gameOver }, null, 2));
    }
    engine._updateTerritories();
    const row = { id: fixture.id, playerCount: fixture.players, board: fixture.topology ? "torus" : fixture.shape,
      gridSize: 5, rulesVersion: engine.rulesVersion, actions: actions.length,
      explicitPasses: actions.filter(action => action.type === "pass").length,
      status: engine.gameOver ? "natural-terminal" : actions.length >= 120 ? "action-cap" : "time-cap",
      winner: engine.gameOver ? engine.getWinner() : null,
      areas: Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area])),
      elapsedMs: Math.round(performance.now() - started), worstDecisionMs: Math.round(Math.max(...elapsed) * 100) / 100,
      policies: fixture.topology ? "bounded Max-n, 100ms, requested depth3" : fixture.players === 2
        ? "Minimax depth2 and Greedy, 100ms absolute decision budget" : "multiplayer-easy-v1 current admitted route",
      statePreservedDuringEveryDecision: true, everyActionCanonicallyAccepted: true };
    rows.push(row);
    await writeFile(resolve(artifactRoot, "summary.json"), JSON.stringify({ status: "BOUNDED_DIAGNOSTIC", sourceIdentity, hashes, rows }, null, 2));
  }
  console.log(JSON.stringify({ status: "PASS_BOUNDED_AI_DIAGNOSTIC", sourceIdentity, artifactRoot, rows,
    scope: "Synthetic small-board smoke games. Natural terminals are separated from bounded incomplete games. No win-rate, before/after strength, original-player-replay or product-admission claim." }, null, 2));
} finally { globalThis.fetch = originalFetch; }
