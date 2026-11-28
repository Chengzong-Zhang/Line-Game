import assert from "node:assert/strict";
import { readFile, writeFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../GameEngine.js";
import { restoreState } from "../AIEngine.js";
import { deserializeEngineEdges, serializeEngineState } from "../AIStateProtocol.js";
import { MultiplayerRolloutAI } from "../MultiplayerRollout.js";

const [rootArg, outputFile] = process.argv.slice(2);
assert.ok(rootArg && outputFile, "Pass completed overlay root and a new report path.");
const root = resolve(rootArg), repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const inputs = {};
async function bytes(path) { const value = await readFile(path); inputs[path] = hash(value); return value; }
async function read(path, sealed = true) {
  const result = JSON.parse(await bytes(path));
  if (sealed) {
    const { integrity, ...body } = result;
    assert.equal(hash(JSON.stringify(body)), integrity, `Integrity: ${path}`);
    return body;
  }
  return result;
}
const protocol = await read(resolve(root, "protocol.json"));
const identity = hash(JSON.stringify(protocol));
const manifest = await read(resolve(root, "manifest.json"));
const base = await read(resolve(protocol.baseRoot, "manifest.json"));
const progress = await read(resolve(root, "progress.json"));
const verification = await read(resolve(root, "overlay-verification.json"));
assert.equal(protocol.schema, "lifeline-multiplayer-rollout-overlay-v1");
assert.equal(protocol.fixture, false);
assert.equal(protocol.teacher.plies, 24);
assert.equal(protocol.teacher.timeMs, 650);
assert.equal(protocol.teacher.temperature, 0.12);
assert.equal(protocol.copies, 8);
assert.equal(manifest.identity, identity);
assert.equal(progress.identity, identity);
assert.equal(progress.status, "COMPLETE");
assert.equal(verification.identity, identity);
assert.equal(protocol.baseIdentity, base.identity);
assert.equal(protocol.baseManifestSha256, inputs[resolve(protocol.baseRoot, "manifest.json")]);
for (const [path, digest] of Object.entries({ ...protocol.baseFiles, ...protocol.frozen, ...protocol.implementation }))
  assert.equal(hash(await bytes(path)), digest, `Frozen input: ${path}`);
const recoveryPath = resolve(root, "../rollout-overlay-recovery-v1/recovery-report.json");
const recovery = await read(recoveryPath, false);
assert.equal(recovery.status, "PASS_ROLLOUT_OVERLAY_RECOVERY");
assert.equal(recovery.cases.length, 8);
assert.equal(recovery.scriptSha256, protocol.implementation[resolve(repo, "web/tools/train-multiplayer-rollout-overlay.mjs")]);
assert.equal(recovery.librarySha256, protocol.implementation[resolve(repo, "web/tools/multiplayer-data-lib.mjs")]);
assert.equal(recovery.supervisorSha256, hash(await bytes(resolve(repo, "web/tools/supervise-three-player-job.mjs"))));

const originals = new Map(), selections = [], seen = new Set();
for (const record of base.episodes) {
  // Two-player SAC overlays are sealed with Python's canonical float spelling.
  // Their exact bytes are verified against the frozen manifest instead.
  const path = resolve(protocol.baseRoot, record.path), episode = await read(path, record.playerCount >= 3);
  assert.equal(inputs[path], record.sha256);
  assert.equal(episode.samples.length, record.samples);
  originals.set(record.id, { record, episode });
  if (record.playerCount < 3) continue;
  for (const index of [...new Set([Math.floor(episode.samples.length / 2), episode.samples.length - 1])]) {
    const sample = episode.samples[index], stateSha = hash(JSON.stringify(sample.state));
    if (!sample.legal.length || seen.has(stateSha)) continue;
    seen.add(stateSha);
    selections.push({ id: `${record.id}-${index}`, episodeId: record.id, index, stateSha, split: record.split,
      playerCount: record.playerCount, gridSize: record.gridSize, path: record.path, episodeSha256: record.sha256 });
  }
}
assert.deepEqual(selections, protocol.selected, "Reconstructed state selection and inherited split");
assert.equal(selections.length, 176);
assert.equal(progress.progress_units, 176);
assert.equal(progress.total_units, 176);
assert.equal(new Set(selections.map(s => s.episodeId)).size, 88);
const labelFiles = (await readdir(resolve(root, "labels"))).filter(p => p.endsWith(".json"));
assert.deepEqual(labelFiles.sort(), selections.map(s => `${s.id}.json`).sort());

function restore(s) {
  const engine = new GameEngine({ gridSize: s.gridSize, playerCount: s.playerCount, boardShape: s.boardShape,
    startPlayer: s.startPlayer, initialPositions: s.initialPositions, rulesVersion: s.rulesVersion, deferTerritoryUpdates: true });
  restoreState(engine, { grid: new Map(s.gridEntries), edges: deserializeEngineEdges(s, engine.activePlayers),
    historyHashes: new Set(s.historyHashes), resignedPlayers: new Set(s.resignedPlayers ?? []),
    currentPlayer: s.currentPlayer, gameOver: s.gameOver, turnCount: s.turnCount,
    consecutiveSkips: s.consecutiveSkips, positionRevision: s.positionRevision ?? 0,
    cachedTerritories: engine.cachedTerritories });
  return engine;
}
const key = point => point === null ? "PASS" : point.join(",");
const labels = new Map(), counts = {}, replayed = [];
let maxTargetError = 0, maxReplayError = 0, completed = 0, discardedPassMass = 0, teacherSelectedPass = 0;
const replayPlayers = new Set();
for (const selection of selections) {
  const sample = originals.get(selection.episodeId).episode.samples[selection.index];
  const label = await read(resolve(root, "labels", `${selection.id}.json`));
  labels.set(selection.id, label);
  assert.equal(label.identity, identity);
  assert.deepEqual(label.selection, selection);
  const engine = restore(sample.state), before = JSON.stringify(serializeEngineState(engine));
  const legal = engine.getLegalMoves().map(m => engine._keyToIdx.get(key(m.point)));
  assert.deepEqual([...legal].sort((a,b) => a-b), [...sample.legal].sort((a,b) => a-b), `${selection.id}: live mask`);
  const complete = label.stats.completedPhases.some(p => p.rolloutPlies === 24 && p.responsePolicies === 1 && p.roots === legal.length + 1);
  assert.equal(label.teacherSource, complete ? "rollout24-complete" : "medium-fallback");
  assert.equal(label.temperature, complete ? 0.12 : 1);
  if (complete) { completed++; assert.equal(label.stats.partialPhaseDiscarded, false); }
  assert.ok(label.rawScores.length > 0);
  const scoreKeys = label.rawScores.map(m => key(m.point));
  assert.equal(new Set(scoreKeys).size, scoreKeys.length);
  if (complete) assert.deepEqual([...scoreKeys].sort(), ["PASS", ...legal.map(i => key(engine.validPositions[i]))].sort());
  const maximum = Math.max(...label.rawScores.map(m => m.score));
  const weights = label.rawScores.map(m => { assert.ok(Number.isFinite(m.score)); return Math.exp(Math.max(-60, (m.score - maximum) / label.temperature)); });
  const total = weights.reduce((a,b) => a+b, 0), target = Array(sample.target.length).fill(0);
  let pass = 0;
  label.rawScores.forEach((move, i) => {
    if (move.point === null) { pass += weights[i] / total; return; }
    const index = engine._keyToIdx.get(key(move.point));
    assert.ok(legal.includes(index), `${selection.id}: raw score action legality`);
    target[index] += weights[i] / total;
  });
  const placementTotal = target.reduce((a,b) => a+b, 0);
  assert.ok(placementTotal > 0);
  assert.equal(label.target.length, target.length);
  label.target.forEach((value, i) => {
    assert.ok(Number.isFinite(value) && value >= 0 && (legal.includes(i) || value === 0));
    maxTargetError = Math.max(maxTargetError, Math.abs(value - target[i] / placementTotal));
  });
  assert.ok(Math.abs(pass - label.discardedPassMass) < 1e-12);
  assert.equal(label.teacherSelectedPass, label.rawScores[0].point === null);
  discardedPassMass += pass; teacherSelectedPass += Number(label.teacherSelectedPass);
  const cell = `${selection.playerCount}/${selection.gridSize}/${label.teacherSource}`;
  counts[cell] = (counts[cell] ?? 0) + 1;
  // Deterministic replay of up to one completed production label per player
  // count. Never launch another data worker or redo uncommitted timed labels.
  if (complete && !replayPlayers.has(selection.playerCount)) {
    const v4 = engine.playerCount === 3 && [5,7,9].includes(engine.gridSize);
    const asset = engine.playerCount === 3 ? (v4 ? "three-player-search-v4-round12.json" : "three-player-policy-v1.json") : "hex-player-policy-v1.json";
    const spec = await read(resolve(root, "runtime", asset), false);
    assert.equal(hash(await readFile(resolve(repo, "web/web前端/MultiplayerRollout.js"))), protocol.frozen[resolve(root, "runtime/MultiplayerRollout.js")]);
    const teacher = new MultiplayerRolloutAI({ basePolicy: spec, responsePolicies: [spec], rolloutPlies: 24,
      timeMs: Infinity, minimumImprovement: 0 });
    const result = teacher.getTopMoves(engine, engine.currentPlayer, engine.validPositions.length + 1);
    const byKey = new Map(result.map(m => [key(m.point), m.score]));
    assert.equal(byKey.size, label.rawScores.length);
    for (const move of label.rawScores) maxReplayError = Math.max(maxReplayError, Math.abs(move.score - byKey.get(key(move.point))));
    assert.ok(maxReplayError < 1e-12);
    replayPlayers.add(selection.playerCount);
    replayed.push({ id: selection.id, players: selection.playerCount, size: selection.gridSize,
      roots: result.length, terminalLeaves: teacher.lastSearch.terminalLeaves });
  }
  assert.equal(JSON.stringify(serializeEngineState(engine)), before);
}
assert.ok(maxTargetError < 1e-12);
let originalSamples = 0, addedSamples = 0, bytePreservedTwoPlayerEpisodes = 0;
assert.equal(manifest.episodes.length, base.episodes.length);
for (const record of manifest.episodes) {
  const { record: baseRecord, episode: original } = originals.get(record.id);
  const path = resolve(root, record.path), episode = await read(path, record.playerCount >= 3);
  assert.equal(inputs[path], record.sha256);
  const selected = selections.filter(s => s.episodeId === record.id);
  assert.deepEqual({ ...record, samples: baseRecord.samples, sha256: baseRecord.sha256, base_sha256: undefined },
    { ...baseRecord, base_sha256: undefined });
  assert.deepEqual(episode.samples.slice(0, original.samples.length), original.samples, "All original samples retained");
  originalSamples += original.samples.length;
  const appended = [];
  for (const selection of selected) {
    const label = labels.get(selection.id);
    for (let repetition = 0; repetition < 8; repetition++) appended.push({ ...original.samples[selection.index], target: label.target,
      rolloutTeacher: { labelId: selection.id, stateSha: selection.stateSha, source: label.teacherSource, repetition, explicitWeight: 8 } });
  }
  assert.deepEqual(episode.samples.slice(original.samples.length), appended, "Only explicit teacher copies appended");
  assert.equal(record.samples, episode.samples.length);
  addedSamples += appended.length;
  if (record.playerCount === 2) { assert.equal(inputs[path], baseRecord.sha256); bytePreservedTwoPlayerEpisodes++; }
}
assert.equal(originalSamples, 3323);
assert.equal(addedSamples, 1408);
assert.equal(bytePreservedTwoPlayerEpisodes, 22);
assert.equal(verification.manifestSha256, inputs[resolve(root, "manifest.json")]);
assert.equal(verification.completedRollout, completed);
assert.equal(verification.teacherSelectedPass, teacherSelectedPass);
assert.deepEqual(verification.byPlayersSizeSource, counts);
for (const [path, digest] of Object.entries(inputs)) if (!path.endsWith("progress.json")) assert.equal(hash(await readFile(path)), digest, `Changed during audit: ${path}`);
const report = { status: "PASS_MULTIPLAYER_ROLLOUT_OVERLAY_INDEPENDENT", createdAt: new Date().toISOString(),
  manifestSha256: inputs[resolve(root, "manifest.json")], protocolSha256: inputs[resolve(root, "protocol.json")], identity,
  originalSamples, addedWeightedSamples: addedSamples, uniqueLabels: selections.length, uniqueTrajectories: 88,
  bytePreservedTwoPlayerEpisodes, allOriginalSamplesPreserved: true, wholeTrajectorySplitsPreserved: true,
  selectionRecomputed: true, liveLegalMasks: true, allSoftmaxAndPassMassRecomputed: true,
  completedRolloutLabels: completed, fallbackLabels: selections.length - completed, counts,
  discardedPassMassSum: discardedPassMass, teacherSelectedPass, maxTargetError,
  deterministicCompletedTeacherReplays: replayed, maxReplayError,
  recoveryWorkerAndLibraryMatchProduction: true, recoveryCases: recovery.cases,
  inputHashes: inputs, verifierSha256: hash(await readFile(fileURLToPath(import.meta.url))),
  command: [process.execPath, ...process.argv.slice(1)],
  limitations: ["Eight copies are explicit sample weight, not independent observations.",
    "Original trajectory split is retained; original duplicate states across splits are not removed.",
    "PASS probability is discarded and placements renormalized; these labels do not train PASS.",
    "Only the listed completed labels were deterministically replayed; all label normalizations and masks were checked.",
    "Recovery fixture uses real complete zero-ply labels; production teacher uses 24 plies.",
    "This data-integrity gate does not establish playing strength or maturity."] };
await writeFile(outputFile, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, manifestSha256: report.manifestSha256,
  uniqueLabels: report.uniqueLabels, completed, fallback: report.fallbackLabels, replayed,
  originalSamples, addedSamples, maxTargetError, maxReplayError, outputFile }));
