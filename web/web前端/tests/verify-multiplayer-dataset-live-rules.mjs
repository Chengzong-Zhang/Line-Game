import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import LiveEngine from "../GameEngine.js";

// Read-only independent replay comparison. It never resumes data generation,
// changes frozen inputs, reruns training, or promotes a trained model.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const dataRoot = resolve(process.argv[2] ?? resolve(root, "local_artifacts/multiplayer-20261022/data-v2"));
const reportPath = process.argv[3] ? resolve(process.argv[3]) : null;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const unseal = (value) => {
  const { integrity, ...body } = value;
  assert.equal(integrity, hash(JSON.stringify(body)), "sealed data corruption");
  return body;
};
const sources = [fileURLToPath(new URL("../GameEngine.js", import.meta.url)), resolve(dataRoot, "frozen/GameEngine.js"), fileURLToPath(import.meta.url)];
const sourceHashes = Object.fromEntries(await Promise.all(sources.map(async (path) => [relative(root, path).replaceAll("\\", "/"), hash(await readFile(path))])));
const FrozenEngine = (await import(pathToFileURL(resolve(dataRoot, "frozen/GameEngine.js")).href)).GameEngine;
const manifestPath = resolve(dataRoot, "manifest.json"), manifestBytes = await readFile(manifestPath);
const manifest = unseal(JSON.parse(manifestBytes));
assert.equal(manifest.status, "COMPLETE", "final dataset must be complete before this comparison");
const ruleState = (engine) => ({
  gridSize: engine.gridSize, playerCount: engine.playerCount, boardShape: engine.boardShape,
  rulesVersion: engine.rulesVersion, initialPositions: engine.initialPositions, startPlayer: engine.startPlayer,
  grid: [...engine.grid].sort(([a], [b]) => a.localeCompare(b)),
  edges: Object.fromEntries(engine.activePlayers.map((p) => [p, [...engine.edges[p]].sort()])),
  historyHashes: [...engine.historyHashes].sort(), currentPlayer: engine.currentPlayer,
  gameOver: engine.gameOver, consecutiveSkips: engine.consecutiveSkips,
  resignedPlayers: [...engine.resignedPlayers].sort(), turnCount: engine.turnCount,
  positionRevision: engine.positionRevision,
});
const finalScores = (engine) => {
  // Force the authoritative scorer, independently of constructor/restore cache.
  engine._updateTerritories();
  return Object.fromEntries(engine.activePlayers.map((p) => [p, structuredClone(engine.cachedTerritories[p])]));
};
const outcome = (engine, scores) => {
  if (!engine.gameOver) return null;
  const areas = Object.fromEntries(engine.activePlayers.map((p) => [p, scores[p].area]));
  const alive = engine.activePlayers.filter((p) => !engine.resignedPlayers.has(p));
  const max = Math.max(...alive.map((p) => areas[p])), leaders = alive.filter((p) => areas[p] === max);
  return { scores: areas, leaders, shares: Object.fromEntries(engine.activePlayers.map((p) => [p, leaders.includes(p) ? 1 / leaders.length : 0])) };
};
const episodeIds = new Set(), splits = new Map(), depths = {}, behaviors = {}, stateSplits = new Map();
let actions = 0, episodes = 0, terminal = 0, samples = 0, oneHotTargets = 0, canonicalScoringChecks = 0;
for (const record of manifest.episodes) {
  assert.ok(!episodeIds.has(record.id)); episodeIds.add(record.id);
  const bytes = await readFile(resolve(dataRoot, record.path)); assert.equal(hash(bytes), record.sha256);
  const episode = unseal(JSON.parse(bytes)); assert.equal(episode.id, record.id); assert.equal(episode.split, record.split);
  const options = { gridSize: episode.gridSize, playerCount: episode.playerCount, boardShape: episode.boardShape,
    rulesVersion: "territory-v2", deferTerritoryUpdates: true };
  const live = new LiveEngine(options), frozen = new FrozenEngine(options);
  live._isReplayingBatch = true; frozen._isReplayingBatch = true;
  assert.deepEqual(ruleState(live), ruleState(frozen));
  for (const [index, action] of episode.actions.entries()) {
    assert.equal(live.currentPlayer, action.player, `${record.id}/${index}: live current player`);
    assert.equal(frozen.currentPlayer, action.player, `${record.id}/${index}: frozen current player`);
    const a = action.point === null ? live.skipTurn() : live.playMove(action.point);
    const b = action.point === null ? frozen.skipTurn() : frozen.playMove(action.point);
    assert.equal(a.success, true, `${record.id}/${index}: live rejected action ${a.reason}`);
    assert.equal(b.success, true, `${record.id}/${index}: frozen rejected action ${b.reason}`);
    assert.equal(a.reason, b.reason);
    assert.deepEqual(ruleState(live), ruleState(frozen), `${record.id}/${index}: live/frozen rule-state divergence`);
    actions++;
  }
  assert.equal(live.gameOver, episode.terminal); assert.equal(episode.truncated, !episode.terminal);
  const liveScores = finalScores(live), frozenScores = finalScores(frozen);
  assert.deepEqual(liveScores, frozenScores, `${record.id}: authoritative final scoring divergence`);
  assert.deepEqual(outcome(live, liveScores), episode.outcome, `${record.id}: stored terminal result differs from authoritative replay`);
  if (live.gameOver) { assert.equal(live.getWinner(), frozen.getWinner()); terminal++; }
  canonicalScoringChecks++;
  for (const sample of episode.samples) {
    const stateHash = hash(JSON.stringify(sample.state));
    const prior = stateSplits.get(stateHash) ?? new Set(); prior.add(episode.split); stateSplits.set(stateHash, prior);
    assert.ok(!splits.has(episode.id) || splits.get(episode.id) === episode.split); splits.set(episode.id, episode.split);
    depths[sample.teacher.completedDepth] = (depths[sample.teacher.completedDepth] ?? 0) + 1;
    behaviors[sample.behavior] = (behaviors[sample.behavior] ?? 0) + 1;
    oneHotTargets += Number(sample.target.filter((p) => p === 1).length === 1 && sample.target.every((p) => p === 0 || p === 1));
    samples++;
  }
  episodes++;
}
const checkpoint = unseal(await readJson(resolve(dataRoot, "checkpoint.json")));
let migratedEpisodes = 0, migratedActions = 0, migratedPrefixSteps = 0;
if (checkpoint.migration) {
  const previousRoot = checkpoint.migration.source;
  const previous = unseal(await readJson(resolve(previousRoot, "checkpoint.json")));
  assert.equal(previous.identity, checkpoint.migration.identity);
  for (const record of previous.completed) {
    const original = await readFile(resolve(previousRoot, record.path)), reused = await readFile(resolve(dataRoot, record.path));
    assert.equal(hash(original), record.sha256); assert.equal(hash(reused), record.sha256, "a completed migrated episode was rewritten");
    assert.ok(manifest.episodes.some((current) => current.id === record.id && current.sha256 === record.sha256));
    migratedEpisodes++; migratedActions += unseal(JSON.parse(original)).actions.length;
  }
  if (previous.current) for (let i = 0; i < previous.current.count; i++) {
    const path = `steps/${previous.current.id}/${String(i).padStart(5, "0")}.json`;
    assert.equal(hash(await readFile(resolve(previousRoot, path))), hash(await readFile(resolve(dataRoot, path))), "a committed migrated action was rewritten");
    migratedPrefixSteps++;
  }
}
assert.equal(episodes, manifest.config.playerCounts.length * manifest.config.sizes.length * manifest.config.replicas);
assert.equal(hash(await readFile(manifestPath)), hash(manifestBytes), "dataset manifest changed during audit");
for (const path of sources) assert.equal(hash(await readFile(path)), sourceHashes[relative(root, path).replaceAll("\\", "/")], "rule source changed during audit");
const report = { status: "PASS_FROZEN_LIVE_DATASET_REPLAY", dataRoot, datasetIdentity: manifest.identity,
  manifestSha256: hash(manifestBytes), sourceHashes, episodes, actions, terminal, truncated: episodes - terminal,
  canonicalScoringChecks, samples, oneHotTargets, teacherCompletedDepth: depths, behaviorCounts: behaviors,
  migration: { completedEpisodesReusedByteForByte: migratedEpisodes, completedActionsReused: migratedActions, inProgressActionsReusedByteForByte: migratedPrefixSteps },
  splitUnit: "whole trajectory", sharedExactStatesAcrossTrajectorySplits: [...stateSplits.values()].filter((s) => s.size > 1).length,
  comparedFields: [...Object.keys(ruleState(new LiveEngine({ gridSize: 5, playerCount: 3, rulesVersion: "territory-v2" }))), "authoritative discrete area", "displayArea", "polygon", "terminal winner", "stored terminal shares"],
  verificationCommand: "node web/web前端/tests/verify-multiplayer-dataset-live-rules.mjs local_artifacts/multiplayer-20261022/data-v2 <new-report-path>",
  boundaries: "Replays all stored actions and checks both rule implementations, terminal scoring, migrated bytes and split metadata. Does not regenerate teacher labels, rerun training, verify strength, or claim independent unseen states across trajectories." };
if (reportPath) await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
console.log(JSON.stringify(report, null, 2));
