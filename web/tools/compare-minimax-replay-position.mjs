import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { isDeepStrictEqual } from "node:util";

// Local diagnostic only. No networking, production edits, or background jobs.
// Each worker has a hard wall-clock limit, including import/replay setup,
// search, and independent next-cut metrics. No partial tactical result passes.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const errorSummary = (error) => ({ name: error?.name ?? "Error", message: String(error?.message ?? error).slice(0, 2000) });

function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
}

function replaceImport(source, filename, url) {
  const escaped = filename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(from\\s+)["']\\./${escaped}(?:\\?[^"']*)?["']`, "g");
  let count = 0;
  const rewritten = source.replace(pattern, (_, prefix) => { count += 1; return `${prefix}${JSON.stringify(url)}`; });
  assert.ok(count > 0, `Expected an import of ${filename}`);
  return rewritten;
}

function independentNextCutMetrics(GameEngine, sourceEngine, selectedPoint, engineOptions) {
  // All counterfactual moves are canonical playMove calls on isolated engines.
  // Do not import the AI's threat evaluator or use its save/restore helpers.
  const clone = (engine) => {
    const copy = new GameEngine(engineOptions);
    copy._restoreReplayState(engine._captureReplayState());
    copy._isReplayingBatch = true;
    return copy;
  };
  const counts = (engine, player) => {
    const nodes = engine._getPlayerNodes(player).length;
    return { nodes, coverage: nodes + engine._getPlayerLines(player).length };
  };
  const player = sourceEngine.currentPlayer;
  const opponents = sourceEngine._getOpponents(player);
  const enemyNodes = (engine) => opponents.reduce((total, opponent) =>
    total + counts(engine, opponent).nodes, 0);
  const enemyBefore = enemyNodes(sourceEngine);
  const afterMove = clone(sourceEngine);
  assert.equal(afterMove.playMove(selectedPoint).success, true,
    "Independent diagnostic could not apply the selected legal move");
  const ownAfterMove = counts(afterMove, player);
  const capturedNodes = enemyBefore - enemyNodes(afterMove);
  let maxNodeLoss = 0;
  let maxCoverageLoss = 0;
  let worstNodeDifference = ownAfterMove.nodes - enemyNodes(afterMove);
  let legalReplies = 0;
  let legalCutReplies = 0;
  if (!afterMove.gameOver && afterMove.currentPlayer !== player) {
    const ownLine = afterMove._getPlayerStates(player).line;
    const replies = afterMove.getLegalMoves(afterMove.currentPlayer);
    legalReplies = replies.length;
    for (const reply of replies) {
      if (afterMove._getState(reply.point) !== ownLine) continue;
      const afterReply = clone(afterMove);
      assert.equal(afterReply.playMove(reply.point).success, true,
        "Independent diagnostic could not apply a legal cutting reply");
      legalCutReplies += 1;
      const ownAfterReply = counts(afterReply, player);
      maxNodeLoss = Math.max(maxNodeLoss, ownAfterMove.nodes - ownAfterReply.nodes);
      maxCoverageLoss = Math.max(maxCoverageLoss,
        ownAfterMove.coverage - ownAfterReply.coverage);
      worstNodeDifference = Math.min(worstNodeDifference,
        ownAfterReply.nodes - enemyNodes(afterReply));
    }
  }
  return {
    scope: "NEXT_LEGAL_CUT_ONLY_NOT_FULL_CONTINUATION_VALUE",
    method: "independent-canonical-playMove",
    complete: true,
    player,
    capturedNodes,
    maxNodeLoss,
    maxCoverageLoss,
    worstNodeDifference,
    legalReplies,
    legalCutReplies,
    opponentCanReply: !afterMove.gameOver && afterMove.currentPlayer !== player,
  };
}

async function workerRun() {
  const started = performance.now();
  const { request, sources, replay, model } = workerData;
  let engine;
  let original;
  let capture;
  let searchStarted;
  let searchElapsedMs;
  let positionHash;
  let reportedPosition;
  try {
    // Both models receive the exact same frozen source bytes, even if another
    // chat edits the shared checkout while this bounded comparison runs.
    const engineUrl = dataUrl(sources.gameEngine);
    const startingUrl = dataUrl(replaceImport(sources.startingPoints, "GameEngine.js", engineUrl));
    const codecUrl = dataUrl(replaceImport(
      replaceImport(sources.replayCodec, "GameEngine.js", engineUrl), "StartingPoints.js", startingUrl,
    ));
    const [{ GameEngine }, codec, aiModule] = await Promise.all([
      import(engineUrl), import(codecUrl),
      import(dataUrl(replaceImport(sources[model], "GameEngine.js", engineUrl))),
    ]);
    const stateHash = () => `sha256:${sha256(codec.canonicalize(codec.serializeRuleState(engine)))}`;
    const config = replay.config;
    assert.equal(config.rulesVersion, replay.rulesVersion, "Replay rule versions disagree");
    const engineOptions = {
      gridSize: config.gridSize,
      playerCount: config.playerCount,
      boardShape: config.boardShape,
      startPlayer: config.startPlayer,
      initialPositions: config.initialPositions,
      rulesVersion: replay.rulesVersion,
      deferTerritoryUpdates: true,
    };
    engine = new GameEngine(engineOptions);
    engine._isReplayingBatch = true;
    assert.equal(stateHash(), replay.initialState.stateHash, "Initial rule hash differs under current engine");
    assert.equal(codec.canonicalize(codec.serializeRuleState(engine)),
      codec.canonicalize(replay.initialState.ruleState), "Initial rule state differs");
    let previousEventHash = "GENESIS";
    for (let index = 0; index < request.beforeSeq - 1; index += 1) {
      const event = replay.actions[index];
      assert.equal(event.seq, index + 1, "Replay action sequence is not contiguous");
      assert.equal(event.prevEventHash, previousEventHash, "Replay event chain differs");
      assert.equal(stateHash(), event.preStateHash, `Pre-state differs at seq ${event.seq}`);
      assert.equal(engine.turnCount, event.preTurnCount, `Pre-turn count differs at seq ${event.seq}`);
      if (event.type !== "resign") assert.equal(engine.currentPlayer, event.actor, `Actor differs at seq ${event.seq}`);
      let result;
      if (event.type === "move") result = engine.playMove(event.point);
      else if (event.type === "skip") result = engine.skipTurn();
      else if (event.type === "resign") result = engine.resignPlayer(event.actor);
      else throw new Error(`Unsupported action type at seq ${event.seq}`);
      assert.ok(result.success || (event.type === "resign" && result.reason === "PLAYER_ALREADY_RESIGNED"),
        `Illegal prefix action at seq ${event.seq}: ${result.reason}`);
      assert.equal(stateHash(), event.postStateHash, `Post-state differs at seq ${event.seq}`);
      assert.equal(engine.turnCount, event.postTurnCount, `Post-turn count differs at seq ${event.seq}`);
      const unhashed = { ...event };
      delete unhashed.eventHash;
      assert.equal(`sha256:${sha256(codec.canonicalize(unhashed))}`, event.eventHash,
        `Event content hash differs at seq ${event.seq}`);
      previousEventHash = event.eventHash;
    }
    const targetEvent = replay.actions[request.beforeSeq - 1];
    assert.equal(targetEvent.seq, request.beforeSeq, "Target action sequence differs");
    assert.equal(stateHash(), targetEvent.preStateHash, "Target action pre-state differs");
    assert.equal(engine.turnCount, targetEvent.preTurnCount, "Target action turn count differs");
    if (targetEvent.type !== "resign") assert.equal(engine.currentPlayer, targetEvent.actor, "Target actor differs");
    assert.equal(engine.gameOver, false, "Selected position is already terminal");
    engine._isReplayingBatch = false;
    // Capture the public snapshot first, which materializes its lazy territory.
    capture = () => {
      const publicSnapshot = engine.getSnapshot();
      return { publicSnapshot, replayState: engine._captureReplayState(),
        aiRuleState: aiModule.saveState(engine), replayFlag: engine._isReplayingBatch,
        autoSkip: engine._checkAndAutoSkip, moveProbeUndo: engine._moveProbeUndo };
    };
    original = capture();
    positionHash = stateHash();
    const legal = new Set(engine.getLegalMoves().map(({ point }) => point.join(",")));
    reportedPosition = { player: engine.currentPlayer, turnCount: engine.turnCount,
      rulesVersion: engine.rulesVersion, gridSize: engine.gridSize,
      prefixActionsReplayed: request.beforeSeq - 1, legalMoves: legal.size, ruleStateHash: positionHash };
    parentPort.postMessage({ kind: "position-ready", position: reportedPosition });
    searchStarted = performance.now();
    let moves;
    let searchError;
    try {
      moves = new aiModule.MinimaxAI(request.depth).getTopMoves(engine, engine.currentPlayer, request.topN);
    } catch (error) {
      searchError = error;
    }
    searchElapsedMs = performance.now() - searchStarted;
    const postSearchStatePreserved = isDeepStrictEqual(capture(), original);
    if (searchError) throw searchError;
    assert.ok(postSearchStatePreserved, "Search changed its original engine state");
    assert.ok(Array.isArray(moves) && (moves.length > 0 || legal.size === 0), "Search returned no expected result");
    for (const move of moves) {
      assert.ok(legal.has(move.point.join(",")), "Search returned an illegal move");
      assert.ok(Number.isFinite(move.score), "Search returned a non-finite score");
    }
    const tacticalStarted = performance.now();
    const tacticalMetrics = moves.length
      ? independentNextCutMetrics(GameEngine, engine, moves[0].point, engineOptions)
      : null;
    const tacticalElapsedMs = performance.now() - tacticalStarted;
    const originalStatePreserved = isDeepStrictEqual(capture(), original);
    assert.ok(originalStatePreserved, "Independent tactical diagnostic changed the source engine state");
    parentPort.postMessage({ kind: "result", result: { status: "COMPLETED", moves,
      originalStatePreserved, position: reportedPosition, searchElapsedMs,
      tacticalMetrics, tacticalElapsedMs,
      workerElapsedMs: performance.now() - started } });
  } catch (error) {
    let originalStatePreserved = null;
    try { if (original && capture) originalStatePreserved = isDeepStrictEqual(capture(), original); } catch { /* restoration unverified */ }
    parentPort.postMessage({ kind: "result", result: { status: "ERROR", error: errorSummary(error),
      originalStatePreserved, position: reportedPosition ?? null,
      searchElapsedMs: searchElapsedMs ?? (searchStarted === undefined ? null : performance.now() - searchStarted),
      workerElapsedMs: performance.now() - started } });
  } finally {
    parentPort.close();
  }
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const name = argv[index];
    if (name === "--help") return { help: true };
    assert.ok(["--export", "--case", "--before-seq", "--depth", "--old-ai", "--new-ai", "--top-n", "--timeout-ms", "--out-dir", "--models"].includes(name), `Unknown option ${name}`);
    assert.ok(argv[index + 1] && !argv[index + 1].startsWith("--"), `Missing value for ${name}`);
    assert.equal(options[name], undefined, `Duplicate option ${name}`);
    options[name] = argv[index + 1];
  }
  return options;
}

function integer(value, name, min, max) {
  const parsed = Number(value);
  assert.ok(Number.isInteger(parsed) && parsed >= min && parsed <= max, `${name} must be an integer in ${min}..${max}`);
  return parsed;
}

function runBounded(data) {
  return new Promise((resolve) => {
    const started = performance.now();
    const worker = new Worker(new URL(import.meta.url), { workerData: data });
    let settled = false;
    let position = null;
    const finish = async (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const exitCode = await worker.terminate();
      resolve({ ...result, workerTerminationCode: exitCode ?? null,
        totalWallMs: performance.now() - started });
    };
    const timer = setTimeout(() => {
      void finish({ status: "TIMEOUT", timeoutMs: data.request.timeoutMs,
        moves: null, tacticalMetrics: null, originalStatePreserved: null, position,
        boundary: "Worker was terminated before search plus tactical diagnostics completed; original state preservation was not observed." });
    }, data.request.timeoutMs);
    worker.on("message", (message) => {
      if (message.kind === "position-ready") position = message.position;
      if (message.kind === "result") void finish(message.result);
    });
    worker.on("error", (error) => { void finish({ status: "ERROR", error: errorSummary(error),
      originalStatePreserved: null, position }); });
    worker.on("exit", (code) => {
      if (!settled) void finish({ status: "ERROR", error: { name: "WorkerExit", message: `Worker exited ${code} without result` },
        originalStatePreserved: null, position });
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node web/tools/compare-minimax-replay-position.mjs --export PATH --before-seq N --depth N [--case N] [--old-ai PATH] [--new-ai PATH] [--models old,new] [--timeout-ms 15000] [--top-n 5] [--out-dir PATH]\n--old-ai is required whenever --models includes old (the default is old,new). --models new does not read a baseline.\nCase numbers are 1-based export row positions. Before-seq N replays exactly actions 1..N-1. Existing matching receipts, including timeouts/errors, are reused; no automatic retries.\nThe per-model deadline includes search and independent canonical-playMove next-cut metrics. Defaults: top-n=5, timeout-ms=15000; out-dir=local_artifacts/minimax-defense-20261023/server-analysis/position-comparisons under the repository root.");
    return;
  }
  assert.ok(args["--export"], "--export is required");
  const models = (args["--models"] ?? "old,new").split(",");
  assert.ok(models.length > 0 && models.every((model) => ["old", "new"].includes(model)) && new Set(models).size === models.length, "--models must be old, new, or old,new");
  assert.ok(!models.includes("old") || args["--old-ai"], "--old-ai is required when --models includes old");
  const exportPath = path.resolve(args["--export"]);
  const exportBytes = await fs.readFile(exportPath);
  const snapshot = JSON.parse(exportBytes.toString("utf8"));
  assert.equal(snapshot.status, "READ_ONLY_EXPORT_OK", "A completed read-only export is required");
  assert.ok(!snapshot.local_test_fixture_only, "Server diagnostic refuses synthetic fixture exports");
  assert.ok(Array.isArray(snapshot.games) && snapshot.games.length, "Export has no games");
  let caseNumber;
  if (args["--case"]) caseNumber = integer(args["--case"], "--case", 1, snapshot.games.length);
  else {
    const matches = snapshot.games.map((row, index) => ({ row, index })).filter(({ row }) => {
      const context = row.document.context;
      const actors = Object.values(context.actors);
      return !context.mixedProfiles && actors.length === 2 && actors.some((actor) => actor.kind === "human")
        && actors.some((actor) => actor.kind === "ai" && actor.strategy === "minimax");
    });
    assert.equal(matches.length, 1, "Specify --case unless exactly one stable human/Minimax game exists");
    caseNumber = matches[0].index + 1;
  }
  const row = snapshot.games[caseNumber - 1];
  const replay = row.document.replay;
  const sourcePaths = {
    ...(models.includes("old") ? { old: path.resolve(args["--old-ai"]) } : {}),
    ...(models.includes("new") ? { new: path.resolve(args["--new-ai"] ?? path.join(ROOT, "web/web前端/AIEngine.js")) } : {}),
    gameEngine: path.join(ROOT, "web/web前端/GameEngine.js"),
    replayCodec: path.join(ROOT, "web/web前端/ReplayCodec.js"),
    startingPoints: path.join(ROOT, "web/web前端/StartingPoints.js"),
  };
  const sources = Object.fromEntries(await Promise.all(Object.entries(sourcePaths).map(async ([key, filename]) => [key, await fs.readFile(filename, "utf8")])));
  const sourceHashes = Object.fromEntries(Object.entries(sources).map(([key, source]) => [key, sha256(source)]));
  const request = { anonymousCaseNumber: caseNumber,
    beforeSeq: integer(args["--before-seq"], "--before-seq", 1, replay.actions.length),
    depth: integer(args["--depth"], "--depth", 1, 8),
    topN: integer(args["--top-n"] ?? 5, "--top-n", 1, 20),
    timeoutMs: integer(args["--timeout-ms"] ?? 15000, "--timeout-ms", 1, 15000),
    exportSha256: sha256(exportBytes),
    exportedDocumentSha256: row.exported_document_sha256,
    replayCanonicalJsSha256: sha256(canonical(replay)),
    toolSha256: sha256(await fs.readFile(fileURLToPath(import.meta.url))),
  };
  const outDir = path.resolve(args["--out-dir"] ?? path.join(ROOT,
    "local_artifacts/minimax-defense-20261023/server-analysis/position-comparisons"));
  await fs.mkdir(outDir, { recursive: true });
  for (const model of models) {
    const modelSources = { ai: sourceHashes[model], gameEngine: sourceHashes.gameEngine,
      replayCodec: sourceHashes.replayCodec, startingPoints: sourceHashes.startingPoints };
    const requestKey = sha256(canonical({ request, model, sourceHashes: modelSources }));
    const destination = path.join(outDir, `case${caseNumber}-before${request.beforeSeq}-d${request.depth}-${model}-${requestKey.slice(0, 16)}.json`);
    try {
      const existing = JSON.parse(await fs.readFile(destination, "utf8"));
      assert.equal(existing.requestKey, requestKey, "Existing receipt key mismatch");
      assert.ok(["COMPLETED", "TIMEOUT", "ERROR"].includes(existing.status), "Existing receipt is incomplete");
      console.log(JSON.stringify({ model, status: existing.status, reused: true, receipt: destination }));
      continue;
    } catch (error) { if (error.code !== "ENOENT") throw error; }
    const lockPath = `${destination}.lock`;
    const lock = await fs.open(lockPath, "wx");
    let temporary;
    try {
      await lock.writeFile(JSON.stringify({ pid: process.pid, requestKey, createdAt: new Date().toISOString() }));
      const result = await runBounded({ request, sources, replay, model });
      const receipt = { schema: "lifeline-minimax-single-position-comparison-v2",
        scope: "SINGLE-POSITION-DIAGNOSTIC-ONLY", requestKey, model, request,
        sourceHashes: modelSources, aiSourcePath: sourcePaths[model],
        exportPath, createdAt: new Date().toISOString(),
        notes: ["No claim of general playing-strength improvement.",
          "Old/new names identify local source snapshots, not proven historical server versions.",
          "Both models use identical frozen current engine source with the replay's explicit rules version.",
          "The independent next-cut diagnostic enumerates canonical legal cuts after the selected first move; it does not call the AI threat evaluator.",
          "Search and independent diagnostics must both finish inside the same worker deadline."],
        ...result };
      temporary = `${destination}.${randomUUID()}.tmp`;
      await fs.writeFile(temporary, `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });
      await fs.rename(temporary, destination);
      temporary = null;
      console.log(JSON.stringify({ model, status: receipt.status, reused: false,
        originalStatePreserved: receipt.originalStatePreserved, receipt: destination }));
    } finally {
      if (temporary) await fs.unlink(temporary).catch(() => {});
      await lock.close();
      await fs.unlink(lockPath);
    }
  }
}

if (isMainThread) {
  await main().catch((error) => { console.error(JSON.stringify(errorSummary(error))); process.exitCode = 1; });
} else {
  await workerRun();
}
