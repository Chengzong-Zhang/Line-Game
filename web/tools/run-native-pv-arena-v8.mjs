import { readFile, readdir, mkdir, rename } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { validRelationProfile, prepareRelationAssets, relationDecision, verifyRelationReplay } from "./relation-arena-adapter-20261118.mjs";
import { validNativePvProfile, prepareNativePvAssets } from "./native-pv-arena-adapter-v1.mjs";
import { createNativePvAdapterSessionV2, verifyNativePvReplayV2 } from "./native-pv-arena-adapter-v2.mjs";
import { isNativeSearchSamplingEligible, sampleNativeSearchAction } from "./native-search-sampling-v1.mjs";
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
// The supervisor shares this directory and may be writing its own .tmp files.
// Only the arena's atomic checkpoint/progress/summary temporaries belong here.
export async function isolateArenaTemps(run) {
  for (const name of await readdir(run)) {
    if (!/^(?:checkpoint|progress|summary)\.json\.[0-9]+\.tmp$/.test(name)) continue;
    await rename(resolve(run, name), resolve(run,
      `${name}.interrupted-${Date.now()}-${Math.random().toString(16).slice(2)}`));
  }
}
function prepareOpening(opening, engineSettings = settings) {
  const game = new GameEngine(engineSettings);
  game._isReplayingBatch = true;
  const steps = [];
  for (const action of opening.actions) {
    if (game.gameOver || action.actor !== game.currentPlayer) throw Error("Invalid opening actor or terminal prefix");
    const before = digest(serializeEngineState(game));
    const result = action.type === "move" ? game.playMove(action.point) : game.skipTurn();
    if (!result?.success) throw Error("Illegal opening action");
    steps.push({ ...action, before, after: digest(serializeEngineState(game)) });
  }
  if (game.gameOver) throw Error("Terminal opening is not allowed");
  const state = serializeEngineState(game);
  return { game, proof: { id: opening.id, steps, state, stateHash: digest(state) } };
}
function makeGame(actions = [], inspect = () => {}, opening = null, engineSettings = settings) {
  const game = opening
    ? prepareOpening(opening, engineSettings).game
    : new GameEngine(engineSettings);
  game._isReplayingBatch = true;
  for (const a of actions) {
    if (
      game.gameOver ||
      game.currentPlayer !== a.actor ||
      digest(serializeEngineState(game)) !== a.before
    )
      throw Error("Corrupt replay pre-state");
    inspect(game, a);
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
// v2 uses the real Worker and permits only frozen, exact file URLs. There is no
// network fallback and every response is rehashed inside the Worker.
const neuralAdapter = `
const { parentPort, workerData } = require("node:worker_threads");
const { readFile } = require("node:fs/promises");
const { webcrypto, createHash } = require("node:crypto");
globalThis.crypto = webcrypto;
globalThis.self = { postMessage: message => parentPort.postMessage(message) };
globalThis.fetch = async input => {
  const url = String(input);
  const expected = workerData.allow[url];
  if (!expected) throw Error("Forbidden model fetch: " + url);
  const bytes = await readFile(new URL(url));
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expected) throw Error("Model asset hash mismatch: " + url);
  parentPort.postMessage({ type: "ARENA_FETCH", url, sha256: actual });
  return new Response(bytes, { status: 200 });
};
import(workerData.url)
  .then(() => self.onmessage({ data: workerData.request }))
  .catch(error => { throw error; });
`;
async function decision(game, profile, id, timeoutMs, start, neuralAssets = null, recordV2 = false) {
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
  const w = new Worker(neuralAssets ? neuralAdapter : adapter, {
    eval: true,
    workerData: {
      url: new URL("../web前端/AIWorker.js", import.meta.url).href,
      request: data,
      ...(neuralAssets ? { allow: neuralAssets.allow } : {}),
    },
  });
  let timer;
  const fetched = [];
  let ready = null, lastProgress = null;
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
        if (m.type === "ARENA_FETCH") fetched.push({ url: m.url, sha256: m.sha256 });
        else if (m.type === "READY") ready = m;
        else if (m.type === "PROGRESS") lastProgress = m;
        else if (m.type === "RESULT") end("result", m);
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
        ...(recordV2 ? { request: data, fetched, ready, lastProgress } : {}),
      };
    if (result.status !== "result")
      return {
        status: result.status,
        ...timings(),
        detail: result.message ?? null,
        ...(recordV2 ? { request: data, fetched, ready, lastProgress } : {}),
      };
    const m = result.message,
      move = m.moves?.[0];
    if (
      !isWorkerResultForRequest(game, request, m) ||
      m.strategy !== profile.strategy ||
      (recordV2 && (!ready || !isWorkerResultForRequest(game, request, ready) || ready.strategy !== profile.strategy))
    )
      return { status: "identity-error", ...timings(), ...(recordV2 ? { detail: { request: data, fetched, ready, lastProgress, result: m } } : {}) };
    if (neuralAssets) {
      const expected = neuralAssets.byId[profile.modelId];
      const needed = [expected.manifestUrl, expected.assetUrl,
        ...(profile.strategy === "neural-puct" ? neuralAssets.researchManifestUrls : [])];
      if (!needed.every(url => fetched.some(item => item.url === url && item.sha256 === neuralAssets.allow[url])) ||
          (profile.strategy === "neural-puct" && m.modelInfo?.id !== profile.modelId) ||
          (profile.strategy === "model-free" && m.modelInfo !== null))
        return { status: "identity-error", ...timings(), detail: { request: data, fetched, modelInfo: m.modelInfo ?? null } };
    }
    if (!move) return {
      status: "no-result", ...timings(),
      ...(recordV2 ? { detail: { request: data, fetched, ready, lastProgress, result: m } } : {}),
    };
    const evidence = recordV2 ? {
      modelInfo: m.modelInfo ?? null,
      tacticalInfo: m.tacticalInfo ?? null,
      workerEvidence: { request: data, ready, lastProgress, result: m },
      ...(neuralAssets ? { modelSource: {
        fetched, selected: neuralAssets.byId[profile.modelId],
      } } : {}),
    } : {};
    if (move.type === "pass" && move.point === null)
      return {
        status: "action",
        type: "pass",
        point: null,
        ...timings(),
        searchStats: m.searchStats ?? null,
        ...evidence,
      };
    if (
      !Array.isArray(move.point) ||
      !game
        .getLegalMoves()
        .some((x) => JSON.stringify(x.point) === JSON.stringify(move.point))
    )
      return {
        status: "illegal", ...timings(),
        ...(recordV2 ? { detail: { request: data, fetched, ready, lastProgress, result: m } } : {}),
      };
    return {
      status: "action",
      type: "move",
      point: move.point,
      ...timings(),
      searchStats: m.searchStats ?? null,
      ...evidence,
    };
  } finally {
    clearTimeout(timer);
    await w.terminate();
  }
}
export async function sources(config = null, preparedRelation = null, preparedNativePv = null) {
  if (!["lifeline-baseline-arena-v8-native-selfplay", "lifeline-baseline-arena-v8-native-evaluation"].includes(config?.schema)) throw Error("Expected v8 arena config");
  const seen = new Set();
  async function visit(path) {
    path = resolve(path);
    if (seen.has(path)) return;
    seen.add(path);
    const text = await readFile(path, "utf8");
    // v1 retains its original static traversal. v2 also binds literal dynamic imports.
    const pattern = ["lifeline-baseline-arena-v2", "lifeline-baseline-arena-v3-openings",
      "lifeline-baseline-arena-v4-protection", "lifeline-baseline-arena-v5-relation", "lifeline-baseline-arena-v6-native-pv", "lifeline-baseline-arena-v8-native-selfplay", "lifeline-baseline-arena-v8-native-evaluation"].includes(config?.schema)
      ? /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.{1,2}\/[^"']+)\1/g
      : /(?:\bfrom\s*|\bimport\s*)(["'])(\.{1,2}\/[^"']+)\1/g;
    for (const match of text.matchAll(pattern))
      await visit(resolve(dirname(path), match[2].split("?")[0]));
  }
  for (const path of [
    "web/tools/run-native-pv-arena-v8.mjs",
    "web/web前端/AIWorker.js",
  ])
    await visit(resolve(root, path));
  const nativePv = ["lifeline-baseline-arena-v6-native-pv", "lifeline-baseline-arena-v8-native-selfplay", "lifeline-baseline-arena-v8-native-evaluation"].includes(config?.schema);
  const relation = config?.schema === "lifeline-baseline-arena-v5-relation"
    || (nativePv && config.profiles.some(p => p.strategy === "relation-policy-g11-v1"));
  if (relation)
    await visit(resolve(root, "web/tools/relation-arena-worker-20261118.mjs"));
  if (nativePv) await visit(resolve(root, "web/tools/native-pv-arena-worker-v2.mjs"));
  if (["lifeline-baseline-arena-v2", "lifeline-baseline-arena-v3-openings",
      "lifeline-baseline-arena-v4-protection", "lifeline-baseline-arena-v5-relation", "lifeline-baseline-arena-v6-native-pv", "lifeline-baseline-arena-v8-native-selfplay", "lifeline-baseline-arena-v8-native-evaluation"].includes(config?.schema)) {
    const assets = await prepareNeuralAssets(config);
    for (const url of Object.keys(assets.allow)) seen.add(fileURLToPath(url));
  }
  seen.add(resolve(root, "web/package.json"));
  seen.add(process.execPath);
  const files = Object.fromEntries(
    await Promise.all(
      [...seen].sort().map(async (f) => [f, sha(await readFile(f))]),
    ),
  );
  return { ...files,
    ...(relation ? (preparedRelation ?? await prepareRelationAssets(config)).sourceHashes : {}),
    ...(nativePv ? (preparedNativePv ?? await prepareNativePvAssets(config)).sourceHashes : {}),
  };
}
// Validate complete manifest bytes, selected asset hashes and tensor layout before
// allowing any fetch; include both research manifests because the loader reads both.
async function prepareNeuralAssets(config) {
  const base = resolve(root, "web/web前端/assets/research-ai");
  const names = ["manifest.json", "transfer-v1/manifest.json", "model-free-manifest.json"];
  const manifests = await Promise.all(names.map(async name => {
    const path = resolve(base, name), bytes = await readFile(path);
    return { path, url: pathToFileURL(path).href, bytes, json: JSON.parse(bytes) };
  }));
  for (const [i, m] of manifests.entries()) {
    if (m.json?.schema?.name !== (i === 2 ? "lifeline-web-model-free" : "lifeline-web-research-ai") ||
        m.json?.schema?.version !== 1 || !Array.isArray(m.json.models)) throw Error("Invalid neural manifest: " + names[i]);
  }
  const allow = Object.fromEntries(manifests.map(m => [m.url, sha(m.bytes)]));
  const byId = {};
  for (const profile of config.profiles.filter(p => ["neural-puct", "model-free"].includes(p.strategy))) {
    const candidates = (profile.strategy === "neural-puct" ? manifests.slice(0, 2) : manifests.slice(2))
      .flatMap(m => m.json.models.filter(x => x.id === profile.modelId).map(spec => ({ m, spec })));
    if (candidates.length !== 1) throw Error("Missing or duplicate model ID: " + profile.modelId);
    const {m, spec} = candidates[0];
    if (typeof spec.asset !== "string" || !/^(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.f32$/.test(spec.asset) ||
        spec.asset.split("/").includes("..") || !/^[a-f0-9]{64}$/.test(spec.asset_sha256) ||
        !Number.isSafeInteger(spec.float_count) || spec.float_count <= 0 || !Array.isArray(spec.tensors))
      throw Error("Invalid model specification: " + profile.modelId);
    let offset = 0; const tensorNames = new Set();
    for (const t of spec.tensors) {
      if (typeof t.name !== "string" || tensorNames.has(t.name) || !Array.isArray(t.shape) || !t.shape.length ||
          !t.shape.every(x => Number.isSafeInteger(x) && x > 0) ||
          t.shape.reduce((a,b) => a*b,1) !== t.length || t.offset !== offset || !Number.isSafeInteger(t.length))
        throw Error("Invalid tensor layout: " + profile.modelId);
      tensorNames.add(t.name); offset += t.length;
    }
    if (offset !== spec.float_count) throw Error("Incomplete tensor layout: " + profile.modelId);
    if (profile.strategy === "model-free") {
      let head;
      if (spec.model_family === "dqn") head = "layers.4";
      else if (["ppo", "gail", "gan"].includes(spec.model_family)) head = "policy";
      else if (spec.model_family === "sac") head = "head";
      else throw Error("Unsupported model-free family: " + profile.modelId);
      const first = spec.model_family === "dqn" ? "layers.0" : "body.0";
      const second = spec.model_family === "dqn" ? "layers.2" : "body.2";
      const expected = [
        [first + ".weight", [512, 842]], [first + ".bias", [512]],
        [second + ".weight", [512, 512]], [second + ".bias", [512]],
        [head + ".weight", [121, 512]], [head + ".bias", [121]],
      ];
      for (const [name, shape] of expected) {
        const actual = spec.tensors.find(tensor => tensor.name === name)?.shape;
        if (JSON.stringify(actual) !== JSON.stringify(shape)) {
          throw Error("Invalid model-free tensor shapes: " + profile.modelId);
        }
      }
    }
    const assetPath = resolve(base, spec.asset), assetUrl = pathToFileURL(assetPath).href;
    const bytes = await readFile(assetPath);
    if (bytes.length !== spec.float_count * 4 || sha(bytes) !== spec.asset_sha256) throw Error("Model asset size/hash mismatch: " + profile.modelId);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < bytes.length; i += 4) {
      if (!Number.isFinite(view.getFloat32(i, true))) {
        throw Error("Non-finite model tensor: " + profile.modelId);
      }
    }
    allow[assetUrl] = spec.asset_sha256;
    byId[profile.modelId] = { id: profile.modelId, strategy: profile.strategy, manifestUrl: m.url,
      manifestSha256: allow[m.url], assetUrl, assetSha256: spec.asset_sha256 };
  }
  return { allow, byId, researchManifestUrls: manifests.slice(0,2).map(m => m.url) };
}
// Cache one isolated session per profile; discard it on any failed decision.
// Factory injection is for bounded transport fixtures, never for production config.
export function createNativePvV8Sessions(profiles, assets, { sessionFactory = createNativePvAdapterSessionV2 } = {}) {
  const sessions = new Map();
  let closed = false;
  async function discard(index) {
    const session = sessions.get(index);
    sessions.delete(index);
    if (session) await session.close();
  }
  return Object.freeze({
    async decide(game, index, requestId, timing) {
      if (closed || !Number.isInteger(index) || profiles[index]?.strategy !== "native-pv-puct-v1"
          || !assets?.byProfile?.[index]) throw Error("Invalid v8 native session request");
      if (!sessions.has(index)) sessions.set(index, sessionFactory(profiles[index], assets.byProfile[index]));
      try {
        const result = await sessions.get(index).decide(game, requestId, timing);
        if (result.status !== "action") await discard(index);
        return result;
      } catch (error) { await discard(index); throw error; }
    },
    async close() {
      closed = true;
      const pending = [...sessions.keys()];
      await Promise.all(pending.map(discard));
    },
  });
}

// Test hooks are programmatic only; CLI invocations cannot enable the isolated
// G5 mock fixture, and fixture configs cannot be mistaken for production data.
export async function main(args, testHooks = null) {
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
  if (!["lifeline-baseline-arena-v8-native-selfplay", "lifeline-baseline-arena-v8-native-evaluation"].includes(config.schema)) throw Error("Expected v8 arena config");
  const mockFixture = testHooks !== null;
  if (mockFixture && (!fixture || !args.includes("--fixture") || !testHooks.assets || !testHooks.sessionFactory))
    throw Error("Invalid isolated mock fixture hooks");
  const runtimeSettings = mockFixture ? { ...settings, gridSize: 5 } : settings;
  const allowed = (value, keys) =>
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((k) => keys.includes(k));
  const fixtureFlag = args.includes("--fixture");
  const v7 = config.schema === "lifeline-baseline-arena-v8-native-selfplay";
  const v6 = config.schema === "lifeline-baseline-arena-v6-native-pv" || config.schema === "lifeline-baseline-arena-v8-native-evaluation" || v7;
  const v5 = config.schema === "lifeline-baseline-arena-v5-relation";
  const relationEnabled = v5 || (v6 && config.profiles?.some(p => p.strategy === "relation-policy-g11-v1"));
  const v4 = config.schema === "lifeline-baseline-arena-v4-protection" || v5 || v6;
  const v3 = config.schema === "lifeline-baseline-arena-v3-openings" || v4;
  const v2 = config.schema === "lifeline-baseline-arena-v2" || v3;
  const validProfile = (p) => {
    if (p?.strategy === "relation-policy-g11-v1") return relationEnabled && validRelationProfile(p);
    if (p?.strategy === "native-pv-puct-v1") return v6 && validNativePvProfile(p) && p.testOnly === mockFixture
      && p.timeLimitMs === 10000 && p.searchTimeMs === 7500;
    if (
      !allowed(
        p,
        v2 && p.strategy === "neural-puct" ? ["strategy", "modelId", "simulations", "cPuct", "timeLimitMs"]
          : v2 && p.strategy === "model-free" ? ["strategy", "modelId", "timeLimitMs"]
          : p.strategy === "minimax"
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
    if (v2 && ["neural-puct", "model-free"].includes(p.strategy))
      return typeof p.modelId === "string" && p.modelId.length > 0 &&
        (p.strategy === "model-free" || (Number.isInteger(p.simulations) && p.simulations > 0 && p.simulations <= 10000 && Number.isFinite(p.cPuct) && p.cPuct > 0 && p.cPuct <= 100));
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
      ...(v7 ? ["dataPolicy"] : []),
      ...(v3 ? ["openings", "schedule"] : []),
      ...(fixtureFlag ? ["fixture", "fixtureDelayMs"] : []),
    ]) ||
    !["lifeline-baseline-arena-v1", "lifeline-baseline-arena-v2",
      "lifeline-baseline-arena-v3-openings", "lifeline-baseline-arena-v4-protection", "lifeline-baseline-arena-v5-relation", "lifeline-baseline-arena-v6-native-pv", "lifeline-baseline-arena-v8-native-selfplay", "lifeline-baseline-arena-v8-native-evaluation"].includes(config.schema) ||
    (v7 && (!allowed(config.dataPolicy, ["selection", "seed"]) || Object.keys(config.dataPolicy).length !== 2 ||
      config.dataPolicy.selection !== "root-visits-temperature-1" || !Number.isSafeInteger(config.dataPolicy.seed))) ||
    !allowed(config.settings, [...Object.keys(runtimeSettings), ...(v4 ? ["protectionRule"] : [])]) ||
    Object.keys(config.settings).length !== Object.keys(runtimeSettings).length + (v4 ? 1 : 0) ||
    (v4 && config.settings.protectionRule !== "duel-first-unprotected-v1") ||
    Object.entries(runtimeSettings).some(
      ([key, value]) => config.settings[key] !== value,
    ) ||
    fixture !== fixtureFlag || ((v5 || v6) && fixture && !mockFixture) ||
    (fixture &&
      (!Number.isInteger(config.fixtureDelayMs ?? 0) ||
        (config.fixtureDelayMs ?? 0) < 0 ||
        (config.fixtureDelayMs ?? 0) > 1000)) ||
    (v3 && (!Array.isArray(config.openings) || config.openings.length < 1 || config.openings.length > (v7 ? 16 : 2) ||
      new Set(config.openings.map(o => o?.id)).size !== config.openings.length ||
      config.openings.some(o => !allowed(o, ["id", "actions"]) || !/^[a-z0-9-]{1,32}$/.test(o.id ?? "") ||
        !Array.isArray(o.actions) || o.actions.length < (v6 ? 0 : 1) || o.actions.length > 4 ||
        o.actions.some(a => !allowed(a, ["type", "actor", "point"]) || !["BLACK", "WHITE"].includes(a.actor) ||
          !["move", "pass"].includes(a.type) || (a.type === "pass" ? a.point !== null :
            !Array.isArray(a.point) || a.point.length !== 2 || !a.point.every(Number.isInteger)))))) ||
    !Array.isArray(config.profiles) ||
    (v3 ? config.profiles.length < 2 || config.profiles.length > 6 : config.profiles.length !== 2) ||
    !config.profiles.every(validProfile) ||
    (v5 && (!config.profiles.some(p => p.strategy === "relation-policy-g11-v1")
      || config.profiles.some(p => p.strategy === "relation-policy-g11-v1" && p.timeLimitMs !== config.timeoutMs))) ||
    (v6 && (!config.profiles.some(p => p.strategy === "native-pv-puct-v1")
      || config.profiles.some(p => ["relation-policy-g11-v1", "native-pv-puct-v1"].includes(p.strategy)
        && p.timeLimitMs !== config.timeoutMs))) ||
    !Number.isInteger(config.maxPlies) ||
    config.maxPlies < 1 ||
    config.maxPlies > 1000 ||
    !Number.isInteger(config.timeoutMs) ||
    config.timeoutMs < 100 ||
    config.timeoutMs > 10000
  )
    throw Error("Invalid arena configuration");
  const engineSettings = v4
    ? { ...runtimeSettings, protectionRule: config.settings.protectionRule }
    : runtimeSettings;
  const openingProofs = v3
    ? config.openings.map(opening => prepareOpening(opening, engineSettings).proof)
    : [];
  if (v3 && new Set(openingProofs.map(x => x.stateHash)).size !== openingProofs.length) throw Error("Duplicate opening states");
  if (v3 && config.schedule === undefined && config.profiles.length !== 2) {
    throw Error("An explicit schedule is required for more than two profiles");
  }
  const derivedPlan = v3 ? config.openings.flatMap(o => [0, 1].map(seat => ({
    id: `opening-${o.id}-seat-${seat}`, openingId: o.id, blackProfileIndex: seat, whiteProfileIndex: 1-seat,
  }))) : null;
  if (v3 && config.schedule !== undefined && (!Array.isArray(config.schedule) || config.schedule.length < 1 || config.schedule.length > 100 ||
      config.schedule.some(g => !allowed(g, ["id", "openingId", "blackProfileIndex", "whiteProfileIndex"]) ||
        !config.openings.some(o => o.id === g.openingId) ||
        !Number.isInteger(g.blackProfileIndex) || !Number.isInteger(g.whiteProfileIndex) ||
        g.blackProfileIndex < 0 || g.whiteProfileIndex < 0 || g.blackProfileIndex >= config.profiles.length ||
        g.whiteProfileIndex >= config.profiles.length || g.blackProfileIndex === g.whiteProfileIndex ||
        g.id !== `opening-${g.openingId}-black-${g.blackProfileIndex}-white-${g.whiteProfileIndex}`) ||
      new Set(config.schedule.map(g => g.id)).size !== config.schedule.length)) throw Error("Invalid game schedule");
  const plan = v3 ? (config.schedule ?? derivedPlan) : null;
  const plannedGames = v3 ? plan.length : 2;
  const openingFor = i => v3 ? config.openings.find(o => o.id === plan[i].openingId) : null;
  const proofFor = i => openingProofs.find(o => o.id === plan[i].openingId);
  const profileFor = (i, actor) => v3 ? (actor === "BLACK" ? plan[i].blackProfileIndex : plan[i].whiteProfileIndex) : (actor === "BLACK" ? i : 1-i);
  const gameId = i => v3 ? plan[i].id : `paired-${i}`;
  const maxNew = Number(opt("--max-new-units", "1000000"));
  if (!Number.isInteger(maxNew) || maxNew < 0)
    throw Error("Invalid max-new-units");
  await mkdir(run, { recursive: true });
  const guard = await lease(run);
  let cp, identity, nativePvSessions;
  try {
    await isolateArenaTemps(run);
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
    const neuralAssets = v2 ? await prepareNeuralAssets(config) : null;
    const relationAssets = relationEnabled ? await prepareRelationAssets(config) : null;
    const nativePvAssets = mockFixture ? testHooks.assets : v6 ? await prepareNativePvAssets(config) : null;
    nativePvSessions = createNativePvV8Sessions(config.profiles, nativePvAssets,
      mockFixture ? { sessionFactory: testHooks.sessionFactory } : {});
    const sourceHashes = await sources(config, relationAssets, nativePvAssets);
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
      cp.games.length > plannedGames
    )
      throw Error("Source/config drift or corrupt checkpoint");
    let count = 0,
      live = null;
    for (const [i, g] of cp.games.entries()) {
      if (g.id !== gameId(i) || !Array.isArray(g.actions) ||
          (v3 && digest(g.opening) !== digest(proofFor(i))))
        throw Error("Corrupt game index");
      const replayed = makeGame(g.actions, (game, action) => {
        const profile = config.profiles[action.profileIndex];
        if (!v2 || (fixture && !mockFixture)) return;
        if (v6 && profile?.strategy === "native-pv-puct-v1") {
          const search = action.workerEvidence?.search;
          const original = search?.selected_action;
          if (!original) throw Error("Missing original native search selection");
          const eligible = v7 && isNativeSearchSamplingEligible(search);
          verifyNativePvReplayV2(game, eligible ? { ...action, type: original.type, point: original.point } : action,
            `${g.id}-${g.actions.indexOf(action)}`, action.profileIndex, profile, nativePvAssets);
          if (eligible) {
            const sampled = sampleNativeSearchAction({ search, runSeed: config.dataPolicy.seed, gameId: g.id,
              decisionIndex: g.opening.steps.length + g.actions.indexOf(action), stateSha256: action.before });
            if (digest(action.searchSampling) !== digest(sampled.selection)
                || digest({ type: action.type, point: action.point }) !== digest(sampled.action))
              throw Error("Corrupt native search sampling evidence");
          } else if (v7 && action.searchSampling !== undefined) {
            throw Error("Ineligible native search sampling evidence");
          }
          return;
        }
        if (v7 && action.searchSampling !== undefined) throw Error("Sampling evidence on non-native action");
        if (relationEnabled && profile?.strategy === "relation-policy-g11-v1") {
          verifyRelationReplay(game, action, `${g.id}-${g.actions.indexOf(action)}`, action.profileIndex, relationAssets);
          return;
        }
        const worker = action.workerEvidence;
        const index = g.actions.indexOf(action), expectedId = `${g.id}-${index}`;
        const req = worker?.request, result = worker?.result;
        const expectedRequest = captureWorkerRequest(game, expectedId);
        if (!profile || !req || req.requestId !== expectedId ||
            req.aiPlayer !== game.currentPlayer || digest(req.serializedState) !== action.before ||
            Object.entries(profile).some(([key, value]) => req[key] !== value) ||
            !worker.ready || !isWorkerResultForRequest(game, expectedRequest, worker.ready) ||
            worker.ready.strategy !== profile.strategy ||
            !result || !isWorkerResultForRequest(game, expectedRequest, result) ||
            result.strategy !== profile.strategy ||
            digest(action.modelInfo) !== digest(result.modelInfo ?? null) ||
            digest(action.searchStats) !== digest(result.searchStats ?? null) ||
            digest(action.tacticalInfo) !== digest(result.tacticalInfo ?? null) ||
            result.moves?.[0]?.point?.join(",") !== action.point?.join(",") ||
            (action.type === "pass" && (result.moves?.[0]?.type !== "pass" || result.moves?.[0]?.point !== null))) {
          throw Error("Corrupt worker action evidence");
        }
        if (!["neural-puct", "model-free"].includes(profile.strategy)) return;
        const evidence = action.modelSource, selected = neuralAssets.byId[profile.modelId];
        const needed = [selected.manifestUrl, selected.assetUrl,
          ...(profile.strategy === "neural-puct" ? neuralAssets.researchManifestUrls : [])];
        if (!evidence || digest(evidence.selected) !== digest(selected) || !Array.isArray(evidence.fetched) ||
            !needed.every(url => evidence.fetched.some(item => item.url === url && item.sha256 === neuralAssets.allow[url])) ||
            evidence.fetched.some(item => neuralAssets.allow[item.url] !== item.sha256) ||
            (profile.strategy === "neural-puct" && result.modelInfo?.id !== profile.modelId) ||
            (profile.strategy === "model-free" && result.modelInfo !== null)) {
          throw Error("Corrupt neural action evidence");
        }
      }, openingFor(i), engineSettings);
      if (
        g.actions.length > config.maxPlies ||
        g.actions.some(
          (a, n) => a.profileIndex !== (profileFor(i, a.actor)),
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
        planned_games: plannedGames,
      });
    };
    let newUnits = 0;
    while (cp.games.filter((g) => g.result).length < plannedGames) {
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
        const index = cp.games.length;
        g = { id: gameId(index), ...(v3 ? { opening: proofFor(index) } : {}), actions: [], result: null };
        cp.games.push(g);
        live = makeGame([], () => {}, openingFor(index), engineSettings);
      }
      const game = live;
      if (game.gameOver || g.actions.length >= config.maxPlies) {
        g.result = game.gameOver
          ? { status: "terminal", outcome: score(game) }
          : { status: "truncated" };
      } else {
        const actor = game.currentPlayer,
          index = profileFor(cp.games.length - 1, actor),
          profile = config.profiles[index];
        const decisionStarted = performance.now();
        const before = digest(serializeEngineState(game));
        if (fixture && config.fixtureDelayMs)
          await new Promise((done) =>
            setTimeout(done, Math.min(1000, config.fixtureDelayMs)),
          );
        const d = fixture && !mockFixture
          ? {
              status: "action",
              type: "pass",
              point: null,
              preparationMs: 0,
              returnedMs: performance.now() - decisionStarted,
              workerMs: 0,
              validationMs: 0,
            }
          : v6 && profile.strategy === "native-pv-puct-v1"
            ? await nativePvSessions.decide(game, index, `${g.id}-${g.actions.length}`,
              { timeoutMs: config.timeoutMs, started: decisionStarted })
          : relationEnabled && profile.strategy === "relation-policy-g11-v1"
            ? await relationDecision(game, profile, index, `${g.id}-${g.actions.length}`,
              config.timeoutMs, decisionStarted, relationAssets)
          : await decision(
              game,
              profile,
              `${g.id}-${g.actions.length}`,
              config.timeoutMs,
              decisionStarted,
              v2 && ["neural-puct", "model-free"].includes(profile.strategy) ? neuralAssets : null,
              v2,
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
            ...(v2 ? { request: d.request ?? null, fetched: d.fetched ?? [], ready: d.ready ?? null, lastProgress: d.lastProgress ?? null } : {}),
          };
        else {
          if (v7 && profile.strategy === "native-pv-puct-v1"
              && isNativeSearchSamplingEligible(d.workerEvidence?.search)) {
            const sampled = sampleNativeSearchAction({ search: d.workerEvidence.search,
              runSeed: config.dataPolicy.seed, gameId: g.id,
              decisionIndex: g.opening.steps.length + g.actions.length, stateSha256: before });
            d.type = sampled.action.type; d.point = sampled.action.point; d.searchSampling = sampled.selection;
          }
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
            ...(v7 && d.searchSampling ? { searchSampling: d.searchSampling } : {}),
            ...(profile.strategy === "native-pv-puct-v1" ? { transport: d.transport } : {}),
            ...(v2 ? { modelInfo: d.modelInfo ?? null, tacticalInfo: d.tacticalInfo ?? null, modelSource: d.modelSource ?? null, workerEvidence: d.workerEvidence ?? null } : {}),
          });
        }
      }
      cp.units++;
      newUnits++;
      await save("RUNNING");
    }
    if (
      digest(await sources(config, relationAssets, mockFixture ? nativePvAssets : null)) !== digest(sourceHashes) ||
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
      profileSeats: v3 ? (config.schedule ? "explicit scheduled seats" : "opening-specific paired seat swap") : "paired seat swap",
      ...(v3 ? { plannedGames, schedule: plan, openings: openingProofs.map(({ id, stateHash, steps }) => ({ id, stateHash, prefixActionCount: steps.length })) } : {}),
      profiles: config.profiles,
      responseTimeoutMs: config.timeoutMs,
      responseLimitScope:
        v5 || v6 ? "state preparation to Worker response (persistent session; first load included); synchronous acceptance is measured but not forcibly interruptible"
          : "state preparation to Worker response; synchronous acceptance is measured but not forcibly interruptible",
      actionsAcceptedAfterResponseBudget: cp.games
        .flatMap((g) => g.actions)
        .filter((a) => !a.acceptedWithinResponseBudget).length,
      ...(v2 ? { loadingScope: "native V2 session reused per profile; first candidate load included in response timeout" } : {}),
      effectiveDecisionMs: config.profiles.map((p) =>
        ["relation-policy-g11-v1", "native-pv-puct-v1"].includes(p.strategy) ? p.timeLimitMs : Math.max(25, Math.min(5000, p.timeLimitMs)),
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
    try { if (nativePvSessions) await nativePvSessions.close(); }
    finally { await new Promise((done) => guard.close(done)); }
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
