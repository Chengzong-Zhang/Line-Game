import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { sha256, validateChecked } from "../../tools/hex-v4-arena-lib.mjs";

// Bounded rule-only compatibility sample. This does not recompute AI decisions,
// modify either engine, or turn default-opening evidence into free-shape skill.
const moduleURL = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const hashState = engine => sha256(engine._computeStateHash(engine.currentPlayer));
if (!isMainThread) {
  try {
    const { frozenSource, currentSource, games } = workerData;
    const OldEngine = (await import(moduleURL(frozenSource))).GameEngine;
    const CurrentEngine = (await import(moduleURL(currentSource))).GameEngine;
    for (const game of games) {
      const started = performance.now(), { unit } = game;
      const settings = { gridSize: unit.size, playerCount: unit.count, rulesVersion: "territory-v2", startPlayer: unit.startPlayer };
      const old = new OldEngine(settings), current = new CurrentEngine(settings);
      const explicit = new CurrentEngine({ ...settings, boardShape: "hexagon" });
      assert.equal(old.boardShape, "hexagon"); assert.equal(current.boardShape, "hexagon");
      assert.equal(current.hasCustomInitialPositions, false);
      assert.deepEqual(structuredClone(current), structuredClone(explicit), "Implicit and explicit hex defaults differ");
      assert.deepEqual(Object.keys(current), Object.keys(old), "Engine own-state fields changed");
      const ownStateFields = Object.keys(current);
      for (const player of old.activePlayers) {
        assert.deepEqual(current._getCanonicalTerritoryTransforms(player), old._getCanonicalTerritoryTransforms(player));
      }
      old._isReplayingBatch = true; current._isReplayingBatch = true;
      let comparedStates = 0, legalSets = 0, skippedSeatTransitions = 0;
      const compare = () => {
        // All enumerable engine-owned data are compared, including the entire
        // grid, all six edge sets, every Superko hash, roots, counters, revisions,
        // territory cache, geometry indexes and replay/deferred-update flags.
        assert.deepEqual(structuredClone(current), structuredClone(old), `${unit.id}: full state ${comparedStates}`);
        comparedStates++;
      };
      compare();
      for (let index = 0; index < game.actions.length; index++) {
        const action = game.actions[index];
        assert.equal(old.gameOver, false); assert.equal(current.gameOver, false);
        assert.equal(action.actor, old.currentPlayer); assert.equal(action.actor, current.currentPlayer);
        const oldLegal = old.getLegalMoves(), currentLegal = current.getLegalMoves();
        assert.deepEqual(currentLegal, oldLegal, `${unit.id}: full legal set at action ${index}`); legalSets++;
        if (action.type === "move") assert.ok(oldLegal.some(move => move.point.toString() === action.point.toString()));
        else { assert.equal(action.type, "skip"); assert.equal(oldLegal.length, 0); }
        const normalNext = old._getNextPlayer(action.actor);
        const a = action.type === "move" ? old.playMove(action.point) : old.skipTurn();
        const b = action.type === "move" ? current.playMove(action.point) : current.skipTurn();
        assert.equal(a.success, true); assert.deepEqual(b, a); compare();
        if (!old.gameOver && old.currentPlayer !== normalNext) skippedSeatTransitions++;
        if ((index + 1) % 100 === 0) parentPort.postMessage({ type: "PROGRESS", unit: unit.id, comparedActions: index + 1 });
      }
      assert.equal(old.gameOver, true); assert.equal(current.gameOver, true);
      assert.deepEqual(current.getLegalMoves(), old.getLegalMoves()); legalSets++;
      const replayMs = performance.now() - started, terminalStart = performance.now();
      OldEngine.prototype._updateTerritories.call(old);
      CurrentEngine.prototype._updateTerritories.call(current);
      const terminalMs = performance.now() - terminalStart;
      compare();
      const areas = Object.fromEntries(old.activePlayers.map(player => [player, old.cachedTerritories[player].area]));
      assert.deepEqual(areas, game.metrics.areas, "Frozen terminal scoring differs from committed game");
      assert.equal(current.getWinner(), old.getWinner());
      parentPort.postMessage({ type: "UNIT", row: { id: unit.id, size: unit.size, count: unit.count, startPlayer: unit.startPlayer,
        lineup: unit.lineup, actions: game.actions.length, comparedStates, legalSets, skippedSeatTransitions,
        fullOwnStateFields: ownStateFields, terminal: true, areas, winner: current.getWinner(), finalRuleStateSha256: hashState(current),
        replayMs: Number(replayMs.toFixed(3)), terminalMs: Number(terminalMs.toFixed(3)), elapsedMs: Number((performance.now() - started).toFixed(3)) } });
    }
    parentPort.postMessage({ type: "DONE" });
  } catch (error) { parentPort.postMessage({ type: "FAIL", message: error.stack ?? String(error) }); }
} else {
  const args = process.argv.slice(2), option = name => args.includes(name) ? args[args.indexOf(name) + 1] : null;
  const arenaRoot = resolve(option("--arena-root") ?? "local_artifacts/hex-search-v5-20261021/development");
  const receipt = option("--receipt");
  assert.ok(receipt, "An append-only --receipt path is required");
  const base = fileURLToPath(new URL("../", import.meta.url));
  const identityBytes = await readFile(resolve(arenaRoot, "identity.json"));
  const identity = validateChecked(JSON.parse(identityBytes));
  const checkpoint = validateChecked(JSON.parse(await readFile(resolve(arenaRoot, "checkpoint.json"))));
  assert.equal(checkpoint.identity, identity.id);
  const frozenSourceBytes = await readFile(resolve(arenaRoot, "sources/GameEngine.js"));
  assert.equal(sha256(frozenSourceBytes), identity.ruleHashes["GameEngine.js"]);
  const currentSourceBytes = await readFile(resolve(base, "GameEngine.js"));
  const boundFiles = ["GameEngine.js", "AIEngine.js", "HexPlayerAI.js", "HexFastSearchAI.js", "AIWorker.js", "AIStateProtocol.js", "LocalAIModes.js"];
  const currentHashes = Object.fromEntries(await Promise.all(boundFiles.map(async name => [name, sha256(await readFile(resolve(base, name)))])));
  assert.equal(sha256(currentSourceBytes), currentHashes["GameEngine.js"]);
  for (const name of ["AIEngine.js", "HexPlayerAI.js"]) assert.equal(currentHashes[name], identity.ruleHashes[name], `${name} also changed; this rule-only comparison cannot validate policy changes`);
  assert.equal(currentHashes["HexFastSearchAI.js"], identity.ruleHashes["HexSearchAI.js"]);
  const available = [];
  for (const id of checkpoint.completedGames) {
    const bytes = await readFile(resolve(arenaRoot, "games", `${id}.json`)), game = validateChecked(JSON.parse(bytes));
    assert.equal(game.identity, identity.id); assert.equal(game.terminal, true);
    available.push({ game, sha256: sha256(bytes) });
  }
  const selected = [5, 7].flatMap(size => [4, 5, 6].map(count => {
    const matches = available.filter(({ game }) => game.unit.size === size && game.unit.count === count)
      .sort((a, b) => a.game.actions.length - b.game.actions.length || a.game.unit.id.localeCompare(b.game.unit.id));
    assert.ok(matches.length); return matches[0];
  }));
  const plan = selected.map(({ game, sha256 }) => ({ id: game.unit.id, size: game.unit.size, count: game.unit.count,
    actions: game.actions.length, gameSha256: sha256 }));
  const completedReceipt = option("--completed-receipt"), rows = []; let predecessor = null;
  if (completedReceipt) {
    const expectedHash = option("--completed-receipt-sha256");
    assert.match(expectedHash ?? "", /^[a-f0-9]{64}$/, "Resuming requires the independently recorded receipt hash");
    const bytes = await readFile(completedReceipt); assert.equal(sha256(bytes), expectedHash, "Completed receipt bytes changed");
    const prior = JSON.parse(bytes);
    assert.equal(prior.schema, "lifeline-hex-v5-default-shape-compatibility-v1");
    assert.equal(prior.status, "INCOMPLETE_HARD_TIME_LIMIT");
    assert.equal(prior.arenaIdentity, identity.id); assert.equal(prior.candidateSha256, identity.candidateSha256);
    assert.equal(prior.frozenGameEngineSha256, identity.ruleHashes["GameEngine.js"]);
    assert.deepEqual(prior.currentHashes, currentHashes); assert.deepEqual(prior.finalHashes, currentHashes);
    assert.deepEqual(prior.driftedFiles, []); assert.deepEqual(prior.plan, plan);
    assert.equal(new Set(prior.rows.map(row => row.id)).size, prior.rows.length);
    assert.equal(prior.completedGames, prior.rows.length);
    assert.equal(prior.checkedActions, prior.rows.reduce((sum, row) => sum + row.actions, 0));
    for (const row of prior.rows) {
      const planned = plan.find(item => item.id === row.id); assert.ok(planned);
      assert.equal(row.size, planned.size); assert.equal(row.count, planned.count); assert.equal(row.actions, planned.actions);
      assert.equal(row.terminal, true); assert.equal(row.comparedStates, row.actions + 2); assert.equal(row.legalSets, row.actions + 1);
      assert.deepEqual(row.areas, selected.find(({ game }) => game.unit.id === row.id).game.metrics.areas);
      rows.push(row);
    }
    predecessor = { path: completedReceipt, sha256: expectedHash, acceptedCompletedGames: rows.length,
      acceptedCompletedActions: prior.checkedActions, incompleteProgressDiscarded: prior.lastProgress,
      note: "Completed unit proofs are reused exactly; the incomplete trailing unit is rebuilt from its committed game actions" };
  }
  const reusedUnits = new Set(rows.map(row => row.id));
  const pendingGames = selected.filter(({ game }) => !reusedUnits.has(game.unit.id)).map(({ game }) => game);
  const started = performance.now(); let lastProgress = null;
  const worker = new Worker(new URL(import.meta.url), { workerData: { frozenSource: frozenSourceBytes.toString("utf8"),
    currentSource: currentSourceBytes.toString("utf8"), games: pendingGames } });
  const result = await new Promise(resolveResult => {
    let finished = false;
    const finish = value => { if (finished) return; finished = true; clearTimeout(timer); resolveResult(value); };
    const timer = setTimeout(() => finish({ status: "INCOMPLETE_HARD_TIME_LIMIT", timeoutMs: 30000 }), 30000);
    worker.on("message", message => {
      if (message.type === "UNIT") { rows.push(message.row); lastProgress = null; }
      else if (message.type === "PROGRESS") lastProgress = message;
      else if (message.type === "DONE") finish({ status: "PASS_SIX_CELL_REPLAY_SAMPLE" });
      else if (message.type === "FAIL") finish({ status: "FAIL", error: message.message });
    });
    worker.on("error", error => finish({ status: "FAIL", error: error.stack ?? String(error) }));
    worker.on("exit", code => { if (!finished) finish({ status: "FAIL", error: `Worker exited early with code ${code}` }); });
  });
  await worker.terminate();
  const finalHashes = Object.fromEntries(await Promise.all(boundFiles.map(async name => [name, sha256(await readFile(resolve(base, name)))])));
  const driftedFiles = boundFiles.filter(name => finalHashes[name] !== currentHashes[name]);
  const report = { schema: "lifeline-hex-v5-default-shape-compatibility-v1", ...result,
    status: driftedFiles.length ? "STALE_SOURCE_CHANGED_DURING_CHECK" : result.status,
    createdAt: new Date().toISOString(), elapsedMs: Math.round(performance.now() - started),
    command: [process.execPath, ...process.argv.slice(1)], testSha256: sha256(await readFile(new URL(import.meta.url))),
    arenaIdentity: identity.id, identitySha256: sha256(identityBytes), candidateSha256: identity.candidateSha256,
    frozenGameEngineSha256: identity.ruleHashes["GameEngine.js"], currentHashes, finalHashes, driftedFiles,
    selection: "Shortest completed natural-terminal DEV trajectory in each of the six size-by-count cells; ties by id; fixed before replay",
    plannedGames: plan.length, plannedActions: plan.reduce((sum, item) => sum + item.actions, 0), plan,
    completedGames: rows.length, checkedActions: rows.reduce((sum, row) => sum + row.actions, 0), rows, lastProgress,
    predecessor, newlyCompletedGames: rows.length - reusedUnits.size,
    checks: ["implicit/default hex and explicit hex initial states", "all engine-owned state fields after every recorded action",
      "complete legal action set at every recorded state", "action acceptance and actual auto-skip actor",
      "terminal canonical areas/polygons and stored game metrics", "source identity remained stable during check"],
    scope: "Default 4/5/6-player hexagon territory-v2, sizes 5 and 7, six selected DEV histories only. No AI decision recomputation, no full-state-space equivalence, no custom-start or 4–6-player triangle strength claim. Existing browser receipts remain bound to their original source hashes.",
    promotionPass: false };
  await writeFile(resolve(receipt), `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
  console.log(JSON.stringify(report, null, 2));
  if (report.status !== "PASS_SIX_CELL_REPLAY_SAMPLE") process.exitCode = 1;
}
