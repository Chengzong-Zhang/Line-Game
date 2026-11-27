// Bounded, alternating same-input microbenchmark; not a tournament or strength gate.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { GameEngine } from "../../web前端/GameEngine.js";
import { saveState, restoreState } from "../../web前端/AIEngine.js";
import { deserializeEngineEdges } from "../../web前端/AIStateProtocol.js";
import { isolatedSearchEngine } from "../../web前端/MultiplayerSearch.js";
import { createMediumRuntime } from "../../web前端/MultiplayerRuntime.js";
import { createMultiplayerModel } from "../../web前端/MultiplayerModel.js";
import { MultiplayerRolloutAI } from "../../web前端/MultiplayerRollout.js";
import { MultiplayerAnytimeRolloutAI } from "./MultiplayerAnytimeRollout.mjs";

const [fixturePath, outputPath] = process.argv.slice(2);
assert.ok(fixturePath && outputPath);
const sha = b => createHash("sha256").update(b).digest("hex");
const paths = ["GameEngine.js", "AIEngine.js", "AIStateProtocol.js", "MultiplayerSearch.js", "MultiplayerRuntime.js",
  "MultiplayerModel.js", "MultiplayerRollout.js", "assets/research-ai/multiplayer-v1/manifest.json",
  "assets/research-ai/multiplayer-v1/multiplayer-ultimate-v1.f32", "assets/research-ai/three-player-policy-v1.json",
  "assets/research-ai/hex-player-policy-v1.json"].map(p => resolve("web/web前端", p));
paths.push(fileURLToPath(new URL("./MultiplayerAnytimeRollout.mjs", import.meta.url)), fileURLToPath(import.meta.url));
const sourceHashes = Object.fromEntries(await Promise.all(paths.map(async p => [p, sha(await readFile(p))])));
const fixtureBytes = await readFile(fixturePath), fixtures = JSON.parse(fixtureBytes).filter(f => [96,128].includes(f.state.turnCount));
const manifest = JSON.parse(await readFile(resolve("web/web前端/assets/research-ai/multiplayer-v1/manifest.json")));
const spec = manifest.models.find(m => m.id === "multiplayer-ultimate-v1");
const bytes = await readFile(resolve("web/web前端/assets/research-ai/multiplayer-v1", spec.asset));
assert.equal(sha(bytes), spec.asset_sha256);
const model = createMultiplayerModel(spec, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async input => new Response(await readFile(fileURLToPath(input instanceof URL ? input : new URL(input))));
const cases = [], started = performance.now();
try {
  for (const { state } of fixtures) {
    const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
    restoreState(engine, { ...state, grid: new Map(state.gridEntries), edges: deserializeEngineEdges(state, engine.activePlayers),
      historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers), cachedTerritories: engine.cachedTerritories });
    const before = saveState(engine), medium = await createMediumRuntime(engine), row = {
      players: engine.playerCount, gridSize: engine.gridSize, turn: engine.turnCount, nodes: engine.validPositions.length,
      observations: [] };
    const run = (variant, measured, repeat) => {
      assert.ok(performance.now() - started < 120000, "Bounded microbenchmark exceeded two minutes");
      const start = performance.now(), isolated = isolatedSearchEngine(engine), output = model.evaluate(isolated);
      const inferenceMs = performance.now() - start, rootPriors = new Map(output.priors.map(p => [p.point.join(","), p.prior]));
      const AI = variant === "fullSweep" ? MultiplayerRolloutAI : MultiplayerAnytimeRolloutAI;
      const search = new AI({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
        fallbackPolicy: medium.ai, timeMs: Math.max(10,650-inferenceMs), rootPriors, rolloutPlies: [12,24,36] });
      const move = search.getTopMoves(isolated, isolated.currentPlayer, 1)[0], elapsedMs = performance.now()-start;
      assert.ok(move && (move.point === null || engine._evaluateMove(move.point).legal));
      assert.deepEqual(saveState(engine), before);
      const stats = search.lastSearch;
      if (measured) row.observations.push({ variant, repeat, elapsedMs, inferenceMs, move: move.point,
        legalRoots: stats.legalRoots, rootPreparationMs: stats.rootPreparationMs, fallbackMs: stats.fallbackMs,
        usedFallback: stats.usedFallback, completedPhases: stats.completedPhases, evaluatedLeaves: stats.evaluatedLeaves,
        completedRootComparisons: stats.completedRootComparisons ?? null, acceptedPartialImprovements: stats.acceptedPartialImprovements ?? null,
        partialPhasePublished: stats.partialPhasePublished ?? null, anytimePhases: stats.anytimePhases ?? null,
        terminalLeaves: stats.terminalLeaves, canonicalScoringInterrupted: stats.canonicalScoringInterrupted });
    };
    run("fullSweep", false); run("anytime", false);
    for (let repeat=0;repeat<3;repeat++) for (const variant of repeat%2 ? ["anytime","fullSweep"] : ["fullSweep","anytime"])
      run(variant, true, repeat);
    cases.push(row);
    console.log(JSON.stringify({ players: row.players, turn: row.turn,
      comparisons: row.observations.filter(r=>r.variant==="anytime").map(r=>r.completedRootComparisons),
      changes: row.observations.filter(r=>r.variant==="anytime").map(r=>!r.usedFallback) }));
  }
} finally { globalThis.fetch = fetchOriginal; }
for (const [p,digest] of Object.entries(sourceHashes)) assert.equal(sha(await readFile(p)), digest);
const rows = cases.flatMap(c=>c.observations), median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const aggregate = variant => { const selected = rows.filter(r=>r.variant===variant); return {
  requests: selected.length, medianMs: median(selected.map(r=>r.elapsedMs)), maxMs: Math.max(...selected.map(r=>r.elapsedMs)),
  changedFromFallback: selected.filter(r=>!r.usedFallback).length,
  completedAnyPhase: selected.filter(r=>r.completedPhases.length>0).length,
  completedAnyComparison: selected.filter(r=>r.completedRootComparisons>0).length,
  partialImprovementsPublished: selected.filter(r=>r.partialPhasePublished).length,
  overOneSecond: selected.filter(r=>r.elapsedMs>=1000).length }; };
const result = { status: "COMPLETE_EXPERIMENTAL_ANYTIME_LARGE_BOARD_DIAGNOSTIC", sourceHashes,
  fixtureSha256: sha(fixtureBytes), cases, summary: { fullSweep: aggregate("fullSweep"), anytime: aggregate("anytime") },
  methodology: "8 fixed size15 states at turn96/128; one warm pair then three alternating pairs; actual GNN inference included in 650ms total target",
  command: [process.execPath, ...process.argv.slice(1)],
  boundaries: ["Bounded local Node diagnostic, not browser latency or playing strength.",
    "Concurrent machine load is uncontrolled; retain raw elapsed measurements and do not infer universal deadline guarantees.",
    "Every accepted change has a complete same-objective comparison; remaining roots stay eligible if time permits."] };
await writeFile(outputPath, JSON.stringify(result,null,2)+"\n", { flag: "wx" });
console.log(JSON.stringify({ status: result.status, summary: result.summary, outputPath }));
