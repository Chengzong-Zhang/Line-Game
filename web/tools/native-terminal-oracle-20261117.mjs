// Small-board, two-player terminal oracle. This is not a training-data teacher.
import { GameEngine } from "../web前端/GameEngine.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";
import { performance } from "node:perf_hooks";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const INTERRUPTED = Symbol("budget exhausted");

function checkSource(source) {
  if (
    !source ||
    source.isTopologyBoard ||
    source.playerCount !== 2 ||
    source.rulesVersion !== "territory-v3" ||
    source.rootMode !== "classic" ||
    source.rootRulesVersion !== "root-v1" ||
    source.resignedPlayers.size ||
    source.activePlayers.length !== 2 ||
    !source.activePlayers.includes(source.currentPlayer)
  ) {
    throw new Error(
      "Oracle requires a native, non-resigned two-player classic territory-v3 engine",
    );
  }
}

// Clone the full mutable native rule state; never execute a speculative call on
// source itself. Construction also preserves immutable rules and initial roots.
export function cloneNativeTerminalSource(source) {
  checkSource(source);
  const engine = new GameEngine({
    gridSize: source.gridSize,
    playerCount: source.playerCount,
    boardShape: source.boardShape,
    rulesVersion: source.rulesVersion,
    protectionRule: source.protectionRule,
    startPlayer: source.startPlayer,
    ...(source.explicitTurnOrder ? { turnOrder: [...source.turnOrder] } : {}),
    ...(source.hasCustomInitialPositions
      ? { initialPositions: source.initialPositions }
      : {}),
    ...(source.hasCustomInitialRoots
      ? { initialRoots: source.initialRoots }
      : {}),
    deferTerritoryUpdates: true,
  });
  engine._restoreReplayState(source._captureReplayState());
  engine._isReplayingBatch = true;
  return engine;
}

/**
 * Each reported solved action has an independently exact full-window minimax
 * value, from the source actor's perspective. Any interruption is unknown.
 * `timeMs` is a cooperative deadline: synchronous native calls cannot be
 * preempted, so callers needing a wall-clock kill must use a child process.
 */
export function solveNativeTerminal(
  source,
  { timeMs = 100, maxNodes = 10000 } = {},
) {
  checkSource(source);
  if (
    !Number.isFinite(timeMs) ||
    timeMs <= 0 ||
    !Number.isSafeInteger(maxNodes) ||
    maxNodes <= 0
  ) {
    throw new Error("timeMs and maxNodes must be positive finite budgets");
  }
  const started = performance.now(),
    deadline = started + timeMs,
    actor = source.currentPlayer;
  let nodes = 0,
    cutoffs = 0,
    reason = null,
    engine,
    roots = null,
    values = [];
  const clock = () => {
    if (performance.now() >= deadline) {
      reason = "time";
      throw INTERRUPTED;
    }
  };
  const native = (fn) => {
    clock();
    const result = fn();
    clock();
    return result;
  };
  const enter = () => {
    clock();
    if (nodes >= maxNodes) {
      reason = "nodes";
      throw INTERRUPTED;
    }
    nodes++;
  };
  const actions = () => {
    const moves = native(() => engine.getLegalMoves(engine.currentPlayer));
    return [
      ...moves.map(({ point }) => ({ type: "move", point: [...point] })),
      { type: "pass", point: null },
    ];
  };
  const apply = (action) => {
    const result = native(() =>
      action.type === "pass"
        ? engine.skipTurn()
        : engine.playMove(action.point),
    );
    if (!result.success)
      throw new Error(`Native legal action failed: ${result.reason}`);
  };
  const terminal = () => {
    // Force native v3 scoring: PASS may finish a replay batch with stale cache.
    native(() => engine._updateTerritories());
    const [other] = engine.activePlayers.filter((player) => player !== actor);
    const a = engine.cachedTerritories[actor].area,
      b = engine.cachedTerritories[other].area;
    if (!Number.isFinite(a) || !Number.isFinite(b))
      throw new Error("Invalid native terminal area");
    return Math.sign(a - b);
  };
  const visit = (alpha, beta) => {
    enter();
    if (engine.gameOver) return terminal();
    const maximizing = engine.currentPlayer === actor;
    if (!engine.activePlayers.includes(engine.currentPlayer))
      throw new Error("Invalid current actor");
    let best = maximizing ? -Infinity : Infinity;
    for (const action of actions()) {
      const snapshot = native(() => engine._captureReplayState());
      try {
        apply(action);
        const value = visit(alpha, beta);
        best = maximizing ? Math.max(best, value) : Math.min(best, value);
        if (maximizing) alpha = Math.max(alpha, best);
        else beta = Math.min(beta, best);
      } finally {
        engine._restoreReplayState(snapshot);
      }
      clock();
      if (alpha >= beta) {
        cutoffs++;
        break;
      }
    }
    return best;
  };
  try {
    engine = native(() => cloneNativeTerminalSource(source));
    if (engine.gameOver) {
      enter();
      const outcome = terminal();
      clock();
      return {
        status: "solved",
        actor,
        terminal: true,
        outcome,
        actions: [],
        nodes,
        cutoffs,
        elapsedMs: performance.now() - started,
        reason: null,
      };
    }
    roots = actions();
    values = roots.map((action) => ({
      ...action,
      status: "unknown",
      outcome: null,
    }));
    for (let i = 0; i < roots.length; i++) {
      const snapshot = native(() => engine._captureReplayState());
      let value;
      try {
        apply(roots[i]);
        // A fresh full window for each root avoids reporting a bound as exact.
        value = visit(-Infinity, Infinity);
      } finally {
        engine._restoreReplayState(snapshot);
      }
      clock();
      values[i] = { ...roots[i], status: "solved", outcome: value };
    }
  } catch (error) {
    if (error === INTERRUPTED) {
      /* retain only completed exact root values */
    } else if (error instanceof RangeError && /call stack/i.test(error.message))
      reason = "stack-limit";
    else throw error;
  }
  const solved =
    roots !== null && values.every((value) => value.status === "solved");
  return {
    status: solved ? "solved" : "unknown",
    actor,
    terminal: false,
    outcome: solved ? Math.max(...values.map((value) => value.outcome)) : null,
    actions: values,
    rootActionsEnumerated: roots !== null,
    nodes,
    cutoffs,
    elapsedMs: performance.now() - started,
    reason,
  };
}

function rng32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A short discovery scan: every result is committed independently with an
// exclusive create; the full legal prefix is kept under ignored local scratch.
function scan({
  out,
  seed,
  states,
  timeMs,
  maxNodes,
  minPly,
  maxPly,
  maxBranches,
}) {
  const random = rng32(seed),
    settings = {
      gridSize: 5,
      playerCount: 2,
      boardShape: "triangle",
      rulesVersion: "territory-v3",
    };
  const hash = (data) => createHash("sha256").update(data).digest("hex");
  const hashes = {
    oracle: hash(readFileSync(fileURLToPath(import.meta.url))),
    engine: hash(
      readFileSync(
        fileURLToPath(new URL("../web前端/GameEngine.js", import.meta.url)),
      ),
    ),
    stateProtocol: hash(
      readFileSync(
        fileURLToPath(
          new URL("../web前端/AIStateProtocol.js", import.meta.url),
        ),
      ),
    ),
  };
  const started = performance.now();
  mkdirSync(out, { recursive: false }); // refuses to overwrite a previous scan
  for (let index = 0; index < states; index++) {
    if (performance.now() - started >= 90000) break;
    let engine, prefix, target, timeline;
    for (let attempt = 0; attempt < 40; attempt++) {
      if (performance.now() - started >= 90000) break;
      engine = new GameEngine(settings);
      engine._isReplayingBatch = true;
      prefix = [];
      timeline = [serializeEngineState(engine)];
      target = minPly + Math.floor(random() * (maxPly - minPly + 1));
      while (!engine.gameOver && prefix.length < target) {
        const actor = engine.currentPlayer;
        const choices = engine
          .getLegalMoves(actor)
          .map((move) => ({ type: "move", point: [...move.point] }));
        choices.push({ type: "pass", point: null });
        const action = choices[Math.floor(random() * choices.length)];
        const result =
          action.type === "pass"
            ? engine.skipTurn()
            : engine.playMove(action.point);
        if (!result.success)
          throw new Error(`Prefix transition failed: ${result.reason}`);
        prefix.push({ actor, ...action });
        timeline.push(serializeEngineState(engine));
      }
      if (
        !engine.gameOver &&
        prefix.length === target &&
        engine.getLegalMoves().length + 1 <= maxBranches
      )
        break;
      engine = null;
    }
    // Examine canonical versus deliberately skipped normalization only to find
    // a witness. Neither branch supplies an oracle value.
    const terminalTransitions = [];
    if (engine)
      for (const { point } of engine.getLegalMoves()) {
        const canonical = cloneNativeTerminalSource(engine),
          shortcut = cloneNativeTerminalSource(engine);
        shortcut._checkAndAutoSkip = () => {};
        const a = canonical.playMove(point),
          b = shortcut.playMove(point);
        if (!a.success || !b.success)
          throw new Error("Legal terminal probe failed");
        if (canonical.gameOver && !shortcut.gameOver)
          terminalTransitions.push({
            point,
            canonical: serializeEngineState(canonical),
            shortcut: serializeEngineState(shortcut),
          });
      }
    const record = engine
      ? {
          schema: "native-terminal-oracle-scan-v1",
          seed,
          index,
          settings,
          target,
          prefix,
          timeline,
          state: serializeEngineState(engine),
          terminalTransitions,
          inputSha256: hash(JSON.stringify(serializeEngineState(engine))),
          hashes,
          command: process.argv.slice(1),
          result: solveNativeTerminal(engine, { timeMs, maxNodes }),
        }
      : {
          schema: "native-terminal-oracle-scan-v1",
          seed,
          index,
          settings,
          status: "generation-failed",
          attempts: 40,
        };
    const destination = path.join(
        out,
        `${String(index).padStart(3, "0")}.json`,
      ),
      temporary = `${destination}.tmp`;
    writeFileSync(temporary, JSON.stringify(record, null, 2) + "\n", {
      flag: "wx",
    });
    renameSync(temporary, destination);
    process.stdout.write(
      `${index + 1}/${states} ${record.result?.status ?? record.status}\n`,
    );
  }
}

function main(args) {
  if (args[0] !== "scan")
    throw new Error(
      "Usage: node web/tools/native-terminal-oracle-20261117.mjs scan --out <new scratch directory> [--seed 1 --states 12 --time-ms 100 --max-nodes 10000 --min-ply 5 --max-ply 16]",
    );
  const options = {};
  for (let i = 1; i < args.length; i += 2) {
    if (!args[i]?.startsWith("--") || args[i + 1] === undefined)
      throw new Error("Arguments must be --name value pairs");
    const key = args[i].slice(2);
    if (
      ![
        "out",
        "seed",
        "states",
        "time-ms",
        "max-nodes",
        "min-ply",
        "max-ply",
        "max-branches",
      ].includes(key) ||
      key in options
    )
      throw new Error(`Unknown or duplicate option: ${key}`);
    options[key] = args[i + 1];
  }
  const seed = Number(options.seed ?? 1),
    states = Number(options.states ?? 12),
    timeMs = Number(options["time-ms"] ?? 100);
  const maxNodes = Number(options["max-nodes"] ?? 10000),
    minPly = Number(options["min-ply"] ?? 5),
    maxPly = Number(options["max-ply"] ?? 16);
  const maxBranches = Number(options["max-branches"] ?? 4);
  if (
    !options.out ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    !Number.isInteger(states) ||
    states < 1 ||
    states > 120 ||
    !Number.isFinite(timeMs) ||
    timeMs < 50 ||
    timeMs > 200 ||
    !Number.isSafeInteger(maxNodes) ||
    maxNodes < 1 ||
    !Number.isInteger(minPly) ||
    !Number.isInteger(maxPly) ||
    minPly < 0 ||
    maxPly < minPly ||
    maxPly > 100 ||
    !Number.isInteger(maxBranches) ||
    maxBranches < 1 ||
    maxBranches > 100
  )
    throw new Error("Invalid scan bounds");
  const allowed = path.resolve(
    fileURLToPath(
      new URL(
        "../../working/tmp/ai-root-cause-20261117/oracle/",
        import.meta.url,
      ),
    ),
  );
  const out = path.resolve(options.out),
    relative = path.relative(allowed, out);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error(
      "Output must be a new directory under working/tmp/ai-root-cause-20261117/oracle/",
    );
  mkdirSync(allowed, { recursive: true });
  scan({ out, seed, states, timeMs, maxNodes, minPly, maxPly, maxBranches });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
