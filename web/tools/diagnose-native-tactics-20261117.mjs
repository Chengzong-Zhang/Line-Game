import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../web前端/GameEngine.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";

const base = new URL("../web前端/", import.meta.url);
const load = (p) => JSON.parse(readFileSync(new URL(p, base), "utf8"));
const hash = (v) =>
  createHash("sha256")
    .update(typeof v === "string" ? v : JSON.stringify(v))
    .digest("hex");
const tactical = load("tests/fixtures/multiplayer-cut-chain-defense-v1.json");
const duel = load("tests/fixtures/minimax-defense.json");
const passes = load("tests/fixtures/pass-discipline-v2-real-states.json");
const shaFiles = [
  "GameEngine.js",
  "AIEngine.js",
  "AIWorker.js",
  "AIStateProtocol.js",
  "MultiplayerHardWorkerRuntime.js",
  "MultiplayerHardRuntime.js",
  "MultiplayerSearch.js",
  "MultiplayerStandardDefense.js",
];
const sourceHashes = Object.fromEntries(
  shaFiles.map((p) => [p, hash(readFileSync(new URL(p, base)).toString())]),
);
const act = (g, point) => {
  const r = point === null ? g.skipTurn() : g.playMove(point);
  assert.equal(
    r.success,
    true,
    JSON.stringify({ point, actor: g.currentPlayer, r }),
  );
};
function build(job) {
  let g,
    prefix,
    alternatives = [];
  if (job.kind === "duel") {
    const f = duel.fixtures[job.index];
    g = new GameEngine({
      gridSize: f.gridSize,
      playerCount: 2,
      rulesVersion: "territory-v3",
      deferTerritoryUpdates: true,
    });
    prefix = f.moves.map((point) => ({ point }));
    alternatives = [f.legacyMove, f.defensiveWitness];
  } else if (job.kind === "tactical") {
    const f = tactical.fixtures[job.index],
      v = tactical.coordinateVariants.triangle;
    g = new GameEngine({
      gridSize: v.gridSize,
      playerCount: 3,
      boardShape: "triangle",
      rulesVersion: "territory-v3",
      initialPositions: v.initialPositions,
      turnOrder: ["BLACK", "WHITE", "PURPLE"],
      deferTerritoryUpdates: true,
    });
    prefix = [];
    for (let i = 0; i < f.prefix.length; i++) {
      prefix.push({ point: f.prefix[i], actor: i % 2 ? "WHITE" : "BLACK" });
      if (i % 2) prefix.push({ point: null, actor: "PURPLE" });
    }
    alternatives = [f.candidate, f.alternative, null];
  } else if (job.kind === "oracle") {
    const f = JSON.parse(
      readFileSync(
        `working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/${String(job.index).padStart(3, "0")}.json`,
      ),
    );
    g = new GameEngine({ ...f.settings, deferTerritoryUpdates: true });
    prefix = f.prefix;
    alternatives = [];
  } else {
    const f = passes.cases[job.index],
      game = passes.games[f.gameId],
      o = game.openingState;
    g = new GameEngine({
      gridSize: o.gridSize,
      playerCount: o.playerCount,
      boardShape: o.boardShape,
      startPlayer: o.startPlayer,
      initialPositions: o.initialPositions,
      rulesVersion: o.rulesVersion,
      turnOrder: o.activePlayers,
      deferTerritoryUpdates: true,
    });
    prefix = game.prefix.slice(0, f.ply);
    alternatives = [f.expectedPoint, null];
  }
  g._isReplayingBatch = true;
  for (const step of prefix) {
    if (step.actor) assert.equal(g.currentPlayer, step.actor);
    act(g, step.point);
  }
  g._isReplayingBatch = false;
  return { g, prefix, alternatives };
}
function copy(g) {
  const e = new GameEngine({
    gridSize: g.gridSize,
    playerCount: g.playerCount,
    boardShape: g.boardShape,
    startPlayer: g.startPlayer,
    initialPositions: g.initialPositions,
    rulesVersion: g.rulesVersion,
    ...(g.explicitTurnOrder ? { turnOrder: g.turnOrder } : {}),
    deferTerritoryUpdates: true,
  });
  e._restoreReplayState(g._captureReplayState());
  e._isReplayingBatch = true;
  return e;
}
function count(g, p) {
  const nodes = g._getPlayerNodes(p).length;
  return { nodes, coverage: nodes + g._getPlayerLines(p).length };
}
function probe(g, point) {
  const p = g.currentPlayer,
    before = Object.fromEntries(g.activePlayers.map((x) => [x, count(g, x)])),
    e = copy(g),
    a = point === null ? e.skipTurn() : e.playMove(point);
  if (!a.success) return { point, legal: false, reason: a.reason };
  const after = Object.fromEntries(
      g.activePlayers.map((x) => [x, count(e, x)]),
    ),
    replies = [];
  if (!e.gameOver && e.currentPlayer !== p) {
    const line = e._getPlayerStates(p).line;
    for (const { point: r } of e.getLegalMoves()) {
      if (e._getState(r) !== line) continue;
      const c = copy(e);
      act(c, r);
      const remaining = count(c, p);
      const loss = {
        nodes: after[p].nodes - remaining.nodes,
        coverage: after[p].coverage - remaining.coverage,
      };
      if (loss.nodes > 0 || loss.coverage > 0)
        replies.push({
          actor: e.currentPlayer,
          point: r,
          loss,
          after: Object.fromEntries(
            c.activePlayers.map((x) => [x, count(c, x)]),
          ),
        });
    }
  }
  if (e.gameOver) {
    e._updateTerritories();
  }
  return {
    point,
    legal: true,
    before,
    after,
    replies,
    terminal: e.gameOver
      ? {
          winner: e.getWinner(),
          areas: Object.fromEntries(
            e.activePlayers.map((x) => [x, e.cachedTerritories[x]?.area]),
          ),
        }
      : null,
  };
}
async function child(job) {
  const { g, prefix, alternatives } = build(job),
    state = serializeEngineState(g),
    stateHash = hash(state),
    messages = [];
  if (job.kind === "oracle") {
    const f = JSON.parse(
      readFileSync(
        `working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/${String(job.index).padStart(3, "0")}.json`,
      ),
    );
    assert.equal(
      stateHash,
      hash(f.state),
      "replayed state differs from oracle",
    );
  }
  if (job.nativePass) {
    const p = probe(g, null);
    console.log(
      JSON.stringify({ job, stateHash, state, prefix, sourceHashes, probe: p }),
    );
    return;
  }
  globalThis.self = { postMessage: (m) => messages.push(structuredClone(m)) };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const u = new URL(input);
    if (u.protocol === "file:")
      return new Response(readFileSync(fileURLToPath(u)), { status: 200 });
    return originalFetch(input);
  };
  await import("../web前端/AIWorker.js?native-tactics-20261117");
  const isDuel = job.kind === "duel" || job.kind === "oracle";
  const request = {
    type: "COMPUTE",
    requestId: "native-tactics",
    serializedState: state,
    aiPlayer: g.currentPlayer,
    strategy: isDuel ? "minimax" : "multiplayer",
    ...(isDuel ? { depth: job.depth } : { modelId: "multiplayer-hard-v1" }),
    timeLimitMs: job.timeMs ?? 1000,
    topN: job.topN ?? 3,
    seed: 20261117,
  };
  const start = performance.now();
  await self.onmessage({ data: request });
  const result = messages.find((m) => m.type === "RESULT");
  assert.ok(result, JSON.stringify(messages));
  const chosen = result.moves[0];
  assert.ok(chosen);
  const points = [
    chosen.type === "pass" ? null : chosen.point,
    ...alternatives,
  ];
  const probes = points
    .filter(
      (p, i) =>
        points.findIndex((q) => JSON.stringify(q) === JSON.stringify(p)) === i,
    )
    .map((p) => probe(g, p));
  const response = {
    job,
    stateHash,
    state,
    prefix,
    sourceHashes,
    request,
    wallMs: Math.round(performance.now() - start),
    messages,
    result,
    probes,
  };
  console.log(JSON.stringify(response));
}
if (process.argv[2] === "--child") {
  await child(JSON.parse(process.argv[3]));
} else if (process.argv[2] === "--round2") {
  const out = "working/tmp/ai-root-cause-20261117/native-tactics-round2";
  mkdirSync(out, { recursive: false });
  const start = Date.now();
  let serial = 0,
    found = null;
  const run = (job) => {
    if (Date.now() - start > 110000) return null;
    const p = spawnSync(
      process.execPath,
      [fileURLToPath(import.meta.url), "--child", JSON.stringify(job)],
      { encoding: "utf8", timeout: 8000, maxBuffer: 20 * 1024 * 1024 },
    );
    let row = {
      job,
      status:
        p.status === 0
          ? "complete"
          : p.error?.code === "ETIMEDOUT"
            ? "timeout"
            : "error",
      error: p.status === 0 ? null : String(p.error ?? p.stderr).slice(0, 3000),
    };
    if (p.status === 0) {
      const a = JSON.parse(p.stdout);
      row = { ...row, ...a };
      if (job.kind === "oracle") {
        const oracle = JSON.parse(
          readFileSync(
            `working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/${String(job.index).padStart(3, "0")}.json`,
          ),
        );
        const point = a.result.moves[0]?.point ?? null;
        const selected = oracle.result.actions.find(
          (x) => JSON.stringify(x.point) === JSON.stringify(point),
        );
        row.oracle = {
          status: oracle.result.status,
          outcome: oracle.result.outcome,
          selected: selected ?? null,
          actions: oracle.result.actions,
        };
        row.mismatch =
          oracle.result.status === "solved" &&
          selected?.status === "solved" &&
          selected.outcome < oracle.result.outcome;
      }
    }
    writeFileSync(
      `${out}/${String(serial++).padStart(3, "0")}.json`,
      JSON.stringify(row, null, 2),
      { flag: "wx" },
    );
    console.log(
      JSON.stringify({
        job,
        status: row.status,
        error: row.error,
        pass: row.probe?.terminal,
        move: row.result?.moves?.[0],
        depth: row.result?.searchStats?.completedDepth,
        partial: row.result?.searchStats?.partial,
        oracle: row.oracle,
        mismatch: row.mismatch,
      }),
    );
    return row;
  };
  run({ kind: "tactical", index: 2, nativePass: true });
  for (const timeMs of [1000, 3000])
    run({ kind: "tactical", index: 2, timeMs, topN: 5 });
  const priority = [4, 12],
    rest = readdirSync(
      "working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a",
    )
      .filter((x) => /^\d{3}\.json$/.test(x))
      .map((x) => Number(x.slice(0, 3)))
      .filter((i) => !priority.includes(i));
  outer: for (const i of [...priority, ...rest]) {
    const f = JSON.parse(
      readFileSync(
        `working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/${String(i).padStart(3, "0")}.json`,
      ),
    );
    if (f.result.status !== "solved") continue;
    for (const depth of priority.includes(i) ? [2, 3, 4] : [2, 4]) {
      const row = run({
        kind: "oracle",
        index: i,
        depth,
        timeMs: 3000,
        topN: 5,
      });
      if (!row) break outer;
      if (row.mismatch) {
        found = { index: i, depth };
        for (let repeat = 1; repeat <= 2; repeat++)
          run({
            kind: "oracle",
            index: i,
            depth,
            timeMs: 3000,
            topN: 5,
            repeat,
          });
        break outer;
      }
    }
  }
  writeFileSync(
    `${out}/summary.json`,
    JSON.stringify(
      { elapsedMs: Date.now() - start, units: serial, found },
      null,
      2,
    ),
    { flag: "wx" },
  );
} else if (process.argv[2] === "--check-chain") {
  const job = { kind: "tactical", index: 2 };
  const p = spawnSync(
    process.execPath,
    [fileURLToPath(import.meta.url), "--child", JSON.stringify(job)],
    { encoding: "utf8", timeout: 8000, maxBuffer: 20 * 1024 * 1024 },
  );
  if (p.status !== 0) {
    console.error(
      JSON.stringify({
        status: "INCOMPLETE",
        error: String(p.error ?? p.stderr),
      }),
    );
    process.exitCode = 2;
  } else {
    const a = JSON.parse(p.stdout);
    const chosen = a.probes[0];
    const reference = a.probes.find((x) => JSON.stringify(x.point) === "[6,4]");
    const worst = (x) => Math.max(0, ...x.replies.map((y) => y.loss.nodes));
    const capture = (x) => x.before.WHITE.nodes - x.after.WHITE.nodes;
    const bad =
      chosen.legal &&
      reference?.legal &&
      worst(chosen) > worst(reference) &&
      capture(chosen) <= capture(reference);
    console.log(
      JSON.stringify(
        {
          status: bad ? "FAIL_LOCAL_CUT_EXPOSURE" : "NO_LOCAL_FAILURE_OBSERVED",
          scope: "next WHITE direct cuts only, no full-game ordering claim",
          stateHash: a.stateHash,
          job: a.job,
          sourceHashes: a.sourceHashes,
          prefix: a.prefix,
          result: a.result,
          probes: a.probes,
        },
        null,
        2,
      ),
    );
    if (bad) process.exitCode = 1;
  }
} else if (process.argv[2] === "--summarize") {
  const dir = "working/tmp/ai-root-cause-20261117/native-tactics";
  const files = readdirSync(dir)
    .filter((x) => /^\d+\.json$/.test(x))
    .sort();
  const results = files.map((file) => {
    const r = JSON.parse(readFileSync(`${dir}/${file}`));
    return {
      file,
      job: r.job,
      stateHash: r.stateHash,
      wallMs: r.wallMs,
      move: r.result.moves[0],
      searchStats: r.result.searchStats,
      tacticalInfo: r.result.tacticalInfo,
      probes: r.probes,
    };
  });
  const witness = JSON.parse(readFileSync(`${dir}/02.json`));
  const receipt = {
    scope:
      "bounded diagnostic; immediate direct cuts by next actor only; no terminal win oracle",
    seed: 20261117,
    configuredWorkerTimeLimitMs: 1000,
    externalPerProcessLimitMs: 8000,
    unitOutputs: results.length,
    missingUnitNumbers: ["22"],
    missingUnitReason: "not retained after interrupted aggregate output",
    sourceHashes: witness.sourceHashes,
    witness: {
      stateHash: witness.stateHash,
      state: witness.state,
      prefix: witness.prefix,
      result: witness.result,
      probes: witness.probes,
    },
    results,
  };
  mkdirSync("working/docs/verification/ai-root-cause-20261117", {
    recursive: true,
  });
  writeFileSync(
    "working/docs/verification/ai-root-cause-20261117/native-tactics-results.json",
    JSON.stringify(receipt, null, 2),
    { flag: "wx" },
  );
  console.log(
    JSON.stringify({
      status: "salvaged",
      unitOutputs: results.length,
      missingUnitNumbers: receipt.missingUnitNumbers,
    }),
  );
} else {
  const out = "working/tmp/ai-root-cause-20261117/native-tactics";
  mkdirSync(out, { recursive: true });
  const jobs = [
    ...tactical.fixtures.map((_, index) => ({ kind: "tactical", index })),
    ...passes.cases.map((_, index) => ({ kind: "pass", index })),
    ...[2, 3, 4].flatMap((depth) =>
      duel.fixtures.map((_, index) => ({ kind: "duel", index, depth })),
    ),
  ];
  const started = Date.now(),
    rows = [];
  for (const [i, job] of jobs.entries()) {
    if (Date.now() - started > 105000) {
      rows.push({ job, status: "not-run-budget" });
      continue;
    }
    const s = Date.now(),
      p = spawnSync(
        process.execPath,
        [fileURLToPath(import.meta.url), "--child", JSON.stringify(job)],
        { encoding: "utf8", timeout: 8000, maxBuffer: 20 * 1024 * 1024 },
      );
    const path = `${out}/${String(i).padStart(2, "0")}.json`;
    let row;
    if (p.status === 0) {
      const data = JSON.parse(p.stdout);
      writeFileSync(path, JSON.stringify(data, null, 2), { flag: "wx" });
      row = {
        job,
        status: "complete",
        wallMs: Date.now() - s,
        stateHash: data.stateHash,
        result: data.result,
        probes: data.probes,
        raw: path,
      };
    } else
      row = {
        job,
        status: p.error?.code === "ETIMEDOUT" ? "timeout" : "error",
        wallMs: Date.now() - s,
        error: String(p.error ?? p.stderr).slice(0, 2000),
      };
    rows.push(row);
    console.log(
      JSON.stringify({
        job: row.job,
        status: row.status,
        wallMs: row.wallMs,
        stateHash: row.stateHash,
        move: row.result?.moves?.[0],
        error: row.error,
      }),
    );
  }
  const receipt = {
    seed: 20261117,
    timeoutMs: 8000,
    budgetMs: 105000,
    sourceHashes,
    elapsedMs: Date.now() - started,
    rows,
  };
  mkdirSync("working/docs/verification/ai-root-cause-20261117", {
    recursive: true,
  });
  writeFileSync(
    "working/docs/verification/ai-root-cause-20261117/native-tactics-results-run.json",
    JSON.stringify(receipt, null, 2),
    { flag: "wx" },
  );
}
