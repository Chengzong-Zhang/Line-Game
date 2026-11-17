import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  renameSync,
  unlinkSync,
  existsSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
mkdirSync(resolve("working/tmp/high-level-ai-20261117/arena"), {
  recursive: true,
});
const dir = mkdtempSync(
  join(
    resolve("working/tmp/high-level-ai-20261117/arena"),
    "lifeline-arena-fixture-",
  ),
);
const config = join(dir, "config.json"),
  run = join(dir, "run");
const spec = {
  schema: "lifeline-baseline-arena-v1",
  settings: {
    gridSize: 11,
    playerCount: 2,
    boardShape: "triangle",
    rulesVersion: "territory-v3",
    rootMode: "classic",
    deferTerritoryUpdates: true,
  },
  fixture: true,
  profiles: [
    { strategy: "greedy", timeLimitMs: 100 },
    { strategy: "minimax", depth: 2, timeLimitMs: 100 },
  ],
  timeoutMs: 100,
  maxPlies: 8,
};
writeFileSync(config, JSON.stringify(spec));
const deadline = Date.now() + 20000;
const remaining = () => {
  const ms = deadline - Date.now();
  assert.ok(ms > 0, "fixture exceeded its total time limit");
  return Math.min(ms, 15000);
};
const call = (...extra) =>
  spawnSync(
    process.execPath,
    [
      resolve("web/tools/run-ai-baseline-arena-20261117.mjs"),
      "--run-root",
      run,
      "--config",
      config,
      "--fixture",
      ...extra,
    ],
    { encoding: "utf8", timeout: remaining() },
  );
const read = (p) => JSON.parse(readFileSync(join(run, p), "utf8"));
let bad = spawnSync(
  process.execPath,
  [
    resolve("web/tools/run-ai-baseline-arena-20261117.mjs"),
    "--run-root",
    run,
    "--config",
    config,
  ],
  { encoding: "utf8", timeout: remaining() },
);
assert.equal(bad.status, 78, "fixture must require explicit flag");
writeFileSync(config, JSON.stringify({ ...spec, unexpected: true }));
bad = call();
assert.equal(bad.status, 78, "unknown config rejected");
writeFileSync(
  config,
  JSON.stringify({
    ...spec,
    profiles: [spec.profiles[0], { ...spec.profiles[1], depth: 99 }],
  }),
);
bad = call();
assert.equal(bad.status, 78, "invalid depth rejected");
const reordered = {
  ...spec,
  settings: Object.fromEntries(Object.entries(spec.settings).reverse()),
};
writeFileSync(config, JSON.stringify(reordered));
let p = call("--max-new-units", "1");
assert.equal(p.status, 75, p.stderr);
assert.equal(read("progress.json").progress_units, 1);
const initialCheckpoint = read("checkpoint.json");
const first = initialCheckpoint.games[0].actions[0];
const progressBytes = readFileSync(join(run, "progress.json"));
const summaryBytes = Buffer.from("preserved prior summary\n");
writeFileSync(join(run, "summary.json"), summaryBytes);
renameSync(join(run, "checkpoint.json"), join(run, "checkpoint.saved"));
p = call();
assert.equal(p.status, 78, "missing checkpoint after progress must fail");
assert.deepEqual(readFileSync(join(run, "progress.json")), progressBytes);
assert.deepEqual(readFileSync(join(run, "summary.json")), summaryBytes);
assert.equal(existsSync(join(run, "checkpoint.json")), false);
unlinkSync(join(run, "summary.json"));
unlinkSync(join(run, "progress.json"));
const sealed = (body) => ({
  ...body,
  integrity: createHash("sha256").update(JSON.stringify(body)).digest("hex"),
});
writeFileSync(
  join(run, "supervisor-state.json"),
  JSON.stringify(sealed({ progress_units: 1 })),
);
p = call();
assert.equal(
  p.status,
  78,
  "missing checkpoint with supervisor progress must fail",
);
assert.equal(existsSync(join(run, "checkpoint.json")), false);
unlinkSync(join(run, "supervisor-state.json"));
renameSync(join(run, "checkpoint.saved"), join(run, "checkpoint.json"));
writeFileSync(join(run, "progress.json"), progressBytes);
const initialBody = (({ integrity, ...body }) => body)(initialCheckpoint);
for (const status of [
  "timeout",
  "error",
  "identity-error",
  "no-result",
  "illegal",
]) {
  const forged = structuredClone(initialBody);
  const game = forged.games[0];
  const actor = game.actions[0].actor;
  game.result = {
    status,
    actor,
    returnedMs: 1,
    timeoutForfeit: status === "timeout",
    winner:
      status === "timeout" ? (actor === "BLACK" ? "WHITE" : "BLACK") : null,
  };
  forged.units++;
  writeFileSync(join(run, "checkpoint.json"), JSON.stringify(sealed(forged)));
  p = call();
  assert.equal(p.status, 78, `${status}: forged actor must fail`);
}
{
  const forged = structuredClone(initialBody);
  const actor = first.actor === "BLACK" ? "WHITE" : "BLACK";
  forged.games[0].result = {
    status: "timeout",
    actor,
    returnedMs: 1,
    timeoutForfeit: true,
    winner: actor,
  };
  forged.units++;
  writeFileSync(join(run, "checkpoint.json"), JSON.stringify(sealed(forged)));
  p = call();
  assert.equal(p.status, 78, "wrong timeout winner must fail");
}
{
  const valid = structuredClone(initialBody);
  const actor = first.actor === "BLACK" ? "WHITE" : "BLACK";
  valid.games[0].result = {
    status: "timeout",
    actor,
    returnedMs: spec.timeoutMs - 2,
    timeoutForfeit: true,
    winner: first.actor,
  };
  valid.units++;
  writeFileSync(join(run, "checkpoint.json"), JSON.stringify(sealed(valid)));
  p = call("--max-new-units", "0");
  assert.equal(p.status, 75, "timeout at tolerance boundary may resume");
  valid.games[0].result.returnedMs = 1;
  writeFileSync(join(run, "checkpoint.json"), JSON.stringify(sealed(valid)));
  p = call();
  assert.equal(p.status, 78, "clearly premature timeout must fail");
  valid.games[0].result = {
    status: "error", actor, returnedMs: 1, timeoutForfeit: false, winner: null,
  };
  writeFileSync(join(run, "checkpoint.json"), JSON.stringify(sealed(valid)));
  p = call("--max-new-units", "0");
  assert.equal(p.status, 75, "early worker error may resume");
}
writeFileSync(join(run, "checkpoint.json"), JSON.stringify(initialCheckpoint));
writeFileSync(join(run, "progress.json"), progressBytes);
p = call();
assert.equal(p.status, 0, p.stderr);
const done = read("checkpoint.json");
for (const action of done.games.flatMap((g) => g.actions)) {
  for (const key of [
    "preparationMs",
    "returnedMs",
    "workerMs",
    "validationMs",
    "executionMs",
    "postStateMs",
    "acceptedActionMs",
  ])
    assert.ok(
      Number.isFinite(action[key]) && action[key] >= 0,
      `missing ${key}`,
    );
  assert.equal(
    action.acceptedWithinResponseBudget,
    action.acceptedActionMs <= spec.timeoutMs,
  );
}
assert.deepEqual(done.games[0].actions[0], first);
assert.equal(done.games.length, 2);
assert.equal(read("progress.json").status, "COMPLETE");
{
  const forged = structuredClone((({ integrity, ...body }) => body)(done));
  forged.games[0].result = {
    status: "error",
    actor: "BLACK",
    returnedMs: 1,
    timeoutForfeit: false,
    winner: null,
  };
  writeFileSync(join(run, "checkpoint.json"), JSON.stringify(sealed(forged)));
  p = call();
  assert.equal(p.status, 78, "failure on terminal position must fail");
  writeFileSync(join(run, "checkpoint.json"), JSON.stringify(done));
}
p = call();
assert.equal(p.status, 0, p.stderr);
assert.deepEqual(read("checkpoint.json"), done);
writeFileSync(config, JSON.stringify({ ...spec, maxPlies: 9 }));
p = call();
assert.equal(p.status, 78, "config drift must stop");
writeFileSync(config, JSON.stringify(reordered));
writeFileSync(join(run, "checkpoint.json"), "{broken");
p = call();
assert.equal(p.status, 78, "corrupt evidence must stop");
// A failure recorded exactly at the truncation boundary is contradictory.
const maxConfig = join(dir, "max-config.json"),
  maxRun = join(dir, "max-run");
writeFileSync(maxConfig, JSON.stringify({ ...spec, maxPlies: 1 }));
const maxCall = (...extra) =>
  spawnSync(
    process.execPath,
    [
      resolve("web/tools/run-ai-baseline-arena-20261117.mjs"),
      "--run-root",
      maxRun,
      "--config",
      maxConfig,
      "--fixture",
      ...extra,
    ],
    { encoding: "utf8", timeout: remaining() },
  );
p = maxCall("--max-new-units", "1");
assert.equal(p.status, 75, p.stderr);
const maxCheckpoint = JSON.parse(
  readFileSync(join(maxRun, "checkpoint.json"), "utf8"),
);
const maxBody = (({ integrity, ...body }) => body)(maxCheckpoint);
const maxActor =
  maxBody.games[0].actions[0].actor === "BLACK" ? "WHITE" : "BLACK";
maxBody.games[0].result = {
  status: "error",
  actor: maxActor,
  returnedMs: 1,
  timeoutForfeit: false,
  winner: null,
};
maxBody.units++;
writeFileSync(join(maxRun, "checkpoint.json"), JSON.stringify(sealed(maxBody)));
p = maxCall();
assert.equal(p.status, 78, "failure at truncation boundary must fail");
console.log(
  JSON.stringify({
    status: "PASS",
    scope:
      "deterministic PASS fixture; incremental resume, idempotence, config drift and corruption refusal",
    dir,
  }),
);
