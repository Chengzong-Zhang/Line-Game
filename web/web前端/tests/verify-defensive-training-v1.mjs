import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, relative, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { GameEngine } from "../GameEngine.js";
import { serializeEngineState } from "../AIStateProtocol.js";
import { saveState } from "../AIEngine.js";
import { assertCompletedTrainingLabel, compareDefensiveValues, defensiveTrainingLabel,
  requiredTrainingDepth, rootConnectedAttackChain } from "../DefensiveTrainingTeacher.js";
import { auditDefensiveReplyCoverage, nativeReplySearchEngine } from "../DefensiveReplyCoverage.js";
import { fastPolicyCandidates } from "../MultiplayerSearch.js";
import { assertSourceBoundDefensiveSample, defensiveDataMain, engineFromTrainingState, SOURCES } from "../../tools/defensive-training-data-v1.mjs";
import { defensiveTrainMain, loadDefensiveDataset } from "../../tools/train-defensive-policy-v1.mjs";
import { atomic, lease, readJson, root, sealed, sha, unseal } from "../../tools/neural-posttraining-data-v2.mjs";
import { dataMain as retiredDataMain } from "../../tools/neural-posttraining-data.mjs";
import { dataMain as retiredDataMainV2 } from "../../tools/neural-posttraining-data-v2.mjs";

const PREFIX = [[2, 0], [3, 1], [0, 1], [0, 4]];
// Load the accepted frozen v2 teacher from Git without altering its source or
// importing its data. Resolve its three relative imports to the same engine.
let previousSource = execFileSync("git", ["show", "a41f5773673d2290db1cbbab2e282fb83ac1b77a:web/web前端/DefensiveTrainingTeacher.js"],
  { cwd: root, encoding: "utf8" });
for (const name of ["GameEngine.js?v=20261029-unified-r1", "AIEngine.js?v=20261029-unified-r1", "DefensiveReplyCoverage.js"])
  previousSource = previousSource.replace(`"./${name}"`, JSON.stringify(new URL(`../${name}`, import.meta.url).href));
const previousTeacher = (await import(`data:text/javascript;base64,${Buffer.from(previousSource).toString("base64")}`)).defensiveTrainingLabel;
// Every current static or literal dynamic relative import must be in the
// manually maintained dataset source list. Node built-ins are outside it.
for (const path of SOURCES) {
  const content = await readFile(resolve(root, path), "utf8");
  const imports = /\b(?:import|export)\s+(?:[^;"']*?\s+from\s*)?["'](\.[^"']+)["']|\bimport\s*\(\s*["'](\.[^"']+)["']\s*\)/gs;
  for (const match of content.matchAll(imports)) {
    const target = relative(root, resolve(dirname(resolve(root, path)), (match[1] ?? match[2]).split("?")[0])).replaceAll("\\", "/");
    assert.ok(SOURCES.includes(target), `${path} has unbound relative source ${target}`);
  }
}
function position(rulesVersion = "territory-v3", prefix = PREFIX) {
  const engine = new GameEngine({ gridSize: 5, playerCount: 2, rulesVersion, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const point of prefix) assert.equal(engine.playMove(point).success, true);
  return engine;
}
const receipts = [];
// The historic auto-skip counterexample must extend beyond four actions;
// full-window alpha-beta and unpruned search must yield the same root vectors.
const counterexample = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: "triangle",
  rulesVersion: "territory-v3", deferTerritoryUpdates: true });
counterexample._isReplayingBatch = true;
for (const point of [[1, 0], [0, 4], [1, 2], [3, 0]]) assert.equal(counterexample.playMove(point).success, true);
const counterexampleBefore = serializeEngineState(counterexample);
assert.deepEqual(serializeEngineState(nativeReplySearchEngine(counterexample)), counterexampleBefore);
const custom = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: "triangle",
  initialPositions: { BLACK: [0, 0], WHITE: [4, 0] }, startPlayer: "BLACK",
  turnOrder: ["BLACK", "WHITE"], protectionRule: "duel-first-unprotected-v1",
  rulesVersion: "territory-v3", deferTerritoryUpdates: true });
assert.deepEqual(serializeEngineState(nativeReplySearchEngine(custom)), serializeEngineState(custom));
const rootOnly = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: "triangle",
  initialRoots: { BLACK: [[0, 4]], WHITE: [[4, 0]] }, rulesVersion: "territory-v3", deferTerritoryUpdates: true });
assert.equal(rootOnly.hasCustomInitialPositions, false);
assert.deepEqual(serializeEngineState(nativeReplySearchEngine(rootOnly)), serializeEngineState(rootOnly));
const rootOnlyRebuilt = engineFromTrainingState(serializeEngineState(rootOnly));
assert.deepEqual(serializeEngineState(nativeReplySearchEngine(rootOnlyRebuilt)), serializeEngineState(rootOnly));
const rootOnlyLabel = defensiveTrainingLabel(rootOnly, { maxNodes: 10000, timeMs: 5000 });
const rebuiltLabel = defensiveTrainingLabel(rootOnlyRebuilt, { maxNodes: 10000, timeMs: 5000 });
assert.equal(rootOnlyLabel.status, "COMPLETE_LABEL");
assert.equal(rebuiltLabel.status, "COMPLETE_LABEL");
assert.deepEqual(rootOnlyLabel.label.moves, rebuiltLabel.label.moves);
const extended = defensiveTrainingLabel(counterexample, { maxNodes: 10000, timeMs: 5000 });
const extendedFull = defensiveTrainingLabel(counterexample, { maxNodes: 10000, timeMs: 5000, pruning: false });
assert.equal(extended.status, "COMPLETE_LABEL");
assert.equal(extendedFull.status, "COMPLETE_LABEL");
const independent = auditDefensiveReplyCoverage(counterexample, { depth: 4, extendUntilReplies: true,
  maxNodes: 10000, timeMs: 5000 });
assert.equal(independent.complete, true);
assert.ok(independent.observed.maxReachedPly > 4);
assert.ok(independent.observed.nonterminalMinActions.WHITE >= 2);
assert.ok(extended.search.cutoffs > 0, "The production search must actually prune a branch");
assert.ok(extended.search.nodes < independent.nodes - 1, "No unpruned coverage is run before the value search");
assert.equal(Object.hasOwn(extended.search, "coverage"), false);
assert.ok(extended.search.visited.firstCutoff.skippedActions > 0);
assert.ok(compareDefensiveValues(extended.search.visited.firstCutoff.alpha, extended.search.visited.firstCutoff.beta) >= 0);
const witnessReplay = nativeReplySearchEngine(counterexample), witnessCounts = { BLACK: 0, WHITE: 0 };
for (const { actor, point } of extended.search.visited.twoRoundWitness.actions) {
  assert.equal(witnessReplay.currentPlayer, actor);
  assert.equal((point === null ? witnessReplay.skipTurn() : witnessReplay.playMove(point)).success, true);
  witnessCounts[actor]++;
}
assert.deepEqual(witnessCounts, extended.search.visited.twoRoundWitness.counts);
assert.equal(witnessReplay.gameOver, extended.search.visited.twoRoundWitness.terminal);
assert.ok(witnessCounts.WHITE >= 2);
const previous = previousTeacher(counterexample, { maxNodes: 10000, timeMs: 5000 });
assert.equal(previous.status, "COMPLETE_LABEL");
assert.deepEqual(extended.label.moves, previous.label.moves, "The new search preserves the frozen v2 horizon values");
assert.deepEqual(extended.label.moves, extendedFull.label.moves);
const exactNodeBudget = defensiveTrainingLabel(counterexample, { maxNodes: extended.search.nodes, timeMs: 5000 });
assert.equal(exactNodeBudget.status, "COMPLETE_LABEL");
assert.deepEqual(exactNodeBudget.label.moves, extended.label.moves);
const oneNodeShort = defensiveTrainingLabel(counterexample, { maxNodes: extended.search.nodes - 1, timeMs: 5000 });
assert.equal(oneNodeShort.status, "NO_LABEL_INCOMPLETE_SEARCH");
assert.equal(oneNodeShort.search.incompleteReason, "NODE_BUDGET");
assert.deepEqual(serializeEngineState(counterexample), counterexampleBefore);
const cappedSearch = defensiveTrainingLabel(counterexample, { maxNodes: 10000, timeMs: 5000,
  pruning: false, maxPly: 4 });
assert.equal(cappedSearch.status, "NO_LABEL_INCOMPLETE_SEARCH");
assert.equal(cappedSearch.search.incompleteReason, "PLY_LIMIT");
assert.equal(cappedSearch.label, null);
assert.deepEqual(serializeEngineState(counterexample), counterexampleBefore);
// Native complete games ending before the three-action floor cannot receive a label.
const endgamePath = [[1, 0], [2, 0], [0, 2], [1, 1], [1, 2], [0, 4], [1, 3], [3, 1]];
for (const length of [7, 8]) {
  const endgame = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: "triangle",
    rulesVersion: "territory-v3", deferTerritoryUpdates: true });
  endgame._isReplayingBatch = true;
  for (const point of endgamePath.slice(0, length)) assert.equal(endgame.playMove(point).success, true);
  const before = saveState(endgame), terminalResult = defensiveTrainingLabel(endgame, { maxNodes: 10000, timeMs: 5000 });
  assert.equal(terminalResult.status, "NO_LABEL_INSUFFICIENT_ACTUAL_DEPTH");
  assert.equal(terminalResult.label, null);
  assert.equal(terminalResult.search.timedOut, false);
  assert.equal(terminalResult.search.maxReachedPly, 9 - length);
  assert.deepEqual(saveState(endgame), before);
}
const passed = position("territory-v3", []);
assert.equal(passed.skipTurn().success, true);
const passSearch = defensiveTrainingLabel(passed, { maxNodes: 10000, timeMs: 5000 });
assert.equal(passSearch.status, "COMPLETE_LABEL");
const afterPass = nativeReplySearchEngine(passed);
assert.equal(afterPass.skipTurn().success, true);
assert.equal(afterPass.gameOver, true);
afterPass._updateTerritories();
const actorArea = afterPass.cachedTerritories[passed.currentPlayer].area;
const maximum = Math.max(...afterPass.activePlayers.map(player => afterPass.cachedTerritories[player].area));
const expectedOutcome = actorArea < maximum ? -1
  : afterPass.activePlayers.filter(player => afterPass.cachedTerritories[player].area === maximum).length === 1 ? 1 : 0;
assert.equal(passSearch.label.moves.find(move => move.point === null).value[0], expectedOutcome);
assert.equal(passSearch.search.visited.minTerminalPly, 1);
const skipThree = new GameEngine({ gridSize: 5, playerCount: 3, boardShape: "triangle",
  rulesVersion: "territory-v3", deferTerritoryUpdates: true });
skipThree._isReplayingBatch = true;
for (const point of [[1, 0], [0, 2], [2, 0], [1, 2], [1, 1]]) assert.equal(skipThree.playMove(point).success, true);
assert.equal(skipThree.currentPlayer, "PURPLE");
const skipBefore = serializeEngineState(skipThree);
const skipBranch = nativeReplySearchEngine(skipThree);
assert.equal(skipBranch.playMove([2, 1]).success, true);
assert.equal(skipBranch.gameOver, false);
assert.equal(skipBranch.currentPlayer, "WHITE", "Automatic BLACK skip is not an action");
const skipLabel = defensiveTrainingLabel(skipThree, { maxNodes: 10000, timeMs: 5000 });
const skipFull = defensiveTrainingLabel(skipThree, { maxNodes: 10000, timeMs: 5000, pruning: false });
assert.equal(skipLabel.status, "COMPLETE_LABEL");
assert.equal(skipLabel.search.visited.nonterminalLeaves, 0, "This native multiplayer fixture reaches only terminal visited leaves");
assert.equal(skipLabel.search.visited.terminalMinActions.BLACK, 0);
assert.deepEqual(skipLabel.label.moves, skipFull.label.moves);
assert.deepEqual(serializeEngineState(skipThree), skipBefore);
for (const rulesVersion of ["territory-v2", "territory-v3"]) {
  const engine = position(rulesVersion), before = saveState(engine);
  assert.equal(requiredTrainingDepth(engine), 4, "Two opposing actual turns need four plies, beyond the mandatory floor of three");
  for (const depth of [0, 1, 2, 3]) assert.throws(() => defensiveTrainingLabel(engine, { depth }), /completed depth >= 4/);
  const result = defensiveTrainingLabel(engine, { maxNodes: 10000, timeMs: 5000 });
  assert.equal(result.status, "COMPLETE_LABEL");
  assert.equal(result.search.completedDepth, 4);
  assert.ok(result.search.maxReachedPly >= 4);
  assert.equal(result.search.visited.scope, "visited-leaves-and-pruned-bounds");
  assert.ok(result.search.visited.twoRoundWitness.counts.WHITE >= 2);
  if (result.search.visited.nonterminalMinActions) assert.ok(result.search.visited.nonterminalMinActions.WHITE >= 2);
  assert.equal(result.search.rootActionsCompleted, engine.getLegalMoves().length + 1);
  assert.equal(result.search.candidateCap, null);
  assert.deepEqual(result.label.moves[0].point, [2, 1], "The complete teacher must choose the real rooted cut-chain setup");
  assert.equal(result.label.moves[0].target, 1);
  assert.ok(result.label.moves[0].value[5] > 0, "The winning continuation must retain its attacking node on a root-connected edge path");
  assert.deepEqual(saveState(engine), before, "Teacher changed source board, edges, history or cached score");
  const exhaustive = defensiveTrainingLabel(engine, { maxNodes: 10000, timeMs: 5000, pruning: false });
  assert.deepEqual(exhaustive.label.moves, result.label.moves, "Alpha-beta must preserve every exact root action vector");
  const frozen = previousTeacher(engine, { maxNodes: 10000, timeMs: 5000 });
  assert.equal(frozen.status, "COMPLETE_LABEL");
  assert.deepEqual(frozen.label.moves, result.label.moves, "Frozen v2 and v3 must agree on exact root vectors");
  const incomplete = defensiveTrainingLabel(engine, { maxNodes: 4, timeMs: 5000 });
  assert.equal(incomplete.status, "NO_LABEL_INCOMPLETE_SEARCH");
  assert.equal(incomplete.label, null);
  assert.equal(incomplete.search.completedDepth, 0);
  assert.equal(incomplete.search.incompleteReason, "NODE_BUDGET");
  assert.equal(incomplete.search.timedOut, false);
  const noTime = defensiveTrainingLabel(engine, { maxNodes: 10000, timeMs: 0 });
  assert.equal(noTime.search.incompleteReason, "TIME_BUDGET");
  assert.equal(noTime.search.timedOut, true);
  assert.deepEqual(saveState(engine), before);
  for (const changes of [{ completedDepth: 1 }, { completedDepth: 2 }, { completedDepth: 3 },
    { complete: false }, { timedOut: true }, { candidateCap: 20 }, { allRootScoresExact: false }]) {
    const corrupt = structuredClone(result.label); Object.assign(corrupt.search, changes);
    assert.throws(() => assertCompletedTrainingLabel(corrupt), /Training label rejected/);
  }
  const bound = { sourceState: serializeEngineState(engine), label: structuredClone(result.label) };
  const sourceFeatures = new Map(fastPolicyCandidates(engine).map(move => [move.point.join(","), move.features]));
  bound.label.moves.forEach(move => { move.features = [...(move.point === null ? Array(16).fill(0)
    : sourceFeatures.get(move.point.join(","))), Number(move.point === null)]; });
  bound.sourceStateHash = sha(JSON.stringify(bound.sourceState));
  assertSourceBoundDefensiveSample(bound);
  assertSourceBoundDefensiveSample(bound, { maxVerificationNodes: result.search.nodes, verificationTimeMs: 5000 });
  assert.throws(() => assertSourceBoundDefensiveSample(bound,
    { maxVerificationNodes: result.search.nodes - 1, verificationTimeMs: 5000 }), /budget insufficient/);
  const forged = structuredClone(bound);
  if (forged.label.search.visited.nonterminalMinActions) {
    forged.label.search.visited.nonterminalMinActions.WHITE++;
    assert.throws(() => assertSourceBoundDefensiveSample(forged), /search receipt disagrees/);
  }
  const forgedValues = structuredClone(bound);
  forgedValues.label.moves.forEach(move => { move.value[0]++; });
  assert.throws(() => assertSourceBoundDefensiveSample(forgedValues), /root values disagree/);
  const forgedDepth = structuredClone(bound);
  forgedDepth.label.search.maxReachedPly++;
  assert.throws(() => assertSourceBoundDefensiveSample(forgedDepth), /search receipt disagrees/);
  const forgedNodes = structuredClone(bound);
  forgedNodes.label.search.nodes++;
  assert.throws(() => assertSourceBoundDefensiveSample(forgedNodes), /search receipt disagrees/);
  const forgedWitness = structuredClone(bound);
  forgedWitness.label.search.visited.twoRoundWitness.actions.at(-1).point = [99, 99];
  assert.throws(() => assertSourceBoundDefensiveSample(forgedWitness), /search receipt disagrees/);
  const forgedFeatures = structuredClone(bound);
  forgedFeatures.label.moves[0].features[0]++;
  assert.throws(() => assertSourceBoundDefensiveSample(forgedFeatures), /features disagree/);
  assert.throws(() => assertSourceBoundDefensiveSample(bound, { maxVerificationNodes: 0 }), /budget insufficient/);
  for (const mutation of [label => { label.moves[0].target = NaN; },
    label => { label.moves[0].target = Infinity; },
    label => { label.moves[0].point = label.moves[1].point; },
    label => { label.moves[0].point = [99, 99]; },
    label => { label.moves.forEach(move => { move.target = 0; }); label.moves.at(-1).target = 1; },
    label => { label.actor = "MISSING"; },
    label => { label.activePlayers = ["BLACK", "BLACK"]; }]) {
    const corrupt = structuredClone(result.label); mutation(corrupt);
    assert.throws(() => assertCompletedTrainingLabel(corrupt), /Training label rejected/);
  }
  receipts.push({ rulesVersion, completedDepth: result.search.completedDepth,
    rootActions: result.search.rootActionsCompleted, nodes: result.search.nodes, exactAlphaBetaParity: true });
}
// Defense dominates speculative attack under the documented lexicographic
// value. No amount of distant coverage/capture can buy an additional own loss.
assert.ok(compareDefensiveValues([0,0,0,0,0,0,0,3,4], [0,-1,0,0,0,15,15,50,50]) > 0);
assert.ok(compareDefensiveValues([0,0,0,0,0,0,0,3,4], [0,0,-1,0,0,15,15,50,50]) > 0);
const connected = position();
assert.equal(connected.playMove([2, 1]).success, true);
const attackPath = [[2, 1]];
assert.deepEqual(rootConnectedAttackChain(connected, "BLACK", attackPath), { connectedCuts: 1, uninterrupted: true });
connected.edges.BLACK.clear();
assert.deepEqual(rootConnectedAttackChain(connected, "BLACK", attackPath), { connectedCuts: 0, uninterrupted: false },
  "Physically nearby nodes without real edges must not earn unbroken-chain credit");
const three = new GameEngine({ gridSize: 5, playerCount: 3, rulesVersion: "territory-v3", deferTerritoryUpdates: true });
assert.equal(requiredTrainingDepth(three), 6);
assert.throws(() => defensiveTrainingLabel(three, { depth: 3 }), /completed depth >= 6/);
const inputState = serializeEngineState(position());
assert.deepEqual(serializeEngineState(engineFromTrainingState(inputState)), inputState);
assert.throws(() => engineFromTrainingState({ ...inputState, historyHashes: [] }), /full grid/);

await assert.rejects(retiredDataMain([]), /preserved historical training/);
await assert.rejects(retiredDataMainV2([]), /preserved historical training/);
for (const name of ["train-three-player-ai.mjs", "train-hex-player-ai.mjs", "run-hex-distillation-v3.mjs"]) {
  const child = spawnSync(process.execPath, [resolve(root, "web/tools", name)], { cwd: root, encoding: "utf8" });
  assert.notEqual(child.status, 0); assert.match(child.stderr, /RETIRED_SHALLOW_TRAINING_PROTOCOL|preserved historical training/);
}

// All fault fixtures are tiny and local. Finished samples are adopted by hash
// after an interruption, and finished optimizer updates are not repeated.
const testRoot = await mkdtemp(resolve(tmpdir(), "lifeline-defensive-training-"));
const input = resolve(testRoot, "input.json"), data = resolve(testRoot, "data"), model = resolve(testRoot, "model"), cleanModel = resolve(testRoot, "clean-model");
await writeFile(input, JSON.stringify([{ id: "train", split: "train", state: inputState },
  { id: "validation", split: "validation", state: serializeEngineState(position("territory-v2")) }]));
const dataArgs = ["--input", input, "--run-root", data, "--max-new-units", "10", "--time-ms-per-label", "5000", "--max-nodes-per-label", "10000"];
assert.equal(await defensiveDataMain([...dataArgs, "--fault-after-sample-write"]), 79);
const committedSample = await readFile(resolve(data, "samples/train.json"));
assert.equal(await defensiveDataMain(dataArgs), 0);
assert.deepEqual(await readFile(resolve(data, "samples/train.json")), committedSample, "Resume must adopt the complete unindexed label without recomputation");
const manifest = await readFile(resolve(data, "manifest.json"));
assert.equal(await defensiveDataMain(dataArgs), 0);
assert.deepEqual(await readFile(resolve(data, "manifest.json")), manifest);
const loaded = await loadDefensiveDataset(data);
assert.equal(loaded.samples.length, 2);
const driftedManifest = JSON.parse(manifest);
driftedManifest.source_hashes["web/web前端/RootModeSearch.js"] = "0".repeat(64);
await writeFile(resolve(data, "manifest.json"), JSON.stringify(driftedManifest));
await assert.rejects(loadDefensiveDataset(data), /source drift: web\/web前端\/RootModeSearch\.js/);
await writeFile(resolve(data, "manifest.json"), manifest);
for (const row of loaded.samples) assertCompletedTrainingLabel(row.label);
// The consumer must reject a newly sealed/hash-matched label whose probability
// mass has been moved to a worse action. Integrity alone is insufficient.
const badSample = unseal(JSON.parse(committedSample));
badSample.label.moves.forEach(move => { move.target = 0; }); badSample.label.moves.at(-1).target = 1;
await atomic(resolve(data, "samples/train.json"), sealed(badSample));
const badManifest = JSON.parse(manifest);
badManifest.samples[0].sha256 = sha(await readFile(resolve(data, "samples/train.json")));
await writeFile(resolve(data, "manifest.json"), `${JSON.stringify(badManifest)}\n`);
await assert.rejects(loadDefensiveDataset(data), /equal mass only to exact best defensive vectors/);
await writeFile(resolve(data, "samples/train.json"), committedSample);
await writeFile(resolve(data, "manifest.json"), manifest);
const trainArgs = ["--data-root", data, "--run-root", model, "--updates", "3", "--max-new-units", "10"];
assert.equal(await defensiveTrainMain([...trainArgs, "--fault-after-checkpoint"]), 79);
assert.equal(unseal(await readJson(resolve(model, "checkpoint.json"))).step, 1);
assert.equal(await defensiveTrainMain(trainArgs), 0);
assert.equal(await defensiveTrainMain(["--data-root", data, "--run-root", cleanModel, "--updates", "3", "--max-new-units", "10"]), 0);
assert.deepEqual(unseal(await readJson(resolve(model, "checkpoint.json"))).weights,
  unseal(await readJson(resolve(cleanModel, "checkpoint.json"))).weights, "Interrupted/resumed fitting must equal a clean run");
assert.equal((await readJson(resolve(model, "candidate.json"))).runtime_admitted, false);
await writeFile(resolve(model, "PAUSE"), "test pause");
assert.equal(await defensiveTrainMain(trainArgs), 0, "A completed run must remain completed without repeating an update");
const paused = resolve(testRoot, "paused"); await mkdir(paused);
await writeFile(resolve(paused, "PAUSE"), "test pause");
assert.equal(await defensiveTrainMain(["--data-root", data, "--run-root", paused]), 75);
assert.equal(unseal(await readJson(resolve(paused, "checkpoint.json"))).step, 0);
const guard = await lease(paused);
try { await assert.rejects(defensiveTrainMain(["--data-root", data, "--run-root", paused]), { code: "EADDRINUSE" }); }
finally { await new Promise(done => guard.close(done)); }
const cp = unseal(await readJson(resolve(model, "checkpoint.json"))); cp.weights[0]++;
await atomic(resolve(model, "checkpoint.json"), { ...sealed(cp), integrity: "corrupt" });
await assert.rejects(defensiveTrainMain(trainArgs), /Corrupt evidence integrity/);
const legacy = resolve(testRoot, "legacy"); await mkdir(legacy);
await writeFile(resolve(legacy, "manifest.json"), JSON.stringify({ schema: "lifeline-web-distillation-dataset-v1" }));
await assert.rejects(loadDefensiveDataset(legacy), /rejects old shallow/);
console.log(JSON.stringify({ status: "PASS_BOUNDED_TEACHER_AND_RECOVERY_ONLY", receipts,
  tests: ["completed-depth-floor", "actual-second-reply-horizon", "full-root-PASS", "exact-alpha-beta-parity",
    "source-unchanged", "incomplete-no-label", "root-edge-continuity", "defense-first", "retired-entry-gates", "best-vector-target-mass",
    "incremental-sample-adoption", "resume-clean-parity", "pause", "duplicate-worker", "corruption-rejected", "legacy-dataset-rejected"],
  fixtureRoot: testRoot, trainedProductionModels: 0, strengthVerified: false }));
