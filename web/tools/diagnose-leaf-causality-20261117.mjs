import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { GameEngine } from "../web前端/GameEngine.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";
// This is exactly the specifier used by AIWorker, including the query string.
import {
  MinimaxAI,
  saveState,
  restoreState,
} from "../web前端/AIEngine.js?v=20261029-unified-r1";
import { solveNativeTerminal } from "./native-terminal-oracle-20261117.mjs";

const sha = (x) => createHash("sha256").update(x).digest("hex");
const hash = (x) => sha(JSON.stringify(x));
const sourceFiles = [
  "AIEngine.js",
  "AIWorker.js",
  "GameEngine.js",
  "AIStateProtocol.js",
  "RootTacticalOverlay.js",
];
const sources = Object.fromEntries(
  sourceFiles.map((f) => [
    f,
    sha(readFileSync(new URL(`../web前端/${f}`, import.meta.url))),
  ]),
);
const fixture = (index) =>
  JSON.parse(
    readFileSync(
      `working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/${index}.json`,
      "utf8",
    ),
  );
const pointKey = (p) => (p === null ? "PASS" : JSON.stringify(p));
function replay(f) {
  const g = new GameEngine({ ...f.settings, deferTerritoryUpdates: true });
  g._isReplayingBatch = true;
  for (const [i, a] of f.prefix.entries()) {
    assert.equal(g.currentPlayer, a.actor, `actor at prefix ${i}`);
    const result = a.type === "pass" ? g.skipTurn() : g.playMove(a.point);
    assert.equal(result.success, true, `illegal prefix ${i}: ${result.reason}`);
  }
  g._isReplayingBatch = false;
  const state = serializeEngineState(g);
  assert.equal(
    hash(state),
    hash(f.state),
    "replayed complete serialization differs from fixture",
  );
  return { g, state };
}
// Observe the root ranking at the existing score sort; this is read-only
// instrumentation, and records a lower-ranked PASS that the public API omits.
function observeSearch(g, depth, normalize, budgetMs = 3000) {
  const actor = g.currentPlayer,
    ai = new MinimaxAI(depth),
    originalEvaluate = ai.evaluate;
  const stateBefore = serializeEngineState(g),
    stateHash = hash(stateBefore);
  const expected = new Set([
    ...g.getLegalMoves(actor).map((m) => pointKey(m.point)),
    "PASS",
  ]);
  const calls = { evaluations: 0, normalizedToTerminal: 0, examples: [] };
  if (normalize)
    ai.evaluate = function (engine, player) {
      const snapshot = saveState(engine),
        before = {
          gameOver: engine.gameOver,
          currentPlayer: engine.currentPlayer,
          consecutiveSkips: engine.consecutiveSkips,
        };
      try {
        calls.evaluations++;
        if (!engine.gameOver) engine._checkAndAutoSkip();
        if (!before.gameOver && engine.gameOver) {
          calls.normalizedToTerminal++;
          if (calls.examples.length < 3)
            calls.examples.push({
              before,
              after: {
                gameOver: engine.gameOver,
                currentPlayer: engine.currentPlayer,
                consecutiveSkips: engine.consecutiveSkips,
              },
              winner: engine.getWinner(),
            });
        }
        return originalEvaluate.call(this, engine, player);
      } finally {
        restoreState(engine, snapshot);
      }
    };
  const originalSort = Array.prototype.sort,
    observations = [];
  Array.prototype.sort = function (...args) {
    const result = originalSort.apply(this, args);
    if (
      this.length === expected.size &&
      this.some((m) => m && m.point === null && typeof m.score === "number") &&
      this.every(
        (m) =>
          m && typeof m.score === "number" && expected.has(pointKey(m.point)),
      )
    )
      observations.push(
        this.map((m) => ({
          point: m.point,
          score: m.score,
          type: m.type ?? "move",
        })),
      );
    return result;
  };
  const started = performance.now();
  let moves;
  try {
    moves = ai.getTopMoves(g, actor, Math.max(2, expected.size), {
      deadline: started + budgetMs,
    });
  } finally {
    Array.prototype.sort = originalSort;
    ai.evaluate = originalEvaluate;
  }
  assert.equal(
    hash(serializeEngineState(g)),
    stateHash,
    "search mutated source state",
  );
  return {
    depth,
    normalize,
    budgetMs,
    elapsedMs: performance.now() - started,
    moves,
    searchStats: ai.lastSearch,
    sortedRootsBeforePreference: observations.at(-1) ?? null,
    rootCaptureCount: observations.length,
    leafNormalization: calls,
  };
}
function transition(f) {
  const { g } = replay(f),
    point = f.terminalTransitions[0].point;
  const out = [];
  for (const shortcut of [false, true]) {
    const { g: e } = replay(f);
    e._isReplayingBatch = true;
    const original = e._checkAndAutoSkip;
    if (shortcut) e._checkAndAutoSkip = () => {};
    let result;
    try {
      result = e.playMove(point);
    } finally {
      e._checkAndAutoSkip = original;
    }
    assert.equal(result.success, true);
    const before = {
      gameOver: e.gameOver,
      currentPlayer: e.currentPlayer,
      consecutiveSkips: e.consecutiveSkips,
    };
    const ai = new MinimaxAI(1),
      raw = ai.evaluate(e, g.currentPlayer);
    if (!e.gameOver) e._checkAndAutoSkip();
    const after = {
      gameOver: e.gameOver,
      currentPlayer: e.currentPlayer,
      consecutiveSkips: e.consecutiveSkips,
    };
    const normalized = ai.evaluate(e, g.currentPlayer);
    if (e.gameOver) e._updateTerritories();
    out.push({
      shortcut,
      point,
      before,
      after,
      raw,
      normalized,
      winner: e.gameOver ? e.getWinner() : null,
      areas: e.gameOver
        ? Object.fromEntries(
            e.activePlayers.map((p) => [p, e.cachedTerritories[p].area]),
          )
        : null,
    });
  }
  return out;
}
async function worker(state, depth, budgetMs = 3000) {
  const messages = [];
  globalThis.self ??= {};
  globalThis.self.postMessage = (m) => messages.push(structuredClone(m));
  await import("../web前端/AIWorker.js?leaf-causality-20261117");
  await self.onmessage({
    data: {
      type: "COMPUTE",
      requestId: `leaf-${depth}`,
      serializedState: state,
      aiPlayer: state.currentPlayer,
      strategy: "minimax",
      depth,
      timeLimitMs: budgetMs,
      topN: 5,
      seed: 20261117,
    },
  });
  const result = messages.find((m) => m.type === "RESULT");
  assert.ok(result, JSON.stringify(messages));
  return { depth, messages };
}
if (process.argv.includes("--exact-leaf")) {
  const f = fixture("004"),
    { g, state } = replay(f),
    actor = g.currentPlayer,
    before = hash(state);
  const baseline = observeSearch(g, 2, false),
    ai = new MinimaxAI(2),
    oldEvaluate = ai.evaluate;
  const oldSort = Array.prototype.sort,
    observations = [],
    leaves = [],
    started = performance.now(),
    cpuStart = process.cpuUsage();
  const stop = Symbol("unknown or CPU budget");
  let error = null,
    moves = [];
  const expected = new Set([
    ...g.getLegalMoves(actor).map((m) => pointKey(m.point)),
    "PASS",
  ]);
  const cpuMs = () => {
    const c = process.cpuUsage(cpuStart);
    return (c.user + c.system) / 1000;
  };
  ai.evaluate = function (engine, player) {
    if (engine.gameOver) {
      const score = oldEvaluate.call(this, engine, player);
      leaves.push({
        kind: "native-terminal",
        stateHash: hash(serializeEngineState(engine)),
        actor: engine.currentPlayer,
        score,
      });
      return score;
    }
    if (cpuMs() > 5000) {
      leaves.push({
        kind: "nonterminal",
        status: "unknown",
        reason: "cpu-limit",
      });
      throw stop;
    }
    const stateHash = hash(serializeEngineState(engine)),
      leafActor = engine.currentPlayer;
    const solved = solveNativeTerminal(engine, {
      timeMs: 1000,
      maxNodes: 100000,
    });
    const score =
      solved.status === "solved"
        ? 1000000 * solved.outcome * (leafActor === player ? 1 : -1)
        : null;
    leaves.push({
      kind: "nonterminal",
      stateHash,
      leafActor,
      rootPlayer: player,
      score,
      solver: solved,
    });
    if (solved.status !== "solved" || cpuMs() > 5000) throw stop;
    return score;
  };
  Array.prototype.sort = function (...args) {
    const result = oldSort.apply(this, args);
    if (
      this.length === expected.size &&
      this.some((m) => m && m.point === null && typeof m.score === "number") &&
      this.every(
        (m) =>
          m && typeof m.score === "number" && expected.has(pointKey(m.point)),
      )
    )
      observations.push(
        this.map((m) => ({
          point: m.point,
          score: m.score,
          type: m.type ?? "move",
        })),
      );
    return result;
  };
  try {
    moves = ai.getTopMoves(g, actor, expected.size, {
      deadline: performance.now() + 9000,
    });
  } catch (e) {
    if (e === stop) error = "unknown-or-cpu-limit";
    else throw e;
  } finally {
    Array.prototype.sort = oldSort;
    ai.evaluate = oldEvaluate;
  }
  assert.equal(hash(serializeEngineState(g)), before, "source state changed");
  const complete =
    !error &&
    !ai.lastSearch?.partial &&
    leaves.every(
      (x) => x.kind === "native-terminal" || x.solver?.status === "solved",
    );
  const out = {
    schema: "leaf-exact-value-causality-v1",
    command: "node web/tools/diagnose-leaf-causality-20261117.mjs --exact-leaf",
    case: "004",
    fixtureHash: sha(
      readFileSync(
        "working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/004.json",
      ),
    ),
    stateHash: before,
    oracle: f.result,
    sources,
    oracleSourceSha256: sha(
      readFileSync(
        new URL("./native-terminal-oracle-20261117.mjs", import.meta.url),
      ),
    ),
    limits: {
      perLeafTimeMs: 1000,
      perLeafNodes: 100000,
      cpuMs: 5000,
      wallExternalMs: 10000,
    },
    baseline,
    counterfactual: {
      complete,
      error,
      moves,
      searchStats: ai.lastSearch,
      sortedRootsBeforePreference: observations.at(-1) ?? null,
      leaves,
      cpuMs: cpuMs(),
      elapsedMs: performance.now() - started,
    },
    scope:
      "Only nonterminal leaf value replaced with exhaustive terminal WDL; actor perspective converted to root actor; unknown aborts comparison. Existing root risk, cap and preferences retained.",
  };
  writeFileSync(
    "working/docs/verification/ai-root-cause-20261117/leaf-exact-value-causality.json",
    JSON.stringify(out, null, 2) + "\n",
    { flag: "wx" },
  );
  console.log(
    JSON.stringify({
      complete,
      error,
      moves,
      roots: out.counterfactual.sortedRootsBeforePreference,
      leaves: leaves.length,
      cpuMs: cpuMs(),
      elapsedMs: out.counterfactual.elapsedMs,
    }),
  );
} else {
  const report = {
    schema: "leaf-causality-v1",
    command: "node web/tools/diagnose-leaf-causality-20261117.mjs",
    sources,
    limitation:
      "bounded depths and per-call wall deadlines; roots are selectively searched with cap and tactical preferences; native oracle results are cited from saved fixture, not recomputed",
    cases: {},
  };
  for (const id of ["004", "086"]) {
    const f = fixture(id),
      { state } = replay(f),
      rows = [];
    for (const depth of [1, 2, 3, 4])
      for (const normalize of [false, true]) {
        const { g } = replay(f);
        const row = observeSearch(g, depth, normalize);
        const selected = row.moves[0]?.point ?? null;
        row.oracleSelected =
          f.result.actions.find(
            (x) => pointKey(x.point) === pointKey(selected),
          ) ?? null;
        rows.push(row);
      }
    report.cases[id] = {
      fixtureHash: sha(
        readFileSync(
          `working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/${id}.json`,
        ),
      ),
      stateHash: hash(state),
      prefix: f.prefix,
      oracle: f.result,
      rows,
      ...(id === "086" ? { transition: transition(f) } : {}),
      worker: await worker(state, 2),
    };
  }
  writeFileSync(
    "working/docs/verification/ai-root-cause-20261117/leaf-causality.json",
    JSON.stringify(report, null, 2) + "\n",
    { flag: "wx" },
  );
  console.log(
    JSON.stringify({
      status: "complete",
      cases: Object.fromEntries(
        Object.entries(report.cases).map(([k, v]) => [
          k,
          v.rows.map((r) => ({
            depth: r.depth,
            normalize: r.normalize,
            first: r.moves[0],
            stats: r.searchStats,
            leafs: r.leafNormalization.normalizedToTerminal,
          })),
        ]),
      ),
    }),
  );
}
