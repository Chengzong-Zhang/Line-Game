// Read-only native replay of a v3-v6 checkpoint; no model inference.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { GameEngine } from "../web前端/GameEngine.js";
import {
  serializeEngineState,
  captureWorkerRequest,
  isWorkerResultForRequest,
} from "../web前端/AIStateProtocol.js";
import { sources } from "./run-ai-baseline-arena-20261117.mjs";
import { prepareRelationAssets, verifyRelationReplay } from "./relation-arena-adapter-20261118.mjs";
import { prepareNativePvAssets, verifyNativePvReplay } from "./native-pv-arena-adapter-v1.mjs";

const args = process.argv.slice(2);
function argument(name) {
  const index = args.indexOf(name);
  if (index < 0 || !args[index + 1]) throw Error(`Required ${name}`);
  return resolve(args[index + 1]);
}
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const digest = value => hash(JSON.stringify(value));
const configRaw = await readFile(argument("--config"));
const config = JSON.parse(configRaw);
const checkpointRaw = await readFile(argument("--checkpoint"));
const checkpoint = JSON.parse(checkpointRaw);
const { integrity, ...checkpointBody } = checkpoint;
assert.equal(integrity, digest(checkpointBody), "checkpoint seal");
const v6 = config.schema === "lifeline-baseline-arena-v6-native-pv";
const v5 = config.schema === "lifeline-baseline-arena-v5-relation"
  || (v6 && config.profiles.some(profile => profile.strategy === "relation-policy-g11-v1"));
const v4 = config.schema === "lifeline-baseline-arena-v4-protection" || v5 || v6;
assert.ok(v4 || config.schema === "lifeline-baseline-arena-v3-openings");
if (v4) assert.equal(config.settings.protectionRule, "duel-first-unprotected-v1");
assert.equal(process.execArgv.length, 0);
assert.ok(!process.env.NODE_OPTIONS && !process.env.NODE_PATH);
const runtime = {
  nodeVersion: process.version,
  nodeExecPath: process.execPath,
  nodeExecArgv: process.execArgv,
  platform: process.platform,
  arch: process.arch,
  environment: { NODE_OPTIONS: null, NODE_PATH: null },
};
const relationAssets = v5 ? await prepareRelationAssets(config) : null;
const nativePvAssets = v6 ? await prepareNativePvAssets(config) : null;
const sourceHashes = await sources(config, relationAssets, nativePvAssets);
assert.equal(checkpoint.identity, digest({
  configHash: hash(configRaw), sourceHashes, runtime,
}), "configuration/source identity");

const plan = config.schedule ?? config.openings.flatMap(opening =>
  [0, 1].map(seat => ({
    id: `opening-${opening.id}-seat-${seat}`,
    openingId: opening.id,
    blackProfileIndex: seat,
    whiteProfileIndex: 1 - seat,
  })),
);
assert.ok(Array.isArray(plan) && plan.length > 0);
assert.equal(new Set(plan.map(game => game.id)).size, plan.length);
if (config.schedule) {
  for (const item of plan) {
    assert.equal(item.id,
      `opening-${item.openingId}-black-${item.blackProfileIndex}-white-${item.whiteProfileIndex}`);
    assert.ok(config.openings.some(opening => opening.id === item.openingId));
    for (const index of [item.blackProfileIndex, item.whiteProfileIndex]) {
      assert.ok(Number.isInteger(index) && index >= 0 && index < config.profiles.length);
    }
    assert.notEqual(item.blackProfileIndex, item.whiteProfileIndex);
  }
}
assert.ok(Array.isArray(checkpoint.games) && checkpoint.games.length <= plan.length);

const manifestPath = resolve("web/web前端/assets/research-ai/model-free-manifest.json");
const manifestBytes = await readFile(manifestPath);
const manifest = JSON.parse(manifestBytes);
const manifestHash = hash(manifestBytes);
const modelSpecs = new Map();
for (const profile of config.profiles.filter(item => item.strategy === "model-free")) {
  const found = manifest.models.filter(item => item.id === profile.modelId);
  assert.equal(found.length, 1);
  const spec = found[0];
  const asset = await readFile(resolve("web/web前端/assets/research-ai", spec.asset));
  assert.equal(hash(asset), spec.asset_sha256);
  modelSpecs.set(profile.modelId, spec);
}

let units = 0;
const results = [];
for (const [index, entry] of checkpoint.games.entries()) {
  const item = plan[index];
  const opening = config.openings.find(candidate => candidate.id === item.openingId);
  assert.ok(opening);
  assert.equal(entry.id, item.id);
  const game = new GameEngine(config.settings);
  if (v4) assert.equal(game.protectionRule, "duel-first-unprotected-v1");
  game._isReplayingBatch = true;
  const steps = [];
  for (const action of opening.actions) {
    assert.equal(game.gameOver, false);
    assert.equal(game.currentPlayer, action.actor);
    const before = digest(serializeEngineState(game));
    const result = action.type === "move" ? game.playMove(action.point) : game.skipTurn();
    assert.equal(result.success, true);
    steps.push({ ...action, before, after: digest(serializeEngineState(game)) });
  }
  assert.equal(game.gameOver, false);
  const state = serializeEngineState(game);
  if (v4) assert.equal(state.protectionRule, "duel-first-unprotected-v1");
  const proof = { id: opening.id, steps, state, stateHash: digest(state) };
  assert.deepEqual(entry.opening, proof, "opening and complete history must replay exactly");

  for (const [actionIndex, action] of entry.actions.entries()) {
    assert.equal(game.gameOver, false);
    assert.equal(game.currentPlayer, action.actor);
    const expectedProfile = action.actor === "BLACK"
      ? item.blackProfileIndex : item.whiteProfileIndex;
    assert.equal(action.profileIndex, expectedProfile);
    assert.equal(action.before, digest(serializeEngineState(game)));
    if (!config.fixture) {
      const profile = config.profiles[action.profileIndex];
      const evidence = action.workerEvidence;
      const request = evidence?.request;
      const requestId = `${entry.id}-${actionIndex}`;
      if (v6 && profile.strategy === "native-pv-puct-v1") {
        verifyNativePvReplay(game, action, requestId, action.profileIndex, profile, nativePvAssets);
      } else if (v5 && profile.strategy === "relation-policy-g11-v1") {
        verifyRelationReplay(game, action, requestId, action.profileIndex, relationAssets);
      } else {
      const expected = captureWorkerRequest(game, requestId);
      assert.equal(request?.requestId, requestId);
      assert.equal(request.aiPlayer, game.currentPlayer);
      assert.equal(digest(request.serializedState), action.before);
      if (v4) {
        assert.equal(request.serializedState.protectionRule, "duel-first-unprotected-v1");
        assert.equal(evidence.ready.protectionRule, "duel-first-unprotected-v1");
        assert.equal(evidence.result.protectionRule, "duel-first-unprotected-v1");
      }
      for (const [key, value] of Object.entries(profile)) assert.deepEqual(request[key], value);
      assert.ok(isWorkerResultForRequest(game, expected, evidence.ready));
      assert.ok(isWorkerResultForRequest(game, expected, evidence.result));
      assert.equal(evidence.ready.strategy, profile.strategy);
      assert.equal(evidence.result.strategy, profile.strategy);
      assert.deepEqual(action.modelInfo, evidence.result.modelInfo ?? null);
      assert.deepEqual(action.searchStats, evidence.result.searchStats ?? null);
      assert.deepEqual(action.tacticalInfo, evidence.result.tacticalInfo ?? null);
      assert.deepEqual(evidence.result.moves?.[0]?.point, action.point);
      if (action.type === "pass") assert.equal(evidence.result.moves?.[0]?.type, "pass");
      if (profile.strategy === "model-free") {
        const spec = modelSpecs.get(profile.modelId);
        const model = action.modelSource;
        assert.ok(spec && model);
        assert.equal(model.selected.id, profile.modelId);
        assert.equal(model.selected.strategy, profile.strategy);
        assert.equal(model.selected.assetSha256, spec.asset_sha256);
        assert.equal(model.selected.manifestSha256, manifestHash);
        assert.equal(model.selected.manifestUrl, pathToFileURL(manifestPath).href);
        const assetPath = resolve("web/web前端/assets/research-ai", spec.asset);
        assert.equal(model.selected.assetUrl, pathToFileURL(assetPath).href);
        assert.equal(action.modelInfo, null);
        assert.ok(Array.isArray(model.fetched));
        const allowed = new Map([
          [model.selected.assetUrl, spec.asset_sha256],
          [model.selected.manifestUrl, manifestHash],
        ]);
        assert.ok(model.fetched.every(file => allowed.get(file.url) === file.sha256));
        for (const [url, sha256] of allowed) {
          assert.ok(model.fetched.some(file => file.url === url && file.sha256 === sha256));
        }
      }
      }
    }
    const result = action.type === "move" ? game.playMove(action.point)
      : action.type === "pass" ? game.skipTurn() : null;
    assert.ok(result?.success);
    assert.equal(action.after, digest(serializeEngineState(game)));
  }

  if (entry.result?.status === "terminal") {
    assert.equal(game.gameOver, true);
    GameEngine.prototype._updateTerritories.call(game);
    const area = Object.fromEntries(["BLACK", "WHITE"].map(player =>
      [player, game.cachedTerritories[player].area]));
    const best = Math.max(...Object.values(area));
    const leaders = Object.keys(area).filter(player => area[player] === best);
    assert.deepEqual(entry.result.outcome, { area, leaders });
  } else if (entry.result?.status === "truncated") {
    assert.equal(game.gameOver, false);
    assert.equal(entry.actions.length, config.maxPlies);
  } else if (entry.result) {
    assert.ok(["timeout", "error", "identity-error", "no-result", "illegal"].includes(entry.result.status));
    assert.equal(game.gameOver, false);
    assert.ok(entry.actions.length < config.maxPlies);
    assert.equal(entry.result.actor, game.currentPlayer);
    const timeout = entry.result.status === "timeout";
    assert.equal(entry.result.timeoutForfeit, timeout);
    const winner = timeout ? (game.currentPlayer === "BLACK" ? "WHITE" : "BLACK") : null;
    assert.equal(entry.result.winner, winner);
    assert.ok(Number.isFinite(entry.result.returnedMs) && entry.result.returnedMs >= 0);
    if (timeout) assert.ok(entry.result.returnedMs + 2 >= config.timeoutMs);
  }
  assert.ok(index === checkpoint.games.length - 1 || entry.result);
  units += entry.actions.length + (entry.result ? 1 : 0);
  results.push({
    id: entry.id,
    prefixSteps: steps.length,
    openingStateHash: proof.stateHash,
    workerActions: entry.actions.length,
    status: entry.result?.status ?? "incomplete",
    result: entry.result ?? null,
  });
}
assert.equal(units, checkpoint.units);
console.log(JSON.stringify({
  status: "PASS",
  scope: "read-only native replay and file identity; no browser or model evaluation",
  configHash: hash(configRaw),
  checkpointHash: hash(checkpointRaw),
  units,
  plannedGames: plan.length,
  games: results,
  sourceHashes,
}, null, 2));
