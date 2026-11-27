// Read-only fixed-state diagnostic. No training, tuning, or strength claim.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../web前端/GameEngine.js";
import { restoreState } from "../web前端/AIEngine.js";
import { deserializeEngineEdges, serializeEngineState } from "../web前端/AIStateProtocol.js";
import { FastMultiplayerPolicy } from "../web前端/MultiplayerRuntime.js";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const files = {
  stage1: "local_artifacts/multiplayer-20261022/training/output/manifest.json",
  stage3: "local_artifacts/multiplayer-20261022/training-rollout-v1/candidate-manifest.json",
  current: "web/web前端/assets/research-ai/multiplayer-v1/manifest.json",
  three: "web/web前端/assets/research-ai/three-player-policy-v1.json",
  threeV4: "web/web前端/assets/research-ai/three-player-search-v4-round12.json",
  hex: "web/web前端/assets/research-ai/hex-player-policy-v1.json",
  fixtures: "local_artifacts/multiplayer-20261022/latency/fixtures.json",
  trainer: "web/tools/train-multiplayer-models.py", refine: "web/tools/train-multiplayer-refine.py",
  overlay: "web/tools/train-multiplayer-rollout-overlay.mjs",
  engine: "web/web前端/GameEngine.js", state: "web/web前端/AIEngine.js",
  protocol: "web/web前端/AIStateProtocol.js", runtime: "web/web前端/MultiplayerRuntime.js",
  search: "web/web前端/MultiplayerSearch.js", diagnostic: "web/tools/diagnose-multiplayer-linear-response.mjs"
};
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const bytes = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, p]) => [name, await readFile(resolve(root, p))])));
const sourceHashes = Object.fromEntries(Object.entries(files).map(([name, p]) => [p, hash(bytes[name])]));
const json = name => JSON.parse(bytes[name]);
const stage1 = json("stage1").models.find(s => s.id === "multiplayer-easy-v1"), stage3 = json("stage3").basic;
const currentEasy = json("current").models.find(s => s.id === "multiplayer-easy-v1");
assert.deepEqual(currentEasy, stage1, "Application simple must retain the original 300-step object");
const specs = { stage1, stage3, three: json("three"), threeV4: json("threeV4"), hex: json("hex") };
for (const spec of Object.values(specs)) assert.ok(spec.weights.length === 16 && spec.weights.every(Number.isFinite));
const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
const norm = a => Math.sqrt(dot(a, a));
const weightComparisons = Object.entries(specs).filter(([name]) => name !== "stage3").map(([name, other]) => ({
  other: name, l2Difference: norm(stage3.weights.map((v, i) => v - other.weights[i])),
  cosine: dot(stage3.weights, other.weights) / (norm(stage3.weights) * norm(other.weights)),
  exactSame: stage3.weights.every((v, i) => v === other.weights[i])
}));
const key = point => point === null ? "PASS" : point.join(",");
const comparisons = (a, b) => {
  assert.equal(a.length, b.length);
  const ranks = new Map(b.map((row, i) => [key(row.point), i]));
  assert.deepEqual([...ranks.keys()].sort(), a.map(row => key(row.point)).sort());
  const squaredRankDifference = a.reduce((sum, row, i) => sum + (i - ranks.get(key(row.point))) ** 2, 0);
  return { sameTop1: key(a[0]?.point ?? null) === key(b[0]?.point ?? null),
    spearmanDeterministicRanks: a.length > 1 ? 1 - 6 * squaredRankDifference / (a.length * (a.length ** 2 - 1)) : 1,
    top5Overlap: a.slice(0, 5).filter(row => b.slice(0, 5).some(other => key(row.point) === key(other.point))).length };
};
const rows = [];
for (const fixture of json("fixtures")) {
  const s = fixture.state;
  const engine = new GameEngine({ gridSize: s.gridSize, playerCount: s.playerCount, boardShape: s.boardShape,
    startPlayer: s.startPlayer, initialPositions: s.initialPositions, rulesVersion: s.rulesVersion, deferTerritoryUpdates: true });
  restoreState(engine, { grid: new Map(s.gridEntries), edges: deserializeEngineEdges(s, engine.activePlayers),
    historyHashes: new Set(s.historyHashes), consecutiveSkips: s.consecutiveSkips,
    resignedPlayers: new Set(s.resignedPlayers ?? []), currentPlayer: s.currentPlayer, gameOver: s.gameOver,
    turnCount: s.turnCount, positionRevision: s.positionRevision ?? 0, cachedTerritories: engine.cachedTerritories });
  const before = JSON.stringify(serializeEngineState(engine)), outputs = {}, elapsedMs = {};
  const names = s.playerCount === 3 ? ["stage1", "stage3", "three", "threeV4"] : ["stage1", "stage3", "hex"];
  for (const name of names) {
    const ai = new FastMultiplayerPolicy(specs[name]);
    outputs[name] = ai.getFullRanking(engine, engine.currentPlayer);
    elapsedMs[name] = ai.lastSearch.elapsedMs;
    assert.ok(outputs[name].every(row => Number.isFinite(row.score) && engine._evaluateMove(row.point, engine.currentPlayer).legal));
    assert.equal(JSON.stringify(serializeEngineState(engine)), before);
  }
  const legacy = s.playerCount === 3 ? "three" : "hex";
  rows.push({ playerCount: s.playerCount, gridSize: s.gridSize, turnCount: s.turnCount, stateSha256: hash(before),
    legalPlacements: outputs.stage3.length, legacyLinear: legacy, elapsedMs,
    top1: Object.fromEntries(names.map(name => [name, outputs[name][0]?.point ?? null])),
    vsStage1: comparisons(outputs.stage3, outputs.stage1), vsLegacy: comparisons(outputs.stage3, outputs[legacy]),
    ...(s.playerCount === 3 ? { vsThreeV4WeightsOnly: comparisons(outputs.stage3, outputs.threeV4) } : {}) });
}
for (const [name, path] of Object.entries(files)) assert.equal(hash(await readFile(resolve(root, path))), sourceHashes[path], `Changed during diagnostic: ${name}`);
const summary = { states: rows.length, differingTop1FromStage1: rows.filter(r => !r.vsStage1.sameTop1).length,
  differingTop1FromRoutedLegacyLinear: rows.filter(r => !r.vsLegacy.sameTop1).length,
  stage3MaxMs: Math.max(...rows.map(r => r.elapsedMs.stage3)),
  byPlayers: Object.fromEntries([3,4,5,6].map(p => { const group = rows.filter(r => r.playerCount === p); return [p, {
    states: group.length, differingTop1FromLegacy: group.filter(r => !r.vsLegacy.sameTop1).length,
    meanSpearmanVsLegacy: group.reduce((n, r) => n + r.vsLegacy.spearmanDeterministicRanks, 0) / group.length }]; })) };
const report = { status: "PASS_FIXED_STATE_LINEAR_RESPONSE_DIAGNOSTIC", sourceHashes,
  training: { initialization: "Independent zero vector for each training stage; GNN alone is warm started",
    selectedLinearUpdates: stage3.training.updates, selection: json("stage3").selection,
    basicTargets: "Original minimax basicTarget preserved; eight copies reweight selected states; rollout/medium target only trains the GNN",
    validationCrossEntropyBefore: stage3.training.baseline_validation.linear_ce,
    validationCrossEntropyAfter: stage3.training.validation.linear_ce,
    applicationEasyUnchanged300: true }, weightComparisons, summary, rows,
  command: [process.execPath, ...process.argv.slice(1)],
  boundaries: ["Read-only deterministic fixed states, not playing-strength evaluation or independent holdout selection.",
    "threeV4 is scored as a linear vector here; its deployed 12-ply search is not measured.",
    "A second opponent response adds computation; action diversity alone does not establish value or stronger play.",
    "Local Node timings, not browser end-to-end or universal time guarantees."] };
const destination = process.argv[2];
assert.ok(destination, "Pass a new output report path");
await writeFile(destination, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, training: report.training, weightComparisons, summary }));
