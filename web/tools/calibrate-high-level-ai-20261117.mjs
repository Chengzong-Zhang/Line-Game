import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import { GameEngine } from "../web前端/GameEngine.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";
import { defensiveTrainingLabel } from "../web前端/DefensiveTrainingTeacher.js";

const args = process.argv.slice(2),
  option = (name) => {
    const i = args.indexOf(name);
    if (i < 0 || !args[i + 1]) throw Error(`missing ${name}`);
    return resolve(args[i + 1]);
  };
const run = option("--run-root"),
  output = option("--output");
mkdirSync(run, { recursive: false });
const sha = (x) => createHash("sha256").update(x).digest("hex"),
  hash = (x) => sha(JSON.stringify(x));
const write = (p, x) =>
  writeFileSync(p, JSON.stringify(x, null, 2) + "\n", { flag: "wx" });
const began = performance.now(),
  budget = 90000;
const sourceFiles = [
  "web/tools/calibrate-high-level-ai-20261117.mjs",
  "web/web前端/GameEngine.js",
  "web/web前端/AIEngine.js",
  "web/web前端/AIWorker.js",
  "web/web前端/AIStateProtocol.js",
  "web/web前端/DefensiveTrainingTeacher.js",
  "web/web前端/MultiplayerSearch.js",
];
const sourceHashes = Object.fromEntries(
  sourceFiles.map((f) => [f, sha(readFileSync(f))]),
);
const result = {
  schema: "lifeline-g11-calibration-v1",
  base: "6739adbc01fda9b4c213051547b86b6545b62bbe",
  settings: {
    gridSize: 11,
    playerCount: 2,
    boardShape: "triangle",
    rulesVersion: "territory-v3",
    rootMode: "classic",
  },
  seeds: [11017, 11018, 11019],
  prefixes: [0, 8, 24, 48],
  teacherBudget: { timeMs: 1000, maxNodes: 100000 },
  worker: {
    requestMs: 10000,
    externalMs: 11000,
    depths: [2, 4],
    internalClampMs: 5000,
  },
  sourceHashes,
  states: [],
  teacher: [],
  workers: [],
  limitations: [],
};
const make = () =>
  new GameEngine({ ...result.settings, deferTerritoryUpdates: true });
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const live = [];
for (const seed of result.seeds) {
  const g = make(),
    random = rng(seed),
    prefix = [];
  g._isReplayingBatch = true;
  for (const target of result.prefixes) {
    while (prefix.length < target && !g.gameOver) {
      const actor = g.currentPlayer,
        legal = g.getLegalMoves(actor).map((x) => x.point);
      if (!legal.length) {
        const action = { actor, type: "pass", point: null };
        const r = g.skipTurn();
        if (!r.success) throw Error("illegal pass");
        prefix.push(action);
        continue;
      }
      const point = legal[Math.floor(random() * legal.length)];
      const r = g.playMove(point);
      if (!r.success) throw Error(`invalid move ${r.reason}`);
      prefix.push({ actor, type: "move", point });
    }
    const state = serializeEngineState(g),
      id = `seed-${seed}-ply-${target}`,
      entry = {
        id,
        seed,
        target,
        actualPrefix: prefix.length,
        terminal: g.gameOver,
        stateHash: hash(state),
        rootActions: g.gameOver ? 0 : g.getLegalMoves().length + 1,
      };
    write(resolve(run, `${id}.input.json`), {
      settings: result.settings,
      prefix: structuredClone(prefix),
      state,
      stateHash: entry.stateHash,
    });
    result.states.push(entry);
    if (!g.gameOver && prefix.length === target) {
      const replay = make();
      replay._isReplayingBatch = true;
      for (const a of prefix) {
        if (replay.currentPlayer !== a.actor) throw Error("actor mismatch");
        const r =
          a.type === "pass" ? replay.skipTurn() : replay.playMove(a.point);
        if (!r.success) throw Error("replay failed");
      }
      if (hash(serializeEngineState(replay)) !== entry.stateHash)
        throw Error("replay hash mismatch");
      live.push({ entry, g: replay });
    }
  }
}
write(resolve(run, "inputs-index.json"), result.states);
const adapter = `const {parentPort,workerData}=require('node:worker_threads'); globalThis.self={postMessage:m=>parentPort.postMessage(m)}; import(workerData.url).then(()=>self.onmessage({data:workerData.request})).catch(e=>{throw e});`;
async function request(item, depth) {
  const state = serializeEngineState(item.g),
    before = hash(state),
    id = `${item.entry.id}-d${depth}`,
    requestId = id,
    request = {
      type: "COMPUTE",
      serializedState: state,
      aiPlayer: state.currentPlayer,
      depth,
      topN: 1,
      strategy: "minimax",
      requestId,
      timeLimitMs: 10000,
      enableProgress: true,
    };
  const messages = [],
    start = performance.now();
  let worker;
  const answer = await new Promise((resolveDone) => {
    let done = false,
      timer;
    const finish = (status, error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolveDone({ status, error });
    };
    worker = new Worker(adapter, {
      eval: true,
      workerData: {
        url: new URL("../web前端/AIWorker.js", import.meta.url).href,
        request,
      },
    });
    timer = setTimeout(() => finish("external-timeout"), 11000);
    worker.on("message", (m) => {
      messages.push(m);
      if (m.type === "RESULT") finish("result");
      else if (m.type === "ERROR") finish("worker-error", m.error ?? m.message);
    });
    worker.on("error", (e) => finish("worker-error", String(e)));
    worker.on("exit", (c) => {
      if (c !== 0) finish("worker-exit", String(c));
    });
  });
  const wallMs = performance.now() - start;
  await worker.terminate();
  const response = messages.find((m) => m.type === "RESULT"),
    move = response?.moves?.[0];
  const identity =
    !!response &&
    response.requestId === id &&
    response.strategy === "minimax" &&
    response.currentPlayer === state.currentPlayer &&
    response.rulesVersion === state.rulesVersion &&
    response.positionRevision === (state.positionRevision ?? 0) &&
    response.rootStateIdentity === state.rootStateIdentity;
  const legal =
    !!move &&
    (move.point === null
      ? move.type === "pass"
      : item.g
          .getLegalMoves()
          .some((m) => JSON.stringify(m.point) === JSON.stringify(move.point)));
  const unchanged = hash(serializeEngineState(item.g)) === before;
  const row = {
    id,
    stateHash: before,
    depth,
    wallMs,
    ...answer,
    identity,
    legal,
    unchanged,
    searchStats: response?.searchStats ?? null,
    progressCount: messages.filter((m) => m.type === "PROGRESS").length,
    move: move ?? null,
  };
  write(resolve(run, `${id}.worker.json`), { request, messages, row });
  return row;
}
// Worker trials first preserve the required four requests under the total budget.
const opening = live.find((x) => x.entry.target === 0),
  middle = live.find((x) => x.entry.target === 24);
for (const item of [opening, middle])
  for (const depth of [2, 4]) {
    if (!item || performance.now() - began + 11000 > budget) {
      result.workers.push({
        state: item?.entry.id ?? null,
        depth,
        status: "not-run-budget-or-missing-state",
      });
      continue;
    }
    result.workers.push(await request(item, depth));
  }
for (const item of live) {
  if (performance.now() - began + 3000 > budget) {
    result.teacher.push({ id: item.entry.id, status: "not-run-budget" });
    continue;
  }
  const before = hash(serializeEngineState(item.g)),
    start = performance.now();
  let outcome, error;
  try {
    outcome = defensiveTrainingLabel(item.g, {
      timeMs: 1000,
      maxNodes: 100000,
    });
  } catch (e) {
    error = String(e);
  }
  const row = {
    id: item.entry.id,
    stateHash: before,
    rootActions: item.entry.rootActions,
    wallMs: performance.now() - start,
    status: outcome?.status ?? "error",
    search: outcome?.search ?? null,
    unchanged: before === hash(serializeEngineState(item.g)),
    error: error ?? null,
  };
  // Do not save label contents as a training dataset.
  write(resolve(run, `${item.entry.id}.teacher.json`), row);
  result.teacher.push(row);
}
for (const state of result.states.filter(
  (s) => s.terminal || s.actualPrefix !== s.target,
))
  result.teacher.push({
    id: state.id,
    status: "not-run-terminal-or-prefix-short",
  });
result.elapsedMs = performance.now() - began;
result.limitations.push(
  "Calibration only; Node local CPU does not establish iPhone latency or strength. Teacher incomplete outputs are not labels. Worker clamps requested 10000ms to 5000ms internally.",
);
write(output, result);
write(resolve(run, "summary.json"), result);
