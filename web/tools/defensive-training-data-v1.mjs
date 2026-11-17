// Versioned, incremental offline label compiler. Input is a frozen array of
// {id, split: train|validation, state: serializeEngineState(engine)} records.
import { readFile, mkdir, rename, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../web前端/GameEngine.js";
import { deserializeEngineEdges, getRootStateIdentity, restoreEngineRootState } from "../web前端/AIStateProtocol.js";
import { fastPolicyCandidates } from "../web前端/MultiplayerSearch.js";
import { DEFENSIVE_TRAINING_CONTRACT, defensiveTrainingLabel, assertCompletedTrainingLabel,
  assertDefensiveTrainingSourceScope } from "../web前端/DefensiveTrainingTeacher.js";
import { atomic, lease, readJson, root, sealed, sha, unseal } from "./neural-posttraining-data-v2.mjs";

export const SOURCES = ["web/tools/defensive-training-data-v1.mjs", "web/web前端/DefensiveTrainingTeacher.js",
  "web/web前端/DefensiveReplyCoverage.js",
  "web/web前端/GameEngine.js", "web/web前端/AIEngine.js", "web/web前端/AIStateProtocol.js",
  "web/web前端/MultiplayerSearch.js", "web/web前端/MultiplayerNativeGeometry.js",
  "web/web前端/MultiplayerHardValue.js", "web/web前端/MultiplayerClock.js", "web/web前端/RootModeSearch.js",
  "web/web前端/ResearchAI.js", "web/tools/training-policy-v1.mjs", "web/tools/neural-posttraining-data-v2.mjs"];
const check = (condition, message) => { if (!condition) throw new Error(message); };
const key = point => point === null ? "PASS" : point.join(",");
function restoreValidatedRootState(engine, state) {
  const hasRoots = state.roots !== undefined, hasQuota = state.rootActionsRemaining !== undefined;
  check(hasRoots === hasQuota && (engine.rootRulesVersion === "root-v1" || hasRoots),
    "Invalid root state: roots and quotas must be complete");
  if (hasRoots) {
    const record = value => value && typeof value === "object" && !Array.isArray(value)
      && Object.keys(value).length === engine.activePlayers.length
      && engine.activePlayers.every(player => Object.hasOwn(value, player));
    check(record(state.roots) && record(state.rootActionsRemaining), "Invalid root state: incomplete players");
    for (const player of engine.activePlayers) {
      const roots = state.roots[player], quota = state.rootActionsRemaining[player];
      check(Array.isArray(roots) && roots.every(point => Array.isArray(point) && point.length === 2
        && point.every(Number.isInteger) && engine.isValidPosition(point))
        && new Set(roots.map(key)).size === roots.length && quota && typeof quota === "object"
        && !Array.isArray(quota) && Object.keys(quota).length === 2
        && [0, 1].includes(quota.add) && [0, 1].includes(quota.relocate), "Invalid root state: coordinates or quota");
      const initial = engine.initialRoots[player], same = JSON.stringify(roots) === JSON.stringify(initial);
      const initialKey = key(initial[0]);
      const valid = engine.rootMode === "classic" || engine.rootMode === "fixed-double"
        ? same && quota.add === 0 && quota.relocate === 0
        : engine.rootMode === "add" ? quota.relocate === 0
          && (quota.add === 1 ? same : roots.length === 2 && roots.some(point => key(point) === initialKey))
          : engine.rootMode === "relocate" && quota.add === 0 && roots.length === 1
            && (quota.relocate === 1 ? same : !same);
      check(valid, "Invalid root state: mode, roots and quotas disagree");
    }
    restoreEngineRootState(engine, state);
  }
  check(state.rootStateIdentity === undefined || state.rootStateIdentity === getRootStateIdentity(engine),
    "Invalid root state identity");
}
export function engineFromTrainingState(state) {
  check(state && Array.isArray(state.gridEntries) && Array.isArray(state.historyHashes)
    && state.historyHashes.length > 0 && Array.isArray(state.activePlayers)
    && Array.isArray(state.resignedPlayers) && state.edges && typeof state.edges === "object",
  "Training source must contain full grid, logical edges, actors and Superko history");
  const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
  const pointStates = new Set([0, ...engine.activePlayers.flatMap(player => Object.values(engine._getPlayerStates(player)))]);
  check(JSON.stringify(engine.activePlayers) === JSON.stringify(state.activePlayers)
    && engine.activePlayers.includes(state.currentPlayer)
    && state.activePlayers.every(player => Array.isArray(state.edges[player]))
    && state.gridEntries.length === engine.validPositions.length
    && new Set(state.gridEntries.map(([point]) => point)).size === engine.validPositions.length
    && state.gridEntries.every(([point, value]) => engine._keyToIdx.has(point) && pointStates.has(value))
    && Number.isInteger(state.consecutiveSkips) && state.consecutiveSkips >= 0
    && Number.isInteger(state.turnCount) && state.turnCount >= 0
    && Number.isInteger(state.positionRevision) && state.positionRevision >= 0
    && typeof state.gameOver === "boolean"
    && state.historyHashes.every(hash => typeof hash === "string" && hash.length > 0)
    && state.resignedPlayers.every(player => state.activePlayers.includes(player)), "Invalid complete training state");
  engine.grid = new Map(state.gridEntries);
  engine.edges = deserializeEngineEdges(state, engine.activePlayers);
  engine.historyHashes = new Set(state.historyHashes);
  engine.currentPlayer = state.currentPlayer;
  engine.resignedPlayers = new Set(state.resignedPlayers);
  restoreValidatedRootState(engine, state);
  engine.consecutiveSkips = state.consecutiveSkips;
  engine.gameOver = state.gameOver;
  engine.turnCount = state.turnCount;
  engine.positionRevision = state.positionRevision;
  engine._territoryStateRevision = state.positionRevision;
  engine._territoryCacheRevision = -1;
  engine._isReplayingBatch = true;
  return engine;
}
export function assertSourceBoundDefensiveSample(value, { maxVerificationNodes = 100000,
  verificationTimeMs = 10000 } = {}) {
  const started = performance.now();
  assertDefensiveTrainingSourceScope(value?.sourceState);
  assertCompletedTrainingLabel(value.label);
  check(value.sourceStateHash === sha(JSON.stringify(value.sourceState)), "Defensive label source state hash mismatch");
  const engine = engineFromTrainingState(value.sourceState);
  check(!engine.gameOver && value.label.actor === engine.currentPlayer && value.label.rulesVersion === engine.rulesVersion
    && value.label.playerCount === engine.playerCount
    && JSON.stringify(value.label.activePlayers) === JSON.stringify(engine.activePlayers)
    && JSON.stringify(value.label.survivingPlayers) === JSON.stringify(engine.activePlayers.filter(player => !engine.resignedPlayers.has(player))),
  "Defensive label actor/rules/seats disagree with its source state");
  const legal = [...engine.getLegalMoves().map(move => key(move.point)), "PASS"].sort();
  check(JSON.stringify([...value.label.legalActionKeys].sort()) === JSON.stringify(legal), "Defensive label actions disagree with canonical legality");
  const claimed = value.label.search.coverage;
  check(Number.isInteger(maxVerificationNodes) && maxVerificationNodes >= 0
    && Number.isFinite(verificationTimeMs) && verificationTimeMs >= 0
    && claimed.nodes <= maxVerificationNodes, "Reply coverage verification budget insufficient");
  const replay = defensiveTrainingLabel(engine, { depth: claimed.depth,
    maxNodes: maxVerificationNodes, pruning: value.label.search.pruning,
    timeMs: Math.max(0, verificationTimeMs - (performance.now() - started)) });
  check(replay.status === "COMPLETE_LABEL", "Defensive label verification budget insufficient or unknown");
  const verified = replay.search.coverage;
  const stable = ({ elapsedMs, ...coverage }) => coverage;
  check(JSON.stringify(stable(verified)) === JSON.stringify(stable(claimed)),
    "Defensive label reply coverage disagrees with native source replay");
  const stableSearch = ({ elapsedMs, coverage, ...search }) => search;
  check(JSON.stringify(stableSearch(replay.search)) === JSON.stringify(stableSearch(value.label.search)),
    "Defensive label search receipt disagrees with native source replay");
  const values = label => label.moves.map(({ point, value, target }) => ({ point, value, target }));
  check(JSON.stringify(values(replay.label)) === JSON.stringify(values(value.label)),
    "Defensive label root values disagree with native source replay");
  const features = new Map(fastPolicyCandidates(engine).map(move => [key(move.point), move.features]));
  check(value.label.moves.every(move => {
    const base = move.point === null ? Array(16).fill(0) : features.get(key(move.point));
    return Array.isArray(base) && JSON.stringify(move.features) === JSON.stringify([...base, Number(move.point === null)]);
  }), "Defensive label features disagree with native source replay");
  check(performance.now() - started < verificationTimeMs, "Defensive label verification budget insufficient or unknown");
  return value;
}
export async function defensiveDataMain(args) {
  const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
  check(option("--input", null), "Use --input frozen-position-array.json");
  const input = resolve(option("--input")), runRoot = resolve(option("--run-root", "local_artifacts/defensive-training-v1/data"));
  const maxUnits = Number(option("--max-new-units", "1")), maxSeconds = Number(option("--max-seconds", "30"));
  const settings = { maxNodes: Number(option("--max-nodes-per-label", "100000")),
    timeMs: Number(option("--time-ms-per-label", "10000")) };
  const verification = { maxVerificationNodes: Number(option("--max-verification-nodes-per-label", String(settings.maxNodes))),
    verificationTimeMs: Number(option("--verification-time-ms-per-label", String(settings.timeMs))) };
  check(Number.isInteger(maxUnits) && maxUnits >= 0 && Number.isFinite(maxSeconds) && maxSeconds > 0
    && Number.isInteger(settings.maxNodes) && settings.maxNodes >= 0
    && Number.isFinite(settings.timeMs) && settings.timeMs >= 0
    && Number.isInteger(verification.maxVerificationNodes) && verification.maxVerificationNodes >= 0
    && Number.isFinite(verification.verificationTimeMs) && verification.verificationTimeMs >= 0, "Invalid bounded data budget");
  const inputBytes = await readFile(input), plans = JSON.parse(inputBytes);
  check(Array.isArray(plans) && plans.length > 0 && new Set(plans.map(row => row.id)).size === plans.length
    && plans.every(row => /^[-a-zA-Z0-9_]{1,100}$/.test(row.id) && ["train", "validation"].includes(row.split)), "Invalid data plan IDs or splits");
  const splitHashes = new Map();
  for (const plan of plans) {
    const digest = sha(JSON.stringify(plan.state));
    check(!splitHashes.has(digest) || splitHashes.get(digest) === plan.split, "The same full position cannot enter both train and validation");
    splitHashes.set(digest, plan.split);
  }
  const source_hashes = Object.fromEntries(await Promise.all(SOURCES.map(async path => [path, sha(await readFile(resolve(root, path)))])));
  const identity = sha(JSON.stringify({ source_hashes, input_sha256: sha(inputBytes), settings,
    contract: DEFENSIVE_TRAINING_CONTRACT }));
  await mkdir(runRoot, { recursive: true });
  const guard = await lease(runRoot);
  try {
    for (const name of await readdir(runRoot)) if (name.endsWith(".tmp"))
      await rename(resolve(runRoot, name), resolve(runRoot, `${name}.interrupted-${Date.now()}`));
    const old = await readJson(resolve(runRoot, "checkpoint.json"), true);
    const cp = old ? unseal(old) : { identity, completed: [], units: 0 };
    check(cp.identity === identity && cp.units === cp.completed.length && cp.completed.length <= plans.length, "Data identity or progress corruption");
    const save = async status => {
      await atomic(resolve(runRoot, "checkpoint.json"), sealed(cp));
      await atomic(resolve(runRoot, "progress.json"), { identity, status, progress_units: cp.units,
        completed_samples: cp.completed.length, total_samples: plans.length });
    };
    for (const [index, record] of cp.completed.entries()) {
      check(record.id === plans[index].id && record.path === `samples/${record.id}.json`, "Completed unit order corruption");
      const bytes = await readFile(resolve(runRoot, record.path));
      check(sha(bytes) === record.sha256, "Completed label changed");
      assertSourceBoundDefensiveSample(unseal(JSON.parse(bytes)), verification);
    }
    const started = Date.now(); let units = 0;
    while (cp.completed.length < plans.length) {
      for (const [file, status] of [["STOP", "STOPPED"], ["PAUSE", "PAUSED"]]) {
        try { await readFile(resolve(runRoot, file)); await save(status); return 75; }
        catch (error) { if (error.code !== "ENOENT") throw error; }
      }
      if (units >= maxUnits || Date.now() - started >= maxSeconds * 1000) { await save("YIELDED"); return 75; }
      const plan = plans[cp.completed.length], path = `samples/${plan.id}.json`;
      const prior = await readJson(resolve(runRoot, path), true);
      let bytes;
      if (prior) {
        const value = unseal(prior);
        check(value.identity === identity && value.sourceStateHash === sha(JSON.stringify(plan.state))
          && value.id === plan.id && value.split === plan.split, "Unindexed sample identity corruption");
        assertSourceBoundDefensiveSample(value, verification);
        bytes = await readFile(resolve(runRoot, path));
      } else {
        assertDefensiveTrainingSourceScope(plan.state);
        const engine = engineFromTrainingState(plan.state), result = defensiveTrainingLabel(engine, settings);
        if (!result.label) {
          await atomic(resolve(runRoot, "incomplete-search.json"), { identity, sampleId: plan.id, ...result });
          await save("NO_LABEL_INCOMPLETE_SEARCH"); return 78;
        }
        const features = new Map(fastPolicyCandidates(engine).map(move => [key(move.point), move.features]));
        result.label.moves.forEach(move => { move.features = [...(move.point === null ? Array(16).fill(0) : features.get(key(move.point))), Number(move.point === null)]; });
        const value = sealed(assertSourceBoundDefensiveSample({ id: plan.id, split: plan.split, identity,
          sourceState: plan.state, sourceStateHash: sha(JSON.stringify(plan.state)), label: result.label }, verification));
        await atomic(resolve(runRoot, path), value);
        bytes = await readFile(resolve(runRoot, path));
        if (args.includes("--fault-after-sample-write")) return 79;
      }
      cp.completed.push({ id: plan.id, split: plan.split, path, sha256: sha(bytes) }); cp.units++; units++;
      await save("RUNNING");
    }
    // Do not certify sources that changed during the compilation.
    for (const [path, hash] of Object.entries(source_hashes)) check(sha(await readFile(resolve(root, path))) === hash, "Training source drift");
    check(sha(await readFile(input)) === sha(inputBytes), "Training input drift");
    await atomic(resolve(runRoot, "manifest.json"), { schema: "lifeline-defensive-training-dataset-v1",
      identity, contract: DEFENSIVE_TRAINING_CONTRACT, source_hashes, input_sha256: sha(inputBytes),
      samples: cp.completed, status: "COMPLETE_DATA_NOT_TRAINED", minimumCompletedDepth: 3,
      limitations: "Paranoid opponent model; finite search horizon; full-label fitting is not strength or admission evidence." });
    await save("COMPLETE"); return 0;
  } finally { await new Promise(done => guard.close(done)); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await defensiveDataMain(process.argv.slice(2)); }
  catch (error) { console.error(error.stack); process.exitCode = error.code === "EADDRINUSE" ? 76 : 78; }
}
