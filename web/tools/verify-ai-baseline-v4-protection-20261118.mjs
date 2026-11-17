import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import GameEngine from "../web前端/GameEngine.js";
import GameController from "../web前端/GameController.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";

const DUEL = "duel-first-unprotected-v1";
const baseSettings = {
  gridSize: 11, playerCount: 2, boardShape: "triangle",
  rulesVersion: "territory-v3", rootMode: "classic", deferTerritoryUpdates: true,
};
const controllerEngine = GameController.prototype._createEngine.call({}, baseSettings);
const duelEngine = new GameEngine({ ...baseSettings, protectionRule: DUEL });
const symmetricEngine = new GameEngine(baseSettings);
assert.equal(controllerEngine.protectionRule, DUEL);
assert.equal(symmetricEngine.protectionRule, "symmetric-v1");
assert.deepEqual(serializeEngineState(controllerEngine), serializeEngineState(duelEngine));
assert.equal(symmetricEngine._isInProtectionZone([1, 0], "WHITE"), true);
assert.equal(duelEngine._isInProtectionZone([1, 0], "WHITE"), false);
assert.equal(serializeEngineState(duelEngine).protectionRule, DUEL);

const root = resolve("working/tmp/high-level-ai-20261117/arena");
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, "v4-fixture-"));
const configPath = join(dir, "config.json");
const run = join(dir, "run");
const arena = resolve("web/tools/run-ai-baseline-arena-20261117.mjs");
const verifier = resolve("web/tools/verify-ai-baseline-screening-20261118.mjs");
const config = {
  schema: "lifeline-baseline-arena-v4-protection",
  fixture: true,
  settings: { ...baseSettings, protectionRule: DUEL },
  profiles: [
    { strategy: "greedy", timeLimitMs: 100 },
    { strategy: "minimax", depth: 2, timeLimitMs: 100 },
  ],
  timeoutMs: 100,
  maxPlies: 8,
  openings: [
    { id: "a", actions: [
      { type: "move", actor: "BLACK", point: [1, 0] },
      { type: "move", actor: "WHITE", point: [9, 0] },
    ] },
    { id: "b", actions: [
      { type: "move", actor: "BLACK", point: [2, 0] },
      { type: "move", actor: "WHITE", point: [8, 0] },
    ] },
  ],
  schedule: [
    { id: "opening-a-black-0-white-1", openingId: "a", blackProfileIndex: 0, whiteProfileIndex: 1 },
    { id: "opening-a-black-1-white-0", openingId: "a", blackProfileIndex: 1, whiteProfileIndex: 0 },
    { id: "opening-b-black-0-white-1", openingId: "b", blackProfileIndex: 0, whiteProfileIndex: 1 },
    { id: "opening-b-black-1-white-0", openingId: "b", blackProfileIndex: 1, whiteProfileIndex: 0 },
  ],
};
writeFileSync(configPath, JSON.stringify(config));
function invoke(runPath, confPath, ...extra) {
  return spawnSync(process.execPath, [
    arena, "--run-root", runPath, "--config", confPath, "--fixture", ...extra,
  ], { encoding: "utf8", timeout: 15000 });
}
function reseal(body) {
  delete body.integrity;
  body.integrity = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return body;
}
let result = invoke(run, configPath, "--max-new-units", "1");
assert.equal(result.status, 75, result.stderr);
const checkpointPath = join(run, "checkpoint.json");
const saved = readFileSync(checkpointPath, "utf8");
const initial = JSON.parse(saved);
assert.equal(initial.games[0].opening.state.protectionRule, DUEL);
const forged = structuredClone(initial);
forged.games[0].opening.state.protectionRule = "symmetric-v1";
writeFileSync(checkpointPath, JSON.stringify(reseal(forged)));
const rejectedReplay = spawnSync(process.execPath, [
  verifier, "--config", configPath, "--checkpoint", checkpointPath,
], { encoding: "utf8", timeout: 15000 });
assert.notEqual(rejectedReplay.status, 0, "verifier must reject a forged protection rule");
result = invoke(run, configPath);
assert.equal(result.status, 78, "altered protection in opening proof must fail");
writeFileSync(checkpointPath, saved);
result = invoke(run, configPath);
assert.equal(result.status, 0, result.stderr);
const completed = JSON.parse(readFileSync(checkpointPath, "utf8"));
assert.deepEqual(completed.games.map(game => game.id), config.schedule.map(item => item.id));
assert.deepEqual(completed.games[0].actions[0], initial.games[0].actions[0]);
assert.ok(completed.games.every(game => game.opening.state.protectionRule === DUEL));
for (const [index, game] of completed.games.entries()) {
  assert.deepEqual(game.actions.map(action => action.profileIndex), [
    config.schedule[index].blackProfileIndex, config.schedule[index].whiteProfileIndex,
  ]);
}
result = spawnSync(process.execPath, [
  verifier, "--config", configPath, "--checkpoint", checkpointPath,
], { encoding: "utf8", timeout: 15000 });
assert.equal(result.status, 0, result.stderr);

for (const [name, bad] of [
  ["missing", { ...config, settings: baseSettings }],
  ["wrong", { ...config, settings: { ...baseSettings, protectionRule: "symmetric-v1" } }],
  ["legacy-extra", { ...config, schema: "lifeline-baseline-arena-v3-openings" }],
]) {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(bad));
  result = invoke(join(dir, name), path);
  assert.equal(result.status, 78, `${name}: unexpected protection rule accepted`);
}
const originalConfig = JSON.parse(readFileSync(resolve("web/tools/configs/baseline-screening-20261118-v1.json"), "utf8"));
const draftConfig = JSON.parse(readFileSync(resolve("web/tools/configs/baseline-screening-v4-duel-draft-20261118.json"), "utf8"));
const { protectionRule, ...draftSettings } = draftConfig.settings;
assert.equal(protectionRule, DUEL);
assert.deepEqual(draftSettings, originalConfig.settings);
for (const field of ["profiles", "openings", "schedule", "timeoutMs", "maxPlies"]) {
  assert.deepEqual(draftConfig[field], originalConfig[field], `${field} drift`);
}
console.log(JSON.stringify({
  status: "PASS", dir, scope: "v4 product controller default, explicit protection, openings, schedule, resume and invalid rules; deterministic fixture only",
  openingHashes: completed.games.filter((_, index) => index % 2 === 0).map(game => ({
    id: game.opening.id, hash: game.opening.stateHash,
  })),
}));
