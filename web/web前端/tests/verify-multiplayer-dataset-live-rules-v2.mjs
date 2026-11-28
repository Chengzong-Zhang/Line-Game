import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, readdir, rename } from "node:fs/promises";
import { resolve, relative, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import LiveEngine from "../GameEngine.js";
import { sha, seal, unseal, json, atomic, immutable, lease } from "../../tools/multiplayer-data-lib.mjs";

// This distinct v2 gate checks every transition and actual terminal labels.
// It deliberately does not score truncated states: those have no outcome label.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const dataRoot = resolve(process.argv[2]);
const reportPath = resolve(process.argv[3]);
const runRoot = resolve(process.argv[4]);
const crashAfter = process.argv.includes("--crash-after-one-episode");
let release, identity, completed = [];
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
const scores = (engine) => {
  engine._updateTerritories();
  return Object.fromEntries(engine.activePlayers.map((p) => [p, structuredClone(engine.cachedTerritories[p])]));
};
const outcome = (engine, finalScores) => {
  const areas = Object.fromEntries(engine.activePlayers.map((p) => [p, finalScores[p].area]));
  const alive = engine.activePlayers.filter((p) => !engine.resignedPlayers.has(p));
  const max = Math.max(...alive.map((p) => areas[p])), leaders = alive.filter((p) => areas[p] === max);
  return { scores: areas, leaders, shares: Object.fromEntries(engine.activePlayers.map((p) => [p, leaders.includes(p) ? 1 / leaders.length : 0])) };
};
async function persist(status) {
  await atomic(resolve(runRoot, "checkpoint.json"), seal({ identity, completed }));
  await atomic(resolve(runRoot, "progress.json"), { status, identity,
    progress_units: completed.reduce((n, r) => n + r.actions, 0), episodes: completed.length });
}
async function quarantine(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === "interrupted-writes") continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await quarantine(path);
    else if (entry.name.endsWith(".tmp")) {
      const target = resolve(runRoot, "interrupted-writes", `${Date.now()}-${relative(runRoot, path).replaceAll(/[\\/]/g, "_")}`);
      await mkdir(dirname(target), { recursive: true }); await rename(path, target);
    }
  }
}
try {
  await mkdir(runRoot, { recursive: true }); release = await lease(runRoot); await quarantine(runRoot);
  const sources = [fileURLToPath(new URL("../GameEngine.js", import.meta.url)), resolve(dataRoot, "frozen/GameEngine.js"),
    fileURLToPath(import.meta.url), fileURLToPath(new URL("../../tools/multiplayer-data-lib.mjs", import.meta.url))];
  const sourceHashes = Object.fromEntries(await Promise.all(sources.map(async path => [relative(root, path).replaceAll("\\", "/"), sha(await readFile(path))])));
  const FrozenEngine = (await import(pathToFileURL(resolve(dataRoot, "frozen/GameEngine.js")).href)).GameEngine;
  const manifestPath = resolve(dataRoot, "manifest.json"), manifestBytes = await readFile(manifestPath);
  const manifestSha256 = sha(manifestBytes), manifest = unseal(JSON.parse(manifestBytes));
  assert.equal(manifest.status, "COMPLETE");
  identity = sha(JSON.stringify({ schema: "lifeline-multiplayer-live-replay-v2", sourceHashes, manifestSha256 }));
  const previous = await json(resolve(runRoot, "checkpoint.json"), true);
  if (previous) {
    const body = unseal(previous); assert.equal(body.identity, identity, "audit identity changed");
    for (const [index,item] of body.completed.entries()) {
      assert.equal(item.id,manifest.episodes[index]?.id,"committed episode order changed");
      assert.equal(item.path,`episodes/${item.id}.json`,"unexpected receipt path");
      assert.equal(sha(await readFile(resolve(runRoot, item.path))), item.sha256, "committed audit receipt changed");
      assert.equal(unseal(await json(resolve(runRoot, item.path))).identity, identity);
    }
    completed=body.completed;
  }
  const checkSources = async () => {
    assert.equal(sha(await readFile(manifestPath)), manifestSha256, "dataset changed during audit");
    for (const path of sources) assert.equal(sha(await readFile(path)), sourceHashes[relative(root, path).replaceAll("\\", "/")], "audit source changed");
  };
  const ids = new Set(), receipts = [];
  for (const record of manifest.episodes) {
    assert.ok(/^[\w-]+$/.test(record.id) && !ids.has(record.id), "unsafe/duplicate episode id"); ids.add(record.id);
    const bytes = await readFile(resolve(dataRoot, record.path)); assert.equal(sha(bytes), record.sha256);
    const receiptPath = `episodes/${record.id}.json`, fullReceiptPath = resolve(runRoot, receiptPath);
    let receipt = await json(fullReceiptPath, true);
    if (receipt) {
      receipt = unseal(receipt); assert.equal(receipt.identity, identity); assert.equal(receipt.episodeSha256, record.sha256);
    } else {
      const paused = await readFile(resolve(runRoot, "STOP")).catch(() => null) ? "STOPPED"
        : await readFile(resolve(runRoot, "PAUSE")).catch(() => null) ? "PAUSED" : null;
      if (paused) { await persist(paused); process.exitCode = 75; break; }
      await checkSources();
      const episode = unseal(JSON.parse(bytes)); assert.equal(episode.id, record.id); assert.equal(episode.split, record.split);
      const options = { gridSize: episode.gridSize, playerCount: episode.playerCount, boardShape: episode.boardShape,
        rulesVersion: "territory-v2", deferTerritoryUpdates: true };
      const live = new LiveEngine(options), frozen = new FrozenEngine(options);
      live._isReplayingBatch = true; frozen._isReplayingBatch = true;
      assert.deepEqual(ruleState(live), ruleState(frozen));
      for (const [index, action] of episode.actions.entries()) {
        assert.equal(live.currentPlayer, action.player); assert.equal(frozen.currentPlayer, action.player);
        const a = action.point === null ? live.skipTurn() : live.playMove(action.point);
        const b = action.point === null ? frozen.skipTurn() : frozen.playMove(action.point);
        assert.equal(a.success, true, `${record.id}/${index}: live rejected ${a.reason}`);
        assert.equal(b.success, true, `${record.id}/${index}: frozen rejected ${b.reason}`);
        assert.equal(a.reason, b.reason);
        assert.deepEqual(ruleState(live), ruleState(frozen), `${record.id}/${index}: rule divergence`);
      }
      assert.equal(live.gameOver, episode.terminal); assert.equal(episode.truncated, !episode.terminal);
      if (episode.terminal) {
        const a = scores(live), b = scores(frozen);
        assert.deepEqual(a, b, `${record.id}: terminal area/displayArea/polygon differs`);
        assert.deepEqual(outcome(live, a), episode.outcome, `${record.id}: terminal label differs`);
        assert.equal(live.getWinner(), frozen.getWinner());
      } else assert.equal(episode.outcome, null, "truncated state has an outcome label");
      const depths = {}, behaviors = {};
      let oneHotTargets = 0;
      for (const sample of episode.samples) {
        depths[sample.teacher.completedDepth] = (depths[sample.teacher.completedDepth] ?? 0) + 1;
        behaviors[sample.behavior] = (behaviors[sample.behavior] ?? 0) + 1;
        oneHotTargets += Number(sample.target.filter(p => p === 1).length === 1 && sample.target.every(p => p === 0 || p === 1));
      }
      receipt = { identity, id: record.id, episodeSha256: record.sha256, actions: episode.actions.length,
        terminal: episode.terminal, samples: episode.samples.length, split: episode.split,
        oneHotTargets, depths, behaviors, stateHashes: episode.samples.map(s => sha(JSON.stringify(s.state))) };
      await immutable(fullReceiptPath, seal(receipt));
    }
    if(!completed.some(r=>r.id===record.id)) completed.push({ id: record.id, path: receiptPath, sha256: sha(await readFile(fullReceiptPath)), actions: receipt.actions });
    receipts.push(receipt); await persist("RUNNING");
    console.log(JSON.stringify({ episodes: completed.length, actions: completed.reduce((n,r) => n+r.actions,0), last: record.id }));
    if (crashAfter && completed.length === 1 && !await json(resolve(runRoot, "injected-crash.json"), true)) {
      await atomic(resolve(runRoot, "injected-crash.json"), { identity, episodes: 1 }); process.exit(86);
    }
  }
  if (process.exitCode !== 75) {
    const datasetCheckpoint = unseal(await json(resolve(dataRoot, "checkpoint.json")));
    let migratedEpisodes = 0, migratedActions = 0, migratedPrefixSteps = 0;
    if (datasetCheckpoint.migration) {
      const oldRoot = datasetCheckpoint.migration.source, old = unseal(await json(resolve(oldRoot, "checkpoint.json")));
      assert.equal(old.identity, datasetCheckpoint.migration.identity);
      for (const r of old.completed) {
        const original = await readFile(resolve(oldRoot, r.path)); assert.equal(sha(original), r.sha256);
        assert.equal(sha(await readFile(resolve(dataRoot, r.path))), r.sha256);
        assert.ok(manifest.episodes.some(n => n.id === r.id && n.sha256 === r.sha256));
        migratedEpisodes++; migratedActions += unseal(JSON.parse(original)).actions.length;
      }
      if (old.current) for (let i=0; i<old.current.count; i++) {
        const path = `steps/${old.current.id}/${String(i).padStart(5,"0")}.json`;
        assert.equal(sha(await readFile(resolve(oldRoot,path))),sha(await readFile(resolve(dataRoot,path)))); migratedPrefixSteps++;
      }
    }
    await checkSources();
    const aggregate = key => receipts.reduce((n,r) => n+Number(r[key]),0), depths = {}, behaviors = {}, stateSplits = new Map();
    for (const r of receipts) {
      for (const [k,v] of Object.entries(r.depths)) depths[k]=(depths[k]??0)+v;
      for (const [k,v] of Object.entries(r.behaviors)) behaviors[k]=(behaviors[k]??0)+v;
      for (const h of r.stateHashes) { const s=stateSplits.get(h)??new Set();s.add(r.split);stateSplits.set(h,s); }
    }
    assert.equal(receipts.length, manifest.config.playerCounts.length*manifest.config.sizes.length*manifest.config.replicas);
    const report = { schema: "lifeline-multiplayer-live-replay-v2", status: "PASS_FROZEN_LIVE_RULES_AND_TERMINAL_LABELS_V2",
      auditIdentity: identity, dataRoot, datasetIdentity: manifest.identity, manifestSha256, sourceHashes,
      episodes: receipts.length, actions: aggregate("actions"), samples: aggregate("samples"), terminal: aggregate("terminal"),
      truncated: receipts.length-aggregate("terminal"), canonicalScoringChecks: aggregate("terminal"),
      unscoredTruncatedStates: receipts.length-aggregate("terminal"), scoringScope: "actual-terminal-labels-only",
      oneHotTargets: aggregate("oneHotTargets"), teacherCompletedDepth: depths, behaviorCounts: behaviors,
      migration: {completedEpisodesReusedByteForByte:migratedEpisodes,completedActionsReused:migratedActions,inProgressActionsReusedByteForByte:migratedPrefixSteps},
      splitUnit: "whole trajectory", sharedExactStatesAcrossTrajectorySplits:[...stateSplits.values()].filter(s=>s.size>1).length,
      episodeReceiptSetSha256:sha(JSON.stringify(completed)), comparedFields:Object.keys(ruleState(new LiveEngine({gridSize:5,playerCount:3,rulesVersion:"territory-v2"}))),
      verificationCommand:"node web/web前端/tests/verify-multiplayer-dataset-live-rules-v2.mjs <dataset-root> <new-report-path> <audit-run-root>",
      boundaries:"All stored actions and actual terminal labels are checked. Truncated state area/displayArea/polygons are not compared. Scorer source bytes differ, so this is not a global scorer-equivalence proof. No teacher regeneration, training, strength, or unseen-position generalization claim." };
    const old = await json(reportPath,true);
    if(old) assert.deepEqual(old,report,"final immutable audit report differs");
    else await writeFile(reportPath,`${JSON.stringify(report,null,2)}\n`,{flag:"wx"});
    await persist("COMPLETE");console.log(JSON.stringify(report,null,2));
  }
} catch(error) {
  if(identity) await atomic(resolve(runRoot,"progress.json"),{status:"FATAL",identity,progress_units:completed.reduce((n,r)=>n+r.actions,0),message:error.message}).catch(()=>{});
  console.error(error.stack);process.exitCode=error.code==="EADDRINUSE"?76:78;
} finally { if(release) await release(); }
