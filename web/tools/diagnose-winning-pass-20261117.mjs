// Isolated diagnostics, not a product change. Run only with an exclusive compute window.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../web前端/GameEngine.js?v=20261029-unified-r1";
import {
  deserializeEngineEdges,
  restoreEngineRootState,
  serializeEngineState,
} from "../web前端/AIStateProtocol.js?v=20261029-unified-r1";
import {
  restoreState,
  saveState,
} from "../web前端/AIEngine.js?v=20261029-unified-r1";

const root = new URL("../web前端/", import.meta.url),
  path = "working/tmp/ai-root-cause-20261117/native-tactics/02.json";
const frozen = JSON.parse(readFileSync(path, "utf8")),
  state = frozen.state;
const digest = (x) => createHash("sha256").update(x).digest("hex");
assert.equal(
  digest(JSON.stringify(state)),
  frozen.stateHash,
  "frozen input drifted",
);
const workerText = readFileSync(new URL("AIWorker.js", root), "utf8");
const sourceHash = digest(workerText);
assert.equal(
  sourceHash,
  frozen.sourceHashes["AIWorker.js"],
  "Worker no longer matches frozen failure",
);
const sources = ["GameEngine.js", "AIEngine.js", "AIStateProtocol.js"];
for (const f of sources)
  assert.equal(
    digest(readFileSync(new URL(f, root))),
    frozen.sourceHashes[f],
    `${f}: source mismatch`,
  );

function restored() {
  const s = state;
  const g = new GameEngine({
    gridSize: s.gridSize,
    playerCount: s.playerCount,
    boardShape: s.boardShape,
    startPlayer: s.startPlayer,
    ...(s.turnOrder !== undefined ? { turnOrder: s.turnOrder } : {}),
    initialPositions: s.initialPositions,
    initialRoots: s.initialRoots,
    rootMode: s.rootMode,
    rootRulesVersion: s.rootRulesVersion,
    rulesVersion: s.rulesVersion,
    protectionRule: s.protectionRule,
  });
  restoreEngineRootState(g, s);
  restoreState(g, {
    grid: new Map(s.gridEntries),
    edges: deserializeEngineEdges(s, g.activePlayers),
    historyHashes: new Set(s.historyHashes),
    roots: s.roots,
    rootActionsRemaining: s.rootActionsRemaining,
    consecutiveSkips: s.consecutiveSkips,
    resignedPlayers: new Set(s.resignedPlayers ?? []),
    currentPlayer: s.currentPlayer,
    gameOver: s.gameOver,
    turnCount: s.turnCount,
    positionRevision: s.positionRevision ?? 0,
    territoryStateRevision: s.territoryStateRevision ?? s.positionRevision ?? 0,
    territoryCacheRevision: s.territoryCacheRevision ?? -1,
    cachedTerritories: g.cachedTerritories,
  });
  assert.deepEqual(
    serializeEngineState(g),
    s,
    "Worker state restoration drift",
  );
  return g;
}
const clock = () => performance.now();
function measureStages() {
  const engine = restored(),
    actor = state.currentPlayer,
    remaining = engine.activePlayers.filter(
      (x) => !engine.resignedPlayers.has(x),
    );
  const input = {
    gameOver: engine.gameOver,
    currentPlayer: engine.currentPlayer,
    actor,
    activePlayers: engine.activePlayers,
    resignedPlayers: [...engine.resignedPlayers],
    remaining,
    consecutiveSkips: engine.consecutiveSkips,
    rootMode: engine.rootMode,
    rootRulesVersion: engine.rootRulesVersion,
    explicitTurnOrder: engine.explicitTurnOrder,
    turnOrder: engine.turnOrder,
    positionRevision: engine.positionRevision,
    serializedTerritoryStateRevision: state.territoryStateRevision ?? null,
    serializedTerritoryCacheRevision: state.territoryCacheRevision ?? null,
    territoryStateRevision: engine._territoryStateRevision,
    territoryCacheRevision: engine._territoryCacheRevision,
  };
  const timings = {},
    mark = (name, fn) => {
      const start = clock(),
        v = fn();
      timings[name] = clock() - start;
      return v;
    };
  const isolated = mark(
    "constructMs",
    () =>
      new GameEngine({
        gridSize: engine.gridSize,
        playerCount: engine.playerCount,
        boardShape: engine.boardShape,
        startPlayer: engine.startPlayer,
        ...(engine.explicitTurnOrder
          ? { turnOrder: [...engine.turnOrder] }
          : {}),
        initialPositions: engine.initialPositions,
        initialRoots: engine.initialRoots,
        rootMode: engine.rootMode,
        rootRulesVersion: engine.rootRulesVersion,
        rulesVersion: engine.rulesVersion,
        protectionRule: engine.protectionRule,
        deferTerritoryUpdates: true,
      }),
  );
  const snapshot = mark("saveMs", () => saveState(engine));
  mark("restoreMs", () => restoreState(isolated, snapshot));
  isolated._isReplayingBatch = true;
  const hasNonPassAction = mark("hasValidMovesMs", () =>
    isolated.rootMode === "classic"
      ? isolated._hasValidMoves(actor)
      : isolated._hasAnyNonPassAction(actor),
  );
  const skipped = mark("skipTurnMs", () => isolated.skipTurn());
  const gameOver = isolated.gameOver;
  mark("updateTerritoriesMs", () =>
    GameEngine.prototype._updateTerritories.call(isolated),
  );
  const areas = Object.fromEntries(
    remaining.map((x) => [x, isolated.cachedTerritories[x].area]),
  );
  const winner = mark("getWinnerMs", () => isolated.getWinner());
  return {
    input,
    timings,
    totalMs: Object.values(timings).reduce((a, b) => a + b, 0),
    hasNonPassAction,
    skipped,
    gameOver,
    areas,
    winner,
    terminalRevisions: {
      territoryStateRevision: isolated._territoryStateRevision,
      territoryCacheRevision: isolated._territoryCacheRevision,
    },
  };
}
function helperModuleSource() {
  const start = workerText.indexOf(
      "const TERMINAL_WINNING_PASS_WINDOW_MS = 60;",
    ),
    end = workerText.indexOf("\nself.onmessage =", start);
  assert(start >= 0 && end > start);
  const body = workerText
    .slice(start, end)
    .replace(
      "function canonicalTerminalWinningPass(",
      "export function canonicalTerminalWinningPass(",
    );
  return `import { GameEngine } from ${JSON.stringify(new URL("GameEngine.js?v=20261029-unified-r1", root).href)};\nimport { restoreState, saveState } from ${JSON.stringify(new URL("AIEngine.js?v=20261029-unified-r1", root).href)};\n${body}`;
}
async function helper(mode, g = restored()) {
  const src = helperModuleSource(),
    mod = await import(
      "data:text/javascript;base64," + Buffer.from(src).toString("base64")
    );
  const start = clock();
  let ticks = 0;
  const now =
    mode === "fixed-clock"
      ? () => 0
      : mode === "expired-clock"
        ? () => (ticks++ === 0 ? 0 : 60)
        : undefined;
  const value = now
    ? mod.canonicalTerminalWinningPass(g, g.currentPlayer, now)
    : mod.canonicalTerminalWinningPass(g, g.currentPlayer);
  return {
    mode,
    value,
    elapsedMs: clock() - start,
    helperSourceSha256: digest(src),
    clockCalls: now ? ticks : null,
  };
}
async function oracle004() {
  const rec = JSON.parse(
    readFileSync(
      "working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/004.json",
      "utf8",
    ),
  );
  const g = new GameEngine({ ...rec.settings, deferTerritoryUpdates: true });
  g._isReplayingBatch = true;
  for (const action of rec.prefix) {
    assert.equal(g.currentPlayer, action.actor);
    const r = action.type === "pass" ? g.skipTurn() : g.playMove(action.point);
    assert(r.success);
  }
  assert.deepEqual(serializeEngineState(g), rec.state);
  const before = {
    actor: g.currentPlayer,
    consecutiveSkips: g.consecutiveSkips,
    remaining: g.activePlayers.filter((p) => !g.resignedPlayers.has(p)),
    gameOver: g.gameOver,
    rootMode: g.rootMode,
  };
  const actual = await helper("actual", g),
    fixed = await helper("fixed-clock", g);
  const pass = g.skipTurn();
  let areas = null,
    winner = null;
  if (g.gameOver) {
    GameEngine.prototype._updateTerritories.call(g);
    areas = Object.fromEntries(
      g.activePlayers.map((p) => [p, g.cachedTerritories[p].area]),
    );
    winner = g.getWinner();
  }
  return {
    stateHash: digest(JSON.stringify(rec.state)),
    state: rec.state,
    prefix: rec.prefix,
    before,
    helperGuardEligible:
      before.consecutiveSkips === before.remaining.length - 1,
    actual,
    fixed,
    pass: {
      success: pass.success,
      gameOver: g.gameOver,
      consecutiveSkips: g.consecutiveSkips,
      areas,
      winner,
    },
  };
}
async function worker(mode) {
  const messages = [],
    originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const u = new URL(input);
    return u.protocol === "file:"
      ? new Response(readFileSync(fileURLToPath(u)), { status: 200 })
      : originalFetch(input);
  };
  globalThis.self = { postMessage: (m) => messages.push(structuredClone(m)) };
  const target = "canonicalTerminalWinningPass(engine, aiPlayer)",
    injected = "canonicalTerminalWinningPass(engine, aiPlayer, () => 0)";
  let src = workerText;
  if (mode === "fixed-clock") {
    assert.equal(src.split(target).length, 2);
    src = src.replace(target, injected);
  }
  // Data modules cannot resolve relative imports. Resolve to the same file URLs
  // that the original Worker resolves, preserving query-qualified class identity.
  if (mode === "actual") {
    await import(new URL("AIWorker.js?winning-pass-causality", root));
  } else {
    src = src.replace(/(["'])(\.\/[^"']+)\1/g, (_m, _q, p) =>
      JSON.stringify(new URL(p, root).href),
    );
    await import(
      "data:text/javascript;base64," + Buffer.from(src).toString("base64")
    );
  }
  const req = {
    type: "COMPUTE",
    requestId: `winning-pass-${mode}`,
    serializedState: state,
    aiPlayer: state.currentPlayer,
    strategy: "multiplayer",
    modelId: "multiplayer-hard-v1",
    timeLimitMs: 3000,
    topN: 5,
    seed: 20261117,
  };
  const start = clock();
  await self.onmessage({ data: req });
  const result = messages.find((m) => m.type === "RESULT");
  assert(result, JSON.stringify(messages));
  return {
    mode,
    request: req,
    result,
    messages,
    elapsedMs: clock() - start,
    transform:
      mode === "fixed-clock"
        ? {
            singleBehaviorChange: { from: target, to: injected },
            importResolution:
              "relative specifiers converted to the same absolute file URLs",
            transformedSha256: digest(src),
          }
        : null,
  };
}
if (process.argv[2] === "--unit") {
  const mode = process.argv[3];
  let data;
  if (mode === "stages") data = measureStages();
  else if (mode === "oracle-004") data = await oracle004();
  else if (mode.startsWith("helper-")) data = await helper(mode.slice(7));
  else data = await worker(mode);
  console.log(
    JSON.stringify({
      mode,
      stateHash: frozen.stateHash,
      sourceHashes: frozen.sourceHashes,
      data,
    }),
  );
} else {
  const output = "working/tmp/ai-root-cause-20261117/winning-pass-causality";
  mkdirSync(output, { recursive: false });
  const plan = [
    "stages",
    "stages",
    "stages",
    "helper-actual",
    "helper-fixed-clock",
    "helper-expired-clock",
    "oracle-004",
    "actual",
    "fixed-clock",
  ];
  const rows = [],
    started = Date.now();
  for (const [i, mode] of plan.entries()) {
    if (Date.now() - started > 25000) {
      rows.push({ mode, status: "not-run-total-budget" });
      continue;
    }
    const proc = spawnSync(
      process.execPath,
      [fileURLToPath(import.meta.url), "--unit", mode],
      { encoding: "utf8", timeout: 8000, maxBuffer: 20 * 1024 * 1024 },
    );
    const row =
      proc.status === 0
        ? { status: "complete", ...JSON.parse(proc.stdout) }
        : {
            mode,
            status: proc.error?.code === "ETIMEDOUT" ? "timeout" : "error",
            error: String(proc.error ?? proc.stderr).slice(0, 4000),
          };
    writeFileSync(
      `${output}/${String(i).padStart(2, "0")}.json`,
      JSON.stringify(row, null, 2),
      { flag: "wx" },
    );
    rows.push(row);
    console.log(
      JSON.stringify({
        mode,
        status: row.status,
        error: row.error,
        value: row.data?.value,
        result: row.data?.result?.moves?.[0],
        timings: row.data?.timings,
      }),
    );
  }
  const receipt = {
    scope:
      "cold independent child processes; controlled clock replaces only helper clock at Worker call; no production source changed",
    frozenInputSha256: frozen.stateHash,
    workerSourceSha256: sourceHash,
    elapsedMs: Date.now() - started,
    rows,
  };
  mkdirSync("working/docs/verification/ai-root-cause-20261117", {
    recursive: true,
  });
  writeFileSync(
    "working/docs/verification/ai-root-cause-20261117/winning-pass-causality.json",
    JSON.stringify(receipt, null, 2),
    { flag: "wx" },
  );
}
