import { readFile, readdir, mkdir, rename } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { GameEngine } from "../web前端/GameEngine.js";
import {
  serializeEngineState,
  captureWorkerRequest,
  isWorkerResultForRequest,
} from "../web前端/AIStateProtocol.js";
import {
  root,
  sha,
  sealed,
  unseal,
  atomic,
  lease,
} from "./neural-posttraining-data.mjs";

const settings = {
  gridSize: 11,
  playerCount: 2,
  boardShape: "triangle",
  rulesVersion: "territory-v3",
  rootMode: "classic",
  deferTerritoryUpdates: true,
};
const digest = (v) => sha(JSON.stringify(v));
function makeGame(actions = []) {
  const game = new GameEngine(settings);
  game._isReplayingBatch = true;
  for (const a of actions) {
    if (
      game.gameOver ||
      game.currentPlayer !== a.actor ||
      digest(serializeEngineState(game)) !== a.before
    )
      throw Error("Corrupt replay pre-state");
    const result =
      a.type === "pass"
        ? game.skipTurn()
        : a.type === "move"
          ? game.playMove(a.point)
          : null;
    if (!result?.success || digest(serializeEngineState(game)) !== a.after)
      throw Error("Corrupt replay action or post-state");
  }
  return game;
}
function score(game) {
  GameEngine.prototype._updateTerritories.call(game);
  const area = Object.fromEntries(
    ["BLACK", "WHITE"].map((p) => [p, game.cachedTerritories[p].area]),
  );
  const max = Math.max(...Object.values(area));
  return { area, leaders: Object.keys(area).filter((p) => area[p] === max) };
}
const adapter = `const {parentPort,workerData}=require('node:worker_threads');globalThis.self={postMessage:m=>parentPort.postMessage(m)};import(workerData.url).then(()=>self.onmessage({data:workerData.request})).catch(e=>{throw e});`;
async function decision(game, profile, id, timeoutMs, start) {
  const state = serializeEngineState(game),
    request = captureWorkerRequest(game, id);
  const data = {
    type: "COMPUTE",
    requestId: id,
    serializedState: state,
    aiPlayer: game.currentPlayer,
    topN: 1,
    enableProgress: true,
    ...profile,
  };
  const workerStart = performance.now();
  const preparationMs = workerStart - start;
  const w = new Worker(adapter, {
    eval: true,
    workerData: {
      url: new URL("../web前端/AIWorker.js", import.meta.url).href,
      request: data,
    },
  });
  let timer;
  try {
    const result = await new Promise((done) => {
      let finished = false;
      const end = (status, message) => {
        if (!finished) {
          finished = true;
          clearTimeout(timer);
          done({ status, message });
        }
      };
      timer = setTimeout(
        () => end("timeout"),
        Math.max(0, timeoutMs - (performance.now() - start)),
      );
      w.on("message", (m) => {
        if (m.type === "RESULT") end("result", m);
        else if (m.type === "ERROR") end("error", m);
      });
      w.on("error", (e) => end("error", String(e)));
      w.on("exit", (c) => end("error", `worker exit ${c}`));
    });
    const returnedMs = performance.now() - start,
      workerMs = performance.now() - workerStart;
    const validationStart = performance.now();
    const timings = () => ({
      preparationMs,
      returnedMs,
      workerMs,
      validationMs: performance.now() - validationStart,
    });
    if (result.status === "result" && returnedMs > timeoutMs)
      return {
        status: "timeout",
        ...timings(),
        detail: "response exceeded budget",
      };
    if (result.status !== "result")
      return {
        status: result.status,
        ...timings(),
        detail: result.message ?? null,
      };
    const m = result.message,
      move = m.moves?.[0];
    if (
      !isWorkerResultForRequest(game, request, m) ||
      m.strategy !== profile.strategy
    )
      return { status: "identity-error", ...timings() };
    if (!move) return { status: "no-result", ...timings() };
    if (move.type === "pass" && move.point === null)
      return {
        status: "action",
        type: "pass",
        point: null,
        ...timings(),
        searchStats: m.searchStats ?? null,
      };
    if (
      !Array.isArray(move.point) ||
      !game
        .getLegalMoves()
        .some((x) => JSON.stringify(x.point) === JSON.stringify(move.point))
    )
      return { status: "illegal", ...timings() };
    return {
      status: "action",
      type: "move",
      point: move.point,
      ...timings(),
      searchStats: m.searchStats ?? null,
    };
  } finally {
    clearTimeout(timer);
    await w.terminate();
  }
}
export async function sources() {
  const seen = new Set();
  async function visit(path) {
    path = resolve(path);
    if (seen.has(path)) return;
    seen.add(path);
    const text = await readFile(path, "utf8");
    // Static imports/exports only. G11 classic baseline has no reachable dynamic import.
    const pattern = /(?:\bfrom\s*|\bimport\s*)(["'])(\.{1,2}\/[^"']+)\1/g;
    for (const match of text.matchAll(pattern))
      await visit(resolve(dirname(path), match[2].split("?")[0]));
  }
  for (const path of [
    "web/tools/run-ai-baseline-arena-20261117.mjs",
    "web/web前端/AIWorker.js",
  ])
    await visit(resolve(root, path));
  seen.add(resolve(root, "web/package.json"));
  seen.add(process.execPath);
  return Object.fromEntries(
    await Promise.all(
      [...seen].sort().map(async (f) => [f, sha(await readFile(f))]),
    ),
  );
}
export async function main(args) {
  const opt = (k, d) => {
    const i = args.indexOf(k);
    return i < 0 ? d : args[i + 1];
  };
  const run = resolve(opt("--run-root", "")),
    configPath = resolve(opt("--config", ""));
  if (!args.includes("--run-root") || !args.includes("--config"))
    throw Error("Required --run-root and --config");
  const raw = await readFile(configPath),
    config = JSON.parse(raw),
    fixture = config.fixture === true;
  const allowed = (value, keys) =>
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((k) => keys.includes(k));
  const fixtureFlag = args.includes("--fixture");
  const validProfile = (p) => {
    if (
      !allowed(
        p,
        p.strategy === "minimax"
          ? ["strategy", "depth", "timeLimitMs"]
          : p.strategy === "mcts"
            ? ["strategy", "simulations", "rolloutDepth", "seed", "timeLimitMs"]
            : ["strategy", "timeLimitMs"],
      )
    )
      return false;
    if (
      !Number.isInteger(p.timeLimitMs) ||
      p.timeLimitMs < 25 ||
      p.timeLimitMs > 10000
    )
      return false;
    if (p.strategy === "greedy") return true;
    if (p.strategy === "minimax") return [2, 3, 4].includes(p.depth);
    return (
      p.strategy === "mcts" &&
      Number.isInteger(p.simulations) &&
      p.simulations > 0 &&
      p.simulations <= 10000 &&
      Number.isInteger(p.rolloutDepth) &&
      p.rolloutDepth > 0 &&
      p.rolloutDepth <= 500 &&
      Number.isInteger(p.seed) &&
      p.seed >= 0 &&
      p.seed <= 0xffffffff
    );
  };
  if (
    !allowed(config, [
      "schema",
      "description",
      "settings",
      "profiles",
      "timeoutMs",
      "maxPlies",
      ...(fixtureFlag ? ["fixture", "fixtureDelayMs"] : []),
    ]) ||
    config.schema !== "lifeline-baseline-arena-v1" ||
    !allowed(config.settings, Object.keys(settings)) ||
    Object.keys(config.settings).length !== Object.keys(settings).length ||
    Object.entries(settings).some(
      ([key, value]) => config.settings[key] !== value,
    ) ||
    fixture !== fixtureFlag ||
    (fixture &&
      (!Number.isInteger(config.fixtureDelayMs ?? 0) ||
        (config.fixtureDelayMs ?? 0) < 0 ||
        (config.fixtureDelayMs ?? 0) > 1000)) ||
    !Array.isArray(config.profiles) ||
    config.profiles.length !== 2 ||
    !config.profiles.every(validProfile) ||
    !Number.isInteger(config.maxPlies) ||
    config.maxPlies < 1 ||
    config.maxPlies > 1000 ||
    !Number.isInteger(config.timeoutMs) ||
    config.timeoutMs < 100 ||
    config.timeoutMs > 10000
  )
    throw Error("Invalid arena configuration");
  const maxNew = Number(opt("--max-new-units", "1000000"));
  if (!Number.isInteger(maxNew) || maxNew < 0)
    throw Error("Invalid max-new-units");
  await mkdir(run, { recursive: true });
  const guard = await lease(run);
  let cp, identity;
  try {
    for (const name of await readdir(run))
      if (/\.tmp$/.test(name))
        await rename(
          resolve(run, name),
          resolve(
            run,
            `${name}.interrupted-${Date.now()}-${Math.random().toString(16).slice(2)}`,
          ),
        );
    for (const name of ["NODE_OPTIONS", "NODE_PATH"]) {
      if (process.env[name])
        throw Error(`Unsupported runtime environment setting: ${name}`);
    }
    if (process.execArgv.length)
      throw Error("Node execution flags are not supported");
    const runtime = {
      nodeVersion: process.version,
      nodeExecPath: process.execPath,
      nodeExecArgv: process.execArgv,
      platform: process.platform,
      arch: process.arch,
      environment: { NODE_OPTIONS: null, NODE_PATH: null },
    };
    const sourceHashes = await sources();
    identity = digest({ configHash: sha(raw), sourceHashes, runtime });
    let previous;
    try {
      previous = JSON.parse(
        await readFile(resolve(run, "checkpoint.json"), "utf8"),
      );
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    if (previous === undefined) {
      for (const name of ["progress.json", "summary.json"]) {
        try {
          await readFile(resolve(run, name));
          throw Error(`Missing checkpoint with existing ${name}`);
        } catch (e) {
          if (e.code !== "ENOENT") throw e;
        }
      }
      let supervisor;
      try {
        supervisor = JSON.parse(
          await readFile(resolve(run, "supervisor-state.json"), "utf8"),
        );
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      if (supervisor !== undefined) {
        const state = unseal(supervisor);
        if (
          !Number.isSafeInteger(state.progress_units) ||
          state.progress_units < 0 ||
          state.progress_units > 0
        )
          throw Error("Missing checkpoint with existing supervisor progress");
      }
    }
    if (previous === null) throw Error("Corrupt null checkpoint");
    cp =
      previous !== undefined
        ? unseal(previous)
        : { identity, units: 0, games: [] };
    if (
      cp.identity !== identity ||
      !Array.isArray(cp.games) ||
      cp.games.length > 2
    )
      throw Error("Source/config drift or corrupt checkpoint");
    let count = 0,
      live = null;
    for (const [i, g] of cp.games.entries()) {
      if (g.id !== `paired-${i}` || !Array.isArray(g.actions))
        throw Error("Corrupt game index");
      const replayed = makeGame(g.actions);
      if (
        g.actions.length > config.maxPlies ||
        g.actions.some(
          (a, n) => a.profileIndex !== (a.actor === "BLACK" ? i : 1 - i),
        )
      )
        throw Error("Corrupt action profile");
      if (
        g.result &&
        ![
          "terminal",
          "truncated",
          "timeout",
          "error",
          "identity-error",
          "no-result",
          "illegal",
        ].includes(g.result.status)
      )
        throw Error("Corrupt result status");
      if (
        g.result?.status === "terminal" &&
        (!replayed.gameOver ||
          digest(score(replayed)) !== digest(g.result.outcome))
      )
        throw Error("Corrupt terminal result");
      if (
        g.result?.status === "truncated" &&
        (replayed.gameOver || g.actions.length !== config.maxPlies)
      )
        throw Error("Corrupt truncation");
      if (g.result && !["terminal", "truncated"].includes(g.result.status)) {
        const isTimeout = g.result.status === "timeout";
        const expectedWinner = isTimeout
          ? replayed.currentPlayer === "BLACK"
            ? "WHITE"
            : "BLACK"
          : null;
        if (
          replayed.gameOver ||
          g.actions.length >= config.maxPlies ||
          g.result.actor !== replayed.currentPlayer ||
          g.result.timeoutForfeit !== isTimeout ||
          g.result.winner !== expectedWinner ||
          !Number.isFinite(g.result.returnedMs) ||
          g.result.returnedMs < 0 ||
          // Node timers may truncate a fractional delay. This tolerance only
          // checks recorded semantics; it is not an end-to-end time guarantee.
          (isTimeout && g.result.returnedMs + 2 < config.timeoutMs)
        )
          throw Error("Corrupt failure result semantics");
      }
      if (i < cp.games.length - 1 && !g.result)
        throw Error("Incomplete earlier game");
      if (!g.result) live = replayed;
      count += g.actions.length + (g.result ? 1 : 0);
    }
    if (count !== cp.units) throw Error("Corrupt progress count");
    const save = async (status) => {
      await atomic(resolve(run, "checkpoint.json"), sealed(cp));
      await atomic(resolve(run, "progress.json"), {
        status,
        identity,
        progress_units: cp.units,
        completed_games: cp.games.filter((g) => g.result).length,
        planned_games: 2,
      });
    };
    let newUnits = 0;
    while (cp.games.filter((g) => g.result).length < 2) {
      for (const [name, status] of [
        ["STOP", "STOPPED"],
        ["PAUSE", "PAUSED"],
      ]) {
        try {
          await readFile(resolve(run, name));
          await save(status);
          return 75;
        } catch (e) {
          if (e.code !== "ENOENT") throw e;
        }
      }
      if (newUnits >= maxNew) {
        await save("YIELDED");
        return 75;
      }
      let g = cp.games.at(-1);
      if (!g || g.result) {
        g = { id: `paired-${cp.games.length}`, actions: [], result: null };
        cp.games.push(g);
        live = makeGame();
      }
      const game = live;
      if (game.gameOver || g.actions.length >= config.maxPlies) {
        g.result = game.gameOver
          ? { status: "terminal", outcome: score(game) }
          : { status: "truncated" };
      } else {
        const actor = game.currentPlayer,
          index =
            actor === "BLACK" ? cp.games.length - 1 : 1 - (cp.games.length - 1),
          profile = config.profiles[index];
        const decisionStarted = performance.now();
        const before = digest(serializeEngineState(game));
        if (fixture && config.fixtureDelayMs)
          await new Promise((done) =>
            setTimeout(done, Math.min(1000, config.fixtureDelayMs)),
          );
        const d = fixture
          ? {
              status: "action",
              type: "pass",
              point: null,
              preparationMs: 0,
              returnedMs: performance.now() - decisionStarted,
              workerMs: 0,
              validationMs: 0,
            }
          : await decision(
              game,
              profile,
              `${g.id}-${g.actions.length}`,
              config.timeoutMs,
              decisionStarted,
            );
        if (d.status !== "action")
          g.result = {
            status: d.status,
            actor,
            preparationMs: d.preparationMs,
            returnedMs: d.returnedMs,
            workerMs: d.workerMs,
            validationMs: d.validationMs,
            timeoutForfeit: d.status === "timeout",
            winner:
              d.status === "timeout"
                ? actor === "BLACK"
                  ? "WHITE"
                  : "BLACK"
                : null,
            detail: d.detail ?? null,
          };
        else {
          const executionStart = performance.now();
          const result =
            d.type === "pass" ? game.skipTurn() : game.playMove(d.point);
          const executionMs = performance.now() - executionStart;
          if (!result.success) throw Error("Action rejected by engine");
          const postStart = performance.now();
          const after = digest(serializeEngineState(game));
          const postStateMs = performance.now() - postStart;
          const acceptedActionMs = performance.now() - decisionStarted;
          g.actions.push({
            actor,
            type: d.type,
            point: d.point,
            before,
            after,
            profileIndex: index,
            preparationMs: d.preparationMs,
            returnedMs: d.returnedMs,
            workerMs: d.workerMs,
            validationMs: d.validationMs,
            executionMs,
            postStateMs,
            acceptedActionMs,
            acceptedWithinResponseBudget: acceptedActionMs <= config.timeoutMs,
            searchStats: d.searchStats ?? null,
          });
        }
      }
      cp.units++;
      newUnits++;
      await save("RUNNING");
    }
    if (
      digest(await sources()) !== digest(sourceHashes) ||
      sha(await readFile(configPath)) !== sha(raw)
    )
      throw Error("Source/config drift during run");
    await atomic(resolve(run, "summary.json"), {
      identity,
      fixture,
      games: cp.games.map((g) => ({
        id: g.id,
        actions: g.actions.length,
        result: g.result,
      })),
      profileSeats: "paired seat swap",
      profiles: config.profiles,
      responseTimeoutMs: config.timeoutMs,
      responseLimitScope:
        "state preparation to Worker response; synchronous acceptance is measured but not forcibly interruptible",
      actionsAcceptedAfterResponseBudget: cp.games
        .flatMap((g) => g.actions)
        .filter((a) => !a.acceptedWithinResponseBudget).length,
      effectiveDecisionMs: config.profiles.map((p) =>
        Math.max(25, Math.min(5000, p.timeLimitMs)),
      ),
      counts: Object.fromEntries(
        [
          "terminal",
          "truncated",
          "timeout",
          "error",
          "identity-error",
          "no-result",
          "illegal",
        ].map((status) => [
          status,
          cp.games.filter((g) => g.result.status === status).length,
        ]),
      ),
      configHash: sha(raw),
      sourceHashes,
      runtime,
    });
    await save("COMPLETE");
    return 0;
  } finally {
    await new Promise((done) => guard.close(done));
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (e) {
    console.error(e.stack);
    process.exitCode = e.code === "EADDRINUSE" ? 76 : 78;
  }
}
