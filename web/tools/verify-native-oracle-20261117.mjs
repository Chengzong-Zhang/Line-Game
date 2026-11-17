// Bounded independent exhaustive DFS cross-check; compact receipt and raw trees.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { GameEngine } from "../web前端/GameEngine.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";
import {
  cloneNativeTerminalSource,
  solveNativeTerminal,
} from "./native-terminal-oracle-20261117.mjs";

const rawDir = "working/tmp/ai-root-cause-20261117/oracle",
  scanDir = `${rawDir}/seed-20261117-a`;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const raw = (name) => readFileSync(new URL(name, import.meta.url));
const hashes = {
  oracle: hash(raw("./native-terminal-oracle-20261117.mjs")),
  verifier: hash(raw("./verify-native-oracle-20261117.mjs")),
  engine: hash(raw("../web前端/GameEngine.js")),
  stateProtocol: hash(raw("../web前端/AIStateProtocol.js")),
};
const STOP = Symbol("bounded independent DFS");

function build(rec) {
  const g = new GameEngine(rec.settings);
  g._isReplayingBatch = true;
  assert.deepEqual(serializeEngineState(g), rec.timeline[0]);
  for (let i = 0; i < rec.prefix.length; i++) {
    const step = rec.prefix[i];
    assert.equal(g.currentPlayer, step.actor, `actor at step ${i}`);
    const result = step.type === "pass" ? g.skipTurn() : g.playMove(step.point);
    assert.equal(result.success, true, `legality at step ${i}`);
    assert.deepEqual(
      serializeEngineState(g),
      rec.timeline[i + 1],
      `timeline at step ${i}`,
    );
  }
  assert.equal(rec.timeline.length, rec.prefix.length + 1);
  assert.deepEqual(serializeEngineState(g), rec.state);
  assert.equal(hash(JSON.stringify(rec.state)), rec.inputSha256);
  return g;
}

function checkClone(g) {
  const before = g._captureReplayState(),
    wire = serializeEngineState(g);
  const copy = cloneNativeTerminalSource(g);
  assert.deepEqual(serializeEngineState(copy), wire);
  assert.deepEqual(copy._captureReplayState(), before);
  assert.equal(copy.hasCustomInitialPositions, g.hasCustomInitialPositions);
  assert.equal(copy.hasCustomInitialRoots, g.hasCustomInitialRoots);
  assert.deepEqual(g._captureReplayState(), before);
  return {
    hasCustomInitialPositions: copy.hasCustomInitialPositions,
    hasCustomInitialRoots: copy.hasCustomInitialRoots,
    serializedEqual: true,
    replayStateEqual: true,
  };
}

function child(index) {
  const rec = JSON.parse(
    readFileSync(`${scanDir}/${String(index).padStart(3, "0")}.json`),
  );
  const started = performance.now(),
    deadline = started + 4750,
    maxNodes = 100000;
  const g = build(rec),
    initial = g._captureReplayState(),
    actor = g.currentPlayer;
  const clone = checkClone(g);
  let nodes = 0,
    reason = null;
  const check = () => {
    if (performance.now() >= deadline) {
      reason = "time";
      throw STOP;
    }
  };
  const call = (fn) => {
    check();
    const v = fn();
    check();
    return v;
  };
  function dfs() {
    check();
    if (nodes >= maxNodes) {
      reason = "nodes";
      throw STOP;
    }
    nodes++;
    if (g.gameOver) {
      call(() => g._updateTerritories());
      const areas = Object.fromEntries(
        g.activePlayers.map((p) => [p, g.cachedTerritories[p].area]),
      );
      const other = g.activePlayers.find((p) => p !== actor),
        outcome = Math.sign(areas[actor] - areas[other]);
      return {
        outcome,
        line: [],
        areas,
        tree: { terminal: true, areas, outcome },
      };
    }
    const who = g.currentPlayer;
    const actions = call(() => g.getLegalMoves(who)).map((m) => ({
      type: "move",
      point: [...m.point],
    }));
    actions.push({ type: "pass", point: null });
    let best = null;
    const children = [];
    for (const a of actions) {
      const saved = call(() => g._captureReplayState());
      let child;
      try {
        const applied = call(() =>
          a.type === "pass" ? g.skipTurn() : g.playMove(a.point),
        );
        assert.equal(applied.success, true);
        child = dfs();
      } finally {
        g._restoreReplayState(saved);
      }
      check();
      const line = [{ actor: who, ...a }, ...child.line];
      children.push({ action: a, child: child.tree });
      if (
        best === null ||
        (who === actor
          ? child.outcome > best.outcome
          : child.outcome < best.outcome) ||
        (child.outcome === best.outcome && line.length < best.line.length)
      )
        best = { outcome: child.outcome, line, areas: child.areas };
    }
    return { ...best, tree: { actor: who, children, outcome: best.outcome } };
  }
  let exhaustive = [],
    tree = [];
  try {
    const actions = call(() => g.getLegalMoves()).map((m) => ({
      type: "move",
      point: [...m.point],
    }));
    actions.push({ type: "pass", point: null });
    for (const action of actions) {
      const saved = call(() => g._captureReplayState());
      let answer;
      try {
        const result = call(() =>
          action.type === "pass" ? g.skipTurn() : g.playMove(action.point),
        );
        assert.equal(result.success, true);
        answer = dfs();
      } finally {
        g._restoreReplayState(saved);
      }
      exhaustive.push({
        ...action,
        outcome: answer.outcome,
        line: [{ actor, ...action }, ...answer.line],
        areas: answer.areas,
      });
      tree.push({ action, child: answer.tree });
    }
  } catch (e) {
    if (e !== STOP) throw e;
  }
  assert.deepEqual(g._captureReplayState(), initial);
  if (reason)
    return {
      index,
      status: "unknown",
      reason,
      nodes,
      elapsedMs: performance.now() - started,
      sourceUnchanged: true,
    };
  const remaining = deadline - performance.now();
  if (remaining <= 0 || nodes >= maxNodes)
    return {
      index,
      status: "unknown",
      reason: "budget-before-oracle",
      nodes,
      elapsedMs: performance.now() - started,
      sourceUnchanged: true,
    };
  const oracle = solveNativeTerminal(g, {
    timeMs: remaining,
    maxNodes: maxNodes - nodes,
  });
  assert.deepEqual(g._captureReplayState(), initial);
  const limited = solveNativeTerminal(g, {
    timeMs: Math.max(1, deadline - performance.now()),
    maxNodes: 1,
  });
  assert.deepEqual(g._captureReplayState(), initial);
  if (oracle.status !== "solved")
    return {
      index,
      status: "unknown",
      reason: "oracle-" + oracle.reason,
      nodes,
      oracle,
      sourceUnchanged: true,
    };
  assert.deepEqual(
    oracle.actions.map(({ type, point, outcome }) => ({
      type,
      point,
      outcome,
    })),
    exhaustive.map(({ type, point, outcome }) => ({ type, point, outcome })),
  );
  assert.deepEqual(
    rec.result.actions.map(({ type, point, outcome }) => ({
      type,
      point,
      outcome,
    })),
    exhaustive.map(({ type, point, outcome }) => ({ type, point, outcome })),
  );
  if (index === 4) {
    assert.deepEqual(
      exhaustive.map((x) => x.outcome),
      [0, 1],
    );
  }
  const text = JSON.stringify({
    index,
    inputSha256: rec.inputSha256,
    actor,
    tree,
  });
  const treePath = `${rawDir}/crosscheck-tree-${String(index).padStart(3, "0")}.json`;
  writeFileSync(treePath, text + "\n", { flag: "wx" });
  return {
    index,
    status: "match",
    inputSha256: rec.inputSha256,
    timelineSteps: rec.prefix.length,
    actor,
    clone,
    sourceUnchanged: true,
    limitedStatus: limited.status,
    nodes,
    oracleNodes: oracle.nodes,
    elapsedMs: performance.now() - started,
    actions: exhaustive,
    treePath,
    treeSha256: hash(text),
  };
}

if (process.argv[2] === "--child") {
  try {
    console.log(JSON.stringify(child(Number(process.argv[3]))));
  } catch (error) {
    console.error(error.stack);
    process.exitCode = 1;
  }
} else {
  // Different source identity flags should round-trip even if the roots happen
  // to equal the defaults. This checks metadata plus the complete rule state.
  const plain = new GameEngine({
    gridSize: 5,
    playerCount: 2,
    rulesVersion: "territory-v3",
  });
  const variants = [
    {},
    { initialPositions: plain.initialPositions },
    { initialRoots: plain.initialRoots },
    {
      initialPositions: plain.initialPositions,
      initialRoots: plain.initialRoots,
    },
  ];
  const cloneVariants = variants.map((options) =>
    checkClone(
      new GameEngine({
        gridSize: 5,
        playerCount: 2,
        rulesVersion: "territory-v3",
        ...options,
      }),
    ),
  );
  const results = [];
  mkdirSync(rawDir, { recursive: true });
  for (const index of [4, 12, 86]) {
    const proc = spawnSync(
      process.execPath,
      [fileURLToPath(import.meta.url), "--child", String(index)],
      { encoding: "utf8", timeout: 5000, maxBuffer: 4 * 1024 * 1024 },
    );
    if (proc.status === 0) results.push(JSON.parse(proc.stdout));
    else
      results.push({
        index,
        status: "unknown",
        reason: proc.error?.code === "ETIMEDOUT" ? "external-timeout" : "error",
        detail: String(proc.error ?? proc.stderr).slice(0, 2000),
      });
  }
  const receipt = {
    schema: "native-terminal-oracle-crosscheck-v1",
    method:
      "independent no-pruning native exhaustive minimax; every root and every descendant legal placement and PASS; actual actor; native area; shortest line among equal minimax outcomes",
    command: "node web/tools/verify-native-oracle-20261117.mjs",
    scope:
      "three selected previously sampled g5 states, not a product strength evaluation",
    limits: {
      externalMsPerState: 5000,
      internalMsPerState: 4750,
      maxTotalNodesPerState: 100000,
    },
    hashes,
    cloneVariants,
    results,
  };
  writeFileSync(
    "working/docs/verification/ai-root-cause-20261117/oracle-crosscheck-results.json",
    JSON.stringify(receipt, null, 2) + "\n",
    { flag: "wx" },
  );
  console.log(JSON.stringify(receipt));
  if (results.some((result) => result.status !== "match")) process.exitCode = 1;
}
