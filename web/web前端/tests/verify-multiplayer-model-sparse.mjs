import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../GameEngine.js";
import { restoreState } from "../AIEngine.js";
import { deserializeEngineEdges, serializeEngineState } from "../AIStateProtocol.js";
import { createResearchModel, researchRelations } from "../ResearchAI.js";
import { createMultiplayerModel, createMultiplayerReferenceModel, encodeMultiplayerPosition,
  forwardMultiplayerGnn } from "../MultiplayerModel.js";

const [probeFile, fixtureFile, outputFile, repeatsArg = "7"] = process.argv.slice(2);
assert.ok(probeFile && fixtureFile && outputFile,
  "Pass Python probes, latency fixtures, a new output path, and optional timing repetitions.");
const repeats = Number(repeatsArg);
assert.ok(Number.isInteger(repeats) && repeats >= 3);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const sourcePaths = ["../MultiplayerModel.js", "../ResearchAI.js", "../GameEngine.js", "../AIEngine.js",
  "../AIStateProtocol.js", "./verify-multiplayer-model-sparse.mjs"].map(p => fileURLToPath(new URL(p, import.meta.url)));
const sources = Object.fromEntries(await Promise.all(sourcePaths.map(async p => [p, hash(await readFile(p))])));
const probeBytes = await readFile(probeFile), fixtureBytes = await readFile(fixtureFile);
const data = JSON.parse(probeBytes), fixtures = JSON.parse(fixtureBytes);
const asset = await readFile(data.asset_path);
assert.equal(hash(asset), data.spec.asset_sha256);
const raw = asset.buffer.slice(asset.byteOffset, asset.byteOffset + asset.byteLength);
const fast = createMultiplayerModel(data.spec, raw), reference = createMultiplayerReferenceModel(data.spec, raw);
const inherited = createResearchModel(data.spec, raw);
const originalHeads = inherited.applyHeads;
let hidden;
inherited.applyHeads = function (values, nodes) {
  hidden = values.slice();
  return originalHeads.call(this, values, nodes);
};

function fromState(s) {
  const engine = new GameEngine({ gridSize: s.gridSize, playerCount: s.playerCount, boardShape: s.boardShape,
    startPlayer: s.startPlayer, initialPositions: s.initialPositions, rulesVersion: s.rulesVersion });
  restoreState(engine, { grid: new Map(s.gridEntries), edges: deserializeEngineEdges(s, engine.activePlayers),
    historyHashes: new Set(s.historyHashes), consecutiveSkips: s.consecutiveSkips,
    resignedPlayers: new Set(s.resignedPlayers ?? []), currentPlayer: s.currentPlayer, gameOver: s.gameOver,
    turnCount: s.turnCount, positionRevision: s.positionRevision ?? 0, cachedTerritories: engine.cachedTerritories });
  return engine;
}

function unionView(engine, player) {
  const view = Object.create(engine), union = new Set();
  for (const p of engine.activePlayers) if (p !== player) for (const edge of engine.edges[p]) union.add(edge);
  view.edges = { ...engine.edges, ALL_OPPONENTS: union };
  view._getOpponents = () => ["ALL_OPPONENTS"];
  return view;
}

function assertFloatBits(actual, expected, label) {
  assert.equal(actual.constructor, Float32Array);
  assert.equal(expected.constructor, Float32Array);
  assert.deepEqual(new Uint32Array(actual.buffer, actual.byteOffset, actual.length),
    new Uint32Array(expected.buffer, expected.byteOffset, expected.length), label);
}

const positions = data.probes.map(p => ({ id: p.id, engine: fromState(p.state), probe: p }));
const large = fixtures.map(({ state }) => ({ id: `p${state.playerCount}-s15-turn${state.turnCount}`, engine: fromState(state) }));
for (const players of [3, 4, 5, 6]) large.push({ id: `p${players}-s15-turn0`, engine: new GameEngine({
  gridSize: 15, playerCount: players, boardShape: players === 3 ? "triangle" : "hexagon", rulesVersion: "territory-v2" }) });
assert.equal(data.probes.length, 88, "The frozen verification contract covers all 88 actual probes.");
assert.equal(large.length, 16);
let maxProbabilityError = 0, maxLogitError = 0, maxValueError = 0;
let hiddenValues = 0, pointValues = 0;
const rows = [];
for (const { id, engine, probe } of [...positions, ...large]) {
  const before = JSON.stringify(serializeEngineState(engine));
  const encoded = encodeMultiplayerPosition(engine), view = unionView(engine, encoded.player);
  const baseline = inherited.forwardGnn(view, encoded), baselineHidden = hidden;
  const optimized = forwardMultiplayerGnn(inherited, view, encoded);
  assertFloatBits(hidden, baselineHidden, `${id}: final hidden Float32 bits`);
  assertFloatBits(optimized.pointScores, baseline.pointScores, `${id}: all point logits`);
  assert.ok(Object.is(optimized.value, baseline.value), `${id}: value bits`);
  assert.ok(Object.is(optimized.passScore, baseline.passScore), `${id}: pass bits`);
  hiddenValues += hidden.length;
  pointValues += optimized.pointScores.length;
  const actual = fast.evaluate(engine), expected = reference.evaluate(engine);
  assert.deepEqual(actual, expected, `${id}: complete evaluator including legal priors`);
  if (probe) {
    assert.deepEqual([...encoded.legal].sort((a,b) => a-b), [...probe.legal].sort((a,b) => a-b));
    const priors = new Map(actual.priors.map(p => [p.actionIndex, p.prior]));
    probe.legal.forEach((index, i) => {
      maxProbabilityError = Math.max(maxProbabilityError, Math.abs(priors.get(index) - probe.probabilities[i]));
      maxLogitError = Math.max(maxLogitError, Math.abs(actual.pointScores[index] - probe.logits[i]));
    });
    maxValueError = Math.max(maxValueError, Math.abs(actual.value - probe.value));
  }
  assert.equal(JSON.stringify(serializeEngineState(engine)), before, `${id}: full input rule state`);
  const relations = researchRelations(view, encoded.player, true);
  const emptyRows = relations.flat().filter(neighbors => !neighbors.length).length;
  rows.push({ id, nodes: engine.validPositions.length, players: engine.playerCount, turn: engine.turnCount,
    emptyRows, denseRelationRows: engine.validPositions.length * 3,
    omittedMultiplyAdds: emptyRows * inherited.channels ** 2 * inherited.layers });
}
assert.ok(maxProbabilityError < 1e-5);
assert.ok(maxLogitError < 1e-4);
assert.ok(maxValueError < 1e-4);
console.log(JSON.stringify({ phase: "correctness", positions: rows.length, bitIdentical: true,
  hiddenValues, pointValues, maxProbabilityError, maxLogitError, maxValueError }));

const median = values => [...values].sort((a,b) => a-b)[Math.floor(values.length / 2)];
const p95 = values => [...values].sort((a,b) => a-b)[Math.ceil(values.length * 0.95) - 1];
const elapsed = (model, engine) => { const start = performance.now(); model.evaluate(engine); return performance.now() - start; };
const timings = [];
// Correctness work above warms both implementations, followed by an explicit
// same-position warm-up. Alternate each pair to balance GC and scheduler drift.
for (const { id, engine } of large) {
  fast.evaluate(engine); reference.evaluate(engine);
  const before = [], after = [];
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    if (repeat % 2) { after.push(elapsed(fast, engine)); before.push(elapsed(reference, engine)); }
    else { before.push(elapsed(reference, engine)); after.push(elapsed(fast, engine)); }
  }
  timings.push({ id, nodes: engine.validPositions.length, beforeMs: before, afterMs: after,
    beforeMedianMs: median(before), afterMedianMs: median(after),
    speedup: median(before) / median(after) });
}
const totals = Array.from({ length: repeats }, (_, i) => ({
  before: timings.reduce((sum, row) => sum + row.beforeMs[i], 0),
  after: timings.reduce((sum, row) => sum + row.afterMs[i], 0) }));
const aggregate = { beforeMedianMs: median(totals.map(x => x.before)), afterMedianMs: median(totals.map(x => x.after)),
  beforeP95Ms: p95(timings.flatMap(x => x.beforeMs)), afterP95Ms: p95(timings.flatMap(x => x.afterMs)),
  minCaseSpeedup: Math.min(...timings.map(x => x.speedup)), maxCaseSpeedup: Math.max(...timings.map(x => x.speedup)) };
aggregate.speedup = aggregate.beforeMedianMs / aggregate.afterMedianMs;
aggregate.improvementPercent = 100 * (1 - aggregate.afterMedianMs / aggregate.beforeMedianMs);
for (const [path, digest] of Object.entries(sources)) assert.equal(hash(await readFile(path)), digest, `Source changed during check: ${path}`);
const report = { status: "PASS_MULTIPLAYER_EMPTY_RELATION_EQUIVALENCE", createdAt: new Date().toISOString(),
  command: [process.execPath, ...process.argv.slice(1)], node: process.version, cpu: cpus()[0]?.model,
  sourceSha256: sources, probesSha256: hash(probeBytes), fixturesSha256: hash(fixtureBytes), assetSha256: hash(asset),
  correctness: { positions: rows.length, frozenPythonProbes: positions.length, largePositions: large.length,
    large631NodePositions: large.filter(x => x.engine.validPositions.length === 631).length,
    finalHiddenAndAllLogitsBitIdentical: true, valuePassAndPriorsBitIdentical: true, inputRuleStatePreserved: true,
    hiddenValues, pointValues, maxProbabilityError, maxLogitError, maxValueError, rows },
  timing: { repeats, order: "alternating within identical-input pairs after both implementations warm", totals, aggregate, cases: timings },
  boundaries: ["Inference only; excludes model fetch/load, Worker roundtrip and search.",
    "Fixed desktop Node inputs; does not establish a universal one-second browser or device bound.",
    "No move or nonempty relation pruning; only finite-weight no-bias projections of empty rows are omitted."] };
await writeFile(outputFile, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, ...report.correctness, rows: undefined, timing: aggregate, outputFile }));
