import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

// Small integration/recovery fixture: real model load, real Worker and one move
// per seat. This is not a strength comparison or a long-run recovery gate.
const base = resolve("working/tmp/high-level-ai-20261117/arena");
mkdirSync(base, { recursive: true });
const dir = mkdtempSync(join(base, "neural-v2-"));
const configPath = resolve("web/tools/configs/ai-neural-arena-20261117-v2.json");
const config = JSON.parse(readFileSync(configPath, "utf8").replace(/^\uFEFF/, ""));
const run = join(dir, "run");
const invoke = (root, cfg, ...extra) => spawnSync(process.execPath,
  [resolve("web/tools/run-ai-baseline-arena-20261117.mjs"), "--run-root", root, "--config", cfg, ...extra],
  { encoding: "utf8", timeout: 60000 });
const first = invoke(run, configPath, "--max-new-units", "1");
assert.equal(first.status, 75, first.stderr);
const before = JSON.parse(readFileSync(join(run, "checkpoint.json"), "utf8"));
assert.equal(before.units, 1);
assert.equal(before.games.length, 1);
assert.equal(before.games[0].actions.length, 1);
const firstAction = before.games[0].actions[0];
const resumed = invoke(run, configPath);
assert.equal(resumed.status, 0, resumed.stderr);
const checkpoint = JSON.parse(readFileSync(join(run, "checkpoint.json"), "utf8"));
// Compare the full durable prefix, including timings and source evidence.
const summary = JSON.parse(readFileSync(join(run, "summary.json"), "utf8"));
assert.deepEqual(summary.games.map(g => g.result.status), ["truncated", "truncated"]);
assert.deepEqual(summary.games.map(g => g.actions), [1, 1]);
assert.equal(checkpoint.units, 4);
assert.deepEqual(checkpoint.games[0].actions[0], firstAction);
const serialized = JSON.stringify(checkpoint);
for (const id of config.profiles.map(p => p.modelId)) assert.ok(serialized.includes(id), id);
assert.ok(serialized.includes("modelSource"));
assert.ok(serialized.includes("assetSha256"));
// Re-sealed corruption must still be rejected by semantic replay checks.
const checkpointPath = join(run, "checkpoint.json");
for (const corrupt of [
  body => { body.games[0].actions[0].modelSource.fetched = []; },
  body => { body.games[0].actions[0].modelSource.selected.id = "other-model"; },
]) {
  const body = JSON.parse(JSON.stringify(checkpoint));
  delete body.integrity;
  corrupt(body);
  body.integrity = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  writeFileSync(checkpointPath, JSON.stringify(body));
  const rejected = invoke(run, configPath);
  assert.equal(rejected.status, 78, rejected.stderr);
  assert.match(rejected.stderr, /Corrupt neural action evidence/);
}
writeFileSync(checkpointPath, JSON.stringify(checkpoint));
const invalid = join(dir, "invalid.json");
writeFileSync(invalid, JSON.stringify({ ...config, profiles: [{ ...config.profiles[0], modelId: "missing-model" }, config.profiles[1]] }));
const bad = invoke(join(dir, "bad"), invalid);
assert.equal(bad.status, 78, bad.stderr);
assert.match(bad.stderr, /Missing or duplicate model ID/);
console.log("neural v2 real Worker / resume fixture passed; artifacts: " + dir);
