import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

const base = resolve("working/tmp/high-level-ai-20261117/arena");
mkdirSync(base, { recursive: true });
const dir = mkdtempSync(join(base, "opening-fixture-"));
const configPath = join(dir, "config.json");
const run = join(dir, "run");
const arena = resolve("web/tools/run-ai-baseline-arena-20261117.mjs");
const openings = [
  { id: "a", actions: [
    { type: "move", actor: "BLACK", point: [1, 0] },
    { type: "move", actor: "WHITE", point: [9, 0] },
  ] },
  { id: "b", actions: [
    { type: "move", actor: "BLACK", point: [2, 0] },
    { type: "move", actor: "WHITE", point: [8, 0] },
  ] },
];
const spec = {
  schema: "lifeline-baseline-arena-v3-openings",
  fixture: true,
  openings,
  profiles: [
    { strategy: "greedy", timeLimitMs: 100 },
    { strategy: "minimax", depth: 2, timeLimitMs: 100 },
  ],
  timeoutMs: 100,
  maxPlies: 8,
  settings: {
    gridSize: 11, playerCount: 2, boardShape: "triangle",
    rulesVersion: "territory-v3", rootMode: "classic", deferTerritoryUpdates: true,
  },
};
writeFileSync(configPath, JSON.stringify(spec));
function invoke(runRoot, config, ...extra) {
  return spawnSync(process.execPath, [
    arena, "--run-root", runRoot, "--config", config, "--fixture", ...extra,
  ], { encoding: "utf8", timeout: 15000 });
}
function sealed(body) {
  delete body.integrity;
  body.integrity = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return body;
}
let result = invoke(run, configPath, "--max-new-units", "1");
assert.equal(result.status, 75, result.stderr);
const checkpointPath = join(run, "checkpoint.json");
const saved = readFileSync(checkpointPath, "utf8");
const checkpoint = JSON.parse(saved);
assert.equal(checkpoint.units, 1);
assert.equal(checkpoint.games[0].actions.length, 1);
assert.equal(checkpoint.games[0].opening.steps.length, 2);
const first = structuredClone(checkpoint.games[0].actions[0]);
const prefix = structuredClone(checkpoint.games[0].opening);
for (const change of [
  value => { value.games[0].opening.state.historyHashes = []; },
  value => { value.games[0].opening.stateHash = "wrong"; },
  value => { value.games[0].id = "wrong"; },
]) {
  const bad = structuredClone(checkpoint);
  change(bad);
  writeFileSync(checkpointPath, JSON.stringify(sealed(bad)));
  result = invoke(run, configPath);
  assert.equal(result.status, 78, "corrupted prefix must fail closed");
}
writeFileSync(checkpointPath, saved);
result = invoke(run, configPath);
assert.equal(result.status, 0, result.stderr);
const complete = JSON.parse(readFileSync(checkpointPath, "utf8"));
assert.deepEqual(complete.games.map(game => game.id), [
  "opening-a-seat-0", "opening-a-seat-1", "opening-b-seat-0", "opening-b-seat-1",
]);
assert.deepEqual(complete.games[0].actions[0], first);
assert.deepEqual(complete.games[0].opening, prefix);
assert.equal(complete.games[0].opening.stateHash, complete.games[1].opening.stateHash);
assert.equal(complete.games[2].opening.stateHash, complete.games[3].opening.stateHash);
assert.notEqual(complete.games[0].opening.stateHash, complete.games[2].opening.stateHash);
assert.ok(complete.games.every(game => game.result.status === "terminal" && game.actions.length === 2));

const invalidOpenings = [
  ["illegal", [{ id: "bad", actions: [{ type: "move", actor: "BLACK", point: [99, 99] }] }]],
  ["actor", [{ id: "bad", actions: [{ type: "move", actor: "WHITE", point: [1, 0] }] }]],
  ["terminal", [{ id: "bad", actions: [
    { type: "pass", actor: "BLACK", point: null },
    { type: "pass", actor: "WHITE", point: null },
  ] }]],
  ["duplicate", [openings[0], { ...openings[0], id: "another" }]],
];
for (const [name, badOpenings] of invalidOpenings) {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify({ ...spec, openings: badOpenings }));
  result = invoke(join(dir, name), path);
  assert.equal(result.status, 78, `${name} invalid prefix must reject: ${result.stderr}`);
}

// Explicit plan: three profiles, two openings, two opposite seat assignments.
const plan = [
  { id: "opening-a-black-2-white-1", openingId: "a", blackProfileIndex: 2, whiteProfileIndex: 1 },
  { id: "opening-a-black-1-white-2", openingId: "a", blackProfileIndex: 1, whiteProfileIndex: 2 },
  { id: "opening-b-black-0-white-1", openingId: "b", blackProfileIndex: 0, whiteProfileIndex: 1 },
  { id: "opening-b-black-1-white-0", openingId: "b", blackProfileIndex: 1, whiteProfileIndex: 0 },
];
const scheduled = {
  ...spec,
  profiles: [...spec.profiles, { strategy: "greedy", timeLimitMs: 100 }],
  schedule: plan,
};
const scheduledConfig = join(dir, "scheduled.json");
const scheduledRun = join(dir, "scheduled-run");
writeFileSync(scheduledConfig, JSON.stringify(scheduled));
result = invoke(scheduledRun, scheduledConfig, "--max-new-units", "1");
assert.equal(result.status, 75, result.stderr);
const planCheckpointPath = join(scheduledRun, "checkpoint.json");
const planSaved = readFileSync(planCheckpointPath, "utf8");
const firstPlan = JSON.parse(planSaved);
const forged = structuredClone(firstPlan);
forged.games[0].actions[0].profileIndex = 0;
writeFileSync(planCheckpointPath, JSON.stringify(sealed(forged)));
result = invoke(scheduledRun, scheduledConfig);
assert.equal(result.status, 78, "wrong scheduled seat must be rejected");
writeFileSync(planCheckpointPath, planSaved);
result = invoke(scheduledRun, scheduledConfig);
assert.equal(result.status, 0, result.stderr);
const planComplete = JSON.parse(readFileSync(planCheckpointPath, "utf8"));
assert.deepEqual(planComplete.games.map(game => game.id), plan.map(game => game.id));
assert.deepEqual(planComplete.games[0].actions[0], firstPlan.games[0].actions[0]);
for (const [index, game] of planComplete.games.entries()) {
  assert.deepEqual(game.actions.map(action => action.profileIndex), [
    plan[index].blackProfileIndex, plan[index].whiteProfileIndex,
  ]);
}
const verifier = resolve("web/tools/verify-ai-baseline-screening-20261118.mjs");
const verification = spawnSync(process.execPath, [
  verifier, "--config", scheduledConfig, "--checkpoint", planCheckpointPath,
], { encoding: "utf8", timeout: 15000 });
assert.equal(verification.status, 0, verification.stderr);
const missingSchedule = join(dir, "missing-schedule.json");
const { schedule: omitted, ...withoutSchedule } = scheduled;
writeFileSync(missingSchedule, JSON.stringify(withoutSchedule));
result = invoke(join(dir, "missing-schedule-run"), missingSchedule);
assert.equal(result.status, 78, "more than two profiles require an explicit schedule");
const invalidPlan = join(dir, "bad-schedule.json");
writeFileSync(invalidPlan, JSON.stringify({
  ...scheduled, schedule: [{ ...plan[0], id: "forged" }],
}));
result = invoke(join(dir, "bad-schedule-run"), invalidPlan);
assert.equal(result.status, 78, "bad schedule id must be rejected");
console.log(JSON.stringify({
  status: "PASS",
  scope: "deterministic PASS fixture; openings, schedule, verifier, resume and corruption refusal",
  dir,
  openingStates: complete.games.filter((_, index) => index % 2 === 0).map(game => ({
    id: game.opening.id,
    stateHash: game.opening.stateHash,
    historyHashes: game.opening.state.historyHashes,
  })),
}));
