import assert from "node:assert/strict";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  readdirSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { Worker } from "node:worker_threads";
import { createHash } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import { GameEngine } from "../web前端/GameEngine.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";
import { solveNativeTerminal } from "./native-terminal-oracle-20261117.mjs";
const run = process.argv[3] ?? "v1";
if (!["v1", "v2", "v3"].includes(run))
  throw Error("namespace must be v1, v2 or v3");
const root =
    run === "v1"
      ? "working/tmp/ai-root-cause-20261117/paired"
      : `working/tmp/ai-root-cause-20261117/paired/${run}`,
  doc = "working/docs/verification/ai-root-cause-20261117",
  front = path.resolve("web/web前端");
const sha = (x) => createHash("sha256").update(x).digest("hex"),
  hash = (x) => sha(JSON.stringify(x));
const save = (p, v) =>
  writeFileSync(p, JSON.stringify(v, null, 2) + "\n", { flag: "wx" });
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const swap = (p) => (p === "BLACK" ? "WHITE" : "BLACK");
const sourcePath = (seed, index) =>
  `working/tmp/ai-root-cause-20261117/oracle/holdout-${seed}-v1/${String(index).padStart(3, "0")}.json`;
const get = (seed, index) => read(sourcePath(seed, index));
function apply(g, a) {
  assert.equal(g.currentPlayer, a.actor, "actual actor");
  const r = a.type === "pass" ? g.skipTurn() : g.playMove(a.point);
  assert.equal(r.success, true, `illegal ${JSON.stringify(a)} ${r.reason}`);
}
function replay(f, swapped = false) {
  const standard = new GameEngine({
    ...f.settings,
    deferTerritoryUpdates: true,
  });
  const init = standard.initialPositions;
  const g = swapped
    ? new GameEngine({
        ...f.settings,
        initialPositions: { BLACK: init.WHITE, WHITE: init.BLACK },
        startPlayer: swap(standard.startPlayer),
        turnOrder: standard.activePlayers.map(swap),
        deferTerritoryUpdates: true,
      })
    : standard;
  g._isReplayingBatch = true;
  for (const [i, a] of f.prefix.entries()) {
    apply(g, { ...a, actor: swapped ? swap(a.actor) : a.actor });
    if (!swapped)
      assert.equal(
        hash(serializeEngineState(g)),
        hash(f.timeline[i + 1]),
        `timeline ${i}`,
      );
  }
  g._isReplayingBatch = false;
  if (!swapped) {
    assert.equal(hash(serializeEngineState(g)), f.inputSha256);
    assert.equal(hash(serializeEngineState(g)), hash(f.state));
  }
  return g;
}
function holdout() {
  mkdirSync(root, { recursive: true });
  let rows = [];
  for (const seed of [20261118, 20261119])
    for (let i = 0; i < 24; i++) {
      const p = sourcePath(seed, i),
        f = read(p);
      let stateHash = null;
      if (f.prefix) stateHash = hash(serializeEngineState(replay(f)));
      rows.push({
        seed,
        index: i,
        raw: p,
        fileSha256: sha(readFileSync(p)),
        stateHash,
        status: f.result?.status ?? f.status,
        reference: f.result ?? null,
      });
    }
  const receipt = {
    schema: "paired-holdout-frozen-v1",
    independentTrainingSeeds: 0,
    parameters: {
      seeds: [20261118, 20261119],
      statesPerSeed: 24,
      gridSize: 5,
      minPly: 5,
      maxPly: 16,
      maxBranchesIncludingPass: 4,
      timeMs: 200,
      maxNodes: 100000,
    },
    rows,
  };
  save(`${doc}/paired-validation-holdout-v1.json`, receipt);
  console.log(
    JSON.stringify({
      states: rows.length,
      solved: rows.filter((x) => x.status === "solved").length,
      unknown: rows.filter((x) => x.status !== "solved").length,
    }),
  );
}
const deps = [
  "AIEngine.js",
  "GameEngine.js",
  "AIStateProtocol.js",
  "RootTacticalOverlay.js",
];
function setup() {
  mkdirSync(root, { recursive: true });
  const hold = read(`${doc}/paired-validation-holdout-v1.json`);
  for (const row of hold.rows)
    assert.equal(
      sha(readFileSync(row.raw)),
      row.fileSha256,
      "frozen fixture changed",
    );
  for (const f of deps) {
    const current = readFileSync(path.join(front, f)),
      old = execFileSync("git", ["show", `c83d177d:web/web前端/${f}`]);
    assert.equal(sha(current), sha(old), `baseline dependency differs ${f}`);
  }
  const old = execFileSync("git", [
    "show",
    "c83d177d:web/web前端/AIWorker.js",
  ]).toString();
  const transformed = old.replace(
    /(["'])\.\/([^"']+)\1/g,
    (_, q, p) => q + new URL(p, pathToFileURL(front + path.sep)).href + q,
  );
  const file = path.resolve(root, "baseline-worker-transformed.mjs");
  if (existsSync(file)) assert.equal(sha(readFileSync(file)), sha(transformed));
  else writeFileSync(file, transformed, { flag: "wx" });
  const input = {
    schema: "paired-execution-identity-v1",
    baselineCommit: "c83d177dd38f262363a4c1c9347776a91a173b5e",
    baselineOriginalSha256: sha(old),
    baselineTransformedSha256: sha(transformed),
    candidateSha256: sha(readFileSync(path.join(front, "AIWorker.js"))),
    exactSha256: sha(readFileSync(path.join(front, "ExactEndgame.js"))),
    oracleSha256: sha(
      readFileSync("web/tools/native-terminal-oracle-20261117.mjs"),
    ),
    witness004Sha256: sha(
      readFileSync(
        "working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/004.json",
      ),
    ),
    dependencies: Object.fromEntries(
      deps.map((f) => [f, sha(readFileSync(path.join(front, f)))]),
    ),
    scriptSha256: sha(readFileSync(fileURLToPath(import.meta.url))),
    holdoutSha256: sha(
      readFileSync(`${doc}/paired-validation-holdout-v1.json`),
    ),
    budget: {
      depth: 2,
      timeLimitMs: 3000,
      topN: 5,
      enableProgress: true,
      oracleTimeMs: 1000,
      oracleNodes: 100000,
      gameMaxMs: 10000,
      gameMaxActions: 40,
      batchMaxMs: 105000,
    },
    independentTrainingSeeds: 0,
  };
  const p = `${root}/identity.json`;
  if (existsSync(p))
    assert.equal(
      hash(read(p)),
      hash(input),
      "identity mismatch; refusing resume",
    );
  else save(p, input);
  return input;
}
async function worker(g, kind, depth = 2, externalMs = 4500) {
  const state = serializeEngineState(g),
    before = hash(state),
    url =
      kind === "baseline"
        ? pathToFileURL(path.resolve(root, "baseline-worker-transformed.mjs"))
            .href
        : pathToFileURL(path.join(front, "AIWorker.js")).href;
  const script = `import {parentPort,workerData} from 'node:worker_threads';import {readFileSync} from 'node:fs';import {fileURLToPath} from 'node:url';globalThis.self={postMessage:m=>parentPort.postMessage(m)};const original=globalThis.fetch;globalThis.fetch=async x=>{const u=new URL(x);return u.protocol==='file:'?new Response(readFileSync(fileURLToPath(u)),{status:200}):original(x)};await import(workerData.url);await self.onmessage({data:workerData.request});`;
  const request = {
    type: "COMPUTE",
    requestId: "paired",
    serializedState: state,
    aiPlayer: g.currentPlayer,
    strategy: "minimax",
    depth,
    timeLimitMs: 3000,
    topN: 5,
    enableProgress: true,
    seed: 20261117,
  };
  let msgs = [],
    start = performance.now();
  return await new Promise((resolve) => {
    const w = new Worker(
      new URL("data:text/javascript," + encodeURIComponent(script)),
      { workerData: { url, request } },
    );
    let done = false;
    const finish = (status, error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      w.terminate();
      assert.equal(hash(serializeEngineState(g)), before, "source changed");
      resolve({
        status,
        error,
        wallMs: performance.now() - start,
        messages: msgs,
        stateHash: before,
      });
    };
    const timer = setTimeout(
      () => finish("timeout", `external worker limit ${externalMs}ms`),
      externalMs,
    );
    w.on("message", (m) => {
      msgs.push(m);
      if (m.type === "RESULT") finish("complete", null);
      if (m.type === "ERROR") finish("error", m.message);
    });
    w.on("error", (e) => finish("error", String(e)));
    w.on("exit", (c) => {
      if (!done) finish("error", `worker exit ${c}`);
    });
  });
}
function choice(out, ref, g) {
  const result = out.messages.find((m) => m.type === "RESULT");
  const move = result?.moves?.[0];
  const action = move
    ? move.type === "pass" || move.point === null
      ? null
      : move.point
    : undefined;
  const legal =
    action === null ||
    (Array.isArray(action) &&
      g
        .getLegalMoves(g.currentPlayer)
        .some((m) => JSON.stringify(m.point) === JSON.stringify(action)));
  const actorMatches = result?.currentPlayer === g.currentPlayer;
  const v =
    action === undefined
      ? null
      : (ref.actions.find(
          (a) => JSON.stringify(a.point) === JSON.stringify(action),
        ) ?? null);
  return {
    action: action === undefined ? "missing" : action,
    legal,
    actorMatches,
    chosenReference: v,
    referenceBest: ref.outcome,
    phase: result?.searchStats?.exactEndgame ?? { status: "not-applicable" },
    searchStats: result?.searchStats ?? null,
    tacticalInfo: result?.tacticalInfo ?? null,
    result,
    progressMessages: out.messages.filter((m) => m.type === "PROGRESS").length,
    wallMs: out.wallMs,
    status: out.status,
    error: out.error,
  };
}
async function compare() {
  const id = setup(),
    h = read(`${doc}/paired-validation-holdout-v1.json`),
    start = Date.now(),
    d = `${root}/comparisons`;
  mkdirSync(d, { recursive: true });
  for (const [idx, row] of h.rows.entries()) {
    if (Date.now() - start > 105000 || existsSync(`${root}/STOP`)) break;
    const p = `${d}/${row.seed}-${row.index}.json`;
    if (existsSync(p)) {
      assert.equal(read(p).identityHash, hash(id));
      continue;
    }
    if (!row.stateHash) {
      save(p, { identityHash: hash(id), row, status: "generation-failed" });
      continue;
    }
    const f = get(row.seed, row.index),
      g = replay(f),
      order = idx % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"],
      results = {};
    for (const kind of order)
      results[kind] = choice(
        await worker(g, kind),
        f.result ?? { actions: [], outcome: null },
        g,
      );
    save(p, {
      identityHash: hash(id),
      seed: row.seed,
      index: row.index,
      stateHash: row.stateHash,
      referenceStatus: row.status,
      order,
      results,
    });
    console.log(
      JSON.stringify({
        seed: row.seed,
        index: row.index,
        status: row.status,
        baseline: results.baseline.action,
        candidate: results.candidate.action,
      }),
    );
  }
}
async function games() {
  const id = setup(),
    h = read(`${doc}/paired-validation-holdout-v1.json`),
    selected = h.rows.filter((r) => r.status === "solved").slice(0, 6),
    start = Date.now(),
    d = `${root}/games`;
  mkdirSync(d, { recursive: true });
  const jobs = [];
  for (const row of selected)
    for (const swapped of [false, true])
      for (const kind of ["baseline", "candidate"])
        jobs.push({ row, swapped, kind });
  for (const kind of ["baseline", "candidate"])
    jobs.push({ row: { seed: "witness004", index: 4 }, swapped: false, kind });
  for (const job of jobs) {
    if (Date.now() - start > 100000 || existsSync(`${root}/STOP`)) break;
    const { row, swapped, kind } = job,
      name = `${row.seed}-${row.index}-${swapped ? "swap" : "original"}-${kind}`,
      dir = `${d}/${name}`;
    mkdirSync(dir, { recursive: true });
    const done = `${dir}/result.json`;
    if (existsSync(done)) {
      assert.equal(read(done).identityHash, hash(id));
      continue;
    }
    const f =
        row.seed === "witness004"
          ? read(
              "working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/004.json",
            )
          : get(row.seed, row.index),
      g = replay(f, swapped),
      initial = serializeEngineState(g),
      sym = swapped
        ? solveNativeTerminal(g, { timeMs: 1000, maxNodes: 100000 })
        : null;
    if (
      swapped &&
      (sym.status !== "solved" || sym.outcome !== f.result.outcome)
    ) {
      save(done, {
        identityHash: hash(id),
        job,
        status: "incomplete-symmetry",
        sym,
      });
      continue;
    }
    const actor = g.currentPlayer,
      t0 = Date.now();
    let status = "incomplete",
      error = null,
      steps = [];
    try {
      for (let n = 0; n < 40 && !g.gameOver; n++) {
        if (Date.now() - t0 >= 10000) {
          status = "truncated-time";
          break;
        }
        if (existsSync(`${root}/STOP`)) {
          status = "stopped";
          break;
        }
        const stepPath = `${dir}/${String(n).padStart(3, "0")}.json`,
          before = hash(serializeEngineState(g));
        let step;
        if (existsSync(stepPath)) {
          step = read(stepPath);
          assert.equal(step.identityHash, hash(id));
          assert.equal(step.before, before);
        } else {
          const now = performance.now();
          if (g.currentPlayer === actor) {
            const out = await worker(
                g,
                kind,
                2,
                Math.max(1, Math.min(4500, 10000 - (Date.now() - t0))),
              ),
              result = out.messages.find((m) => m.type === "RESULT"),
              move = result?.moves?.[0];
            if (!move) {
              status = "incomplete-worker";
              error = out.error;
              break;
            }
            step = {
              identityHash: hash(id),
              n,
              before,
              actor: g.currentPlayer,
              type:
                move.type === "pass" || move.point === null ? "pass" : "move",
              point: move.point ?? null,
              worker: out,
              wallMs: performance.now() - now,
            };
          } else {
            const r = solveNativeTerminal(g, {
              timeMs: Math.max(1, Math.min(1000, 10000 - (Date.now() - t0))),
              maxNodes: 100000,
            });
            if (r.status !== "solved") {
              status = "incomplete-oracle";
              error = r;
              break;
            }
            const best = r.actions.find((a) => a.outcome === r.outcome);
            step = {
              identityHash: hash(id),
              n,
              before,
              actor: g.currentPlayer,
              type: best.type,
              point: best.point,
              oracle: r,
              wallMs: performance.now() - now,
            };
          }
          apply(g, step);
          step.after = hash(serializeEngineState(g));
          save(stepPath, step);
          steps.push(step);
          continue;
        }
        apply(g, step);
        assert.equal(hash(serializeEngineState(g)), step.after);
        steps.push(step);
      }
      if (g.gameOver)
        status = Date.now() - t0 <= 10000 ? "terminal" : "truncated-time";
      else if (steps.length >= 40) status = "truncated-actions";
    } catch (e) {
      status = "exception";
      error = String(e.stack ?? e);
    }
    if (g.gameOver) g._updateTerritories();
    save(done, {
      identityHash: hash(id),
      job,
      status,
      error,
      sym,
      initialStateHash: hash(initial),
      controlledActor: actor,
      steps: steps.length,
      elapsedMs: Date.now() - t0,
      areas: g.gameOver
        ? Object.fromEntries(
            g.activePlayers.map((p) => [p, g.cachedTerritories[p].area]),
          )
        : null,
      finalStateHash: hash(serializeEngineState(g)),
    });
    console.log(JSON.stringify({ name, status, steps: steps.length }));
  }
}
function summarize() {
  const id = setup(),
    h = read(`${doc}/paired-validation-holdout-v1.json`),
    d = `${root}/comparisons`,
    rows = h.rows.map((x) => {
      const p = `${d}/${x.seed}-${x.index}.json`;
      return existsSync(p)
        ? read(p)
        : {
            seed: x.seed,
            index: x.index,
            status: "not-run",
            referenceStatus: x.status,
          };
    }),
    stats = {
      improved: 0,
      degraded: 0,
      same: 0,
      unknown: 0,
      notRun: 0,
      errors: 0,
    };
  for (const r of rows) {
    if (!r.results) {
      stats.notRun++;
      continue;
    }
    const b = r.results.baseline,
      c = r.results.candidate;
    if (
      b.status !== "complete" ||
      c.status !== "complete" ||
      !b.legal ||
      !c.legal ||
      !b.actorMatches ||
      !c.actorMatches
    ) {
      stats.errors++;
      continue;
    }
    if (
      r.referenceStatus !== "solved" ||
      b.chosenReference?.status !== "solved" ||
      c.chosenReference?.status !== "solved"
    ) {
      stats.unknown++;
      continue;
    }
    const diff = c.chosenReference.outcome - b.chosenReference.outcome;
    stats[diff > 0 ? "improved" : diff < 0 ? "degraded" : "same"]++;
  }
  const phaseCounts = { baseline: {}, candidate: {} },
    latency = {};
  for (const kind of ["baseline", "candidate"]) {
    const found = rows.filter((r) => r.results).map((r) => r.results[kind]);
    for (const x of found) {
      const phase = x.phase?.status ?? "not-applicable";
      phaseCounts[kind][phase] = (phaseCounts[kind][phase] ?? 0) + 1;
    }
    const times = found
      .map((x) => x.wallMs)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    latency[kind] = {
      n: times.length,
      meanMs: times.length
        ? times.reduce((a, b) => a + b, 0) / times.length
        : null,
      maxMs: times.at(-1) ?? null,
      medianMs: times.length ? times[Math.floor(times.length / 2)] : null,
    };
  }
  const gd = `${root}/games`;
  const games = existsSync(gd)
    ? readdirSync(gd).map((n) => {
        const p = `${gd}/${n}/result.json`;
        return existsSync(p) ? read(p) : { name: n, status: "not-finished" };
      })
    : [];
  const out = {
    schema: "paired-validation-summary-v1",
    identity: id,
    holdout: {
      total: h.rows.length,
      referenceSolved: h.rows.filter((x) => x.status === "solved").length,
      referenceUnknown: h.rows.filter((x) => x.status !== "solved").length,
    },
    stats,
    phaseCounts,
    latency,
    rows,
    games,
    limitations:
      "Short same-budget counterfactual on independent fixed g5 native states; these are not independent trained models. Unknown references and incomplete games are not wins or losses; no training was performed.",
  };
  save(`${doc}/paired-validation-summary-${run}.json`, out);
  console.log(
    JSON.stringify({
      stats,
      games: games.map((g) => ({ status: g.status, job: g.job })),
    }),
  );
}
async function depths() {
  const id = setup(),
    h = read(`${doc}/paired-validation-holdout-v1.json`),
    d = `${root}/depths`,
    selected = h.rows.filter((x) => x.status === "solved").slice(0, 3);
  mkdirSync(d, { recursive: true });
  for (const [i, row] of selected.entries())
    for (const depth of [3, 4]) {
      if (existsSync(`${root}/STOP`)) return;
      const p = `${d}/${row.seed}-${row.index}-depth${depth}.json`;
      if (existsSync(p)) {
        assert.equal(read(p).identityHash, hash(id));
        continue;
      }
      const f = get(row.seed, row.index),
        g = replay(f),
        order =
          (i + depth) % 2
            ? ["candidate", "baseline"]
            : ["baseline", "candidate"],
        results = {};
      for (const kind of order)
        results[kind] = choice(await worker(g, kind, depth), f.result, g);
      save(p, {
        identityHash: hash(id),
        seed: row.seed,
        index: row.index,
        depth,
        stateHash: row.stateHash,
        order,
        results,
      });
      console.log(
        JSON.stringify({
          seed: row.seed,
          index: row.index,
          depth,
          baseline: results.baseline.action,
          candidate: results.candidate.action,
          status: [results.baseline.status, results.candidate.status],
        }),
      );
    }
}
const mode = process.argv[2];
if (mode === "freeze") {
  if (run !== "v1") throw Error("Frozen references belong to v1");
  holdout();
} else if (mode === "compare") await compare();
else if (mode === "games") await games();
else if (mode === "depths") await depths();
else if (mode === "summarize") summarize();
else throw Error("mode: freeze | compare | games");
