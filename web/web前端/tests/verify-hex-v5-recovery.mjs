import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cp, mkdir, readFile, readdir, stat, symlink, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checked, sha256 } from "../../tools/hex-v4-arena-lib.mjs";

// Deliberately truncated RECOVERY_TEST games. This checks durable execution,
// never playing strength, terminal acceptance, promotion or supervision.
const root = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const sourceCandidate = resolve(root, option("--candidate", "web/tools/configs/hex-search-v5-candidate.json"));
const sourceRoot = resolve(root, option("--source-root", "local_artifacts/hex-search-v5-20261021/sources"));
const base = resolve(root, `local_artifacts/hex-v5-recovery-${Date.now()}`);
const runner = resolve(root, "web/tools/evaluate-hex-v5.mjs");
const verifier = resolve(root, "web/tools/verify-hex-v5-arena.mjs");
const configPath = resolve(base, "config.json"), candidatePath = resolve(base, "candidate.json");
const config = {
  schema: "lifeline-hex-search-arena-v4", version: 1, stage: "RECOVERY_TEST",
  sizes: [5], counts: [4], starters: ["BLACK"], prefixesPerCell: 1, prefixMoves: 12,
  maxActions: 14, maxGameSeconds: 30, totalBudgetSeconds: 180, lineups: "paired",
  seedNamespace: "hex-v5/recovery/20261021",
};
const sourcePaths = [sourceCandidate, runner, verifier, fileURLToPath(import.meta.url),
  ...["hex-v4-arena-lib.mjs", "three-player-arena-lib.mjs", "neural-posttraining-data.mjs"].map((name) => resolve(root, "web/tools", name)),
  ...["GameEngine.js", "AIEngine.js", "HexPlayerAI.js", "HexSearchAI.js"].map((name) => resolve(sourceRoot, name)),
  resolve(root, "web/web前端/assets/research-ai/hex-player-policy-v1.json")];
const sourceHashes = Object.fromEntries(await Promise.all(sourcePaths.map(async (path) => [path, sha256(await readFile(path))])));
const checks = [], executions = [], live = new Set();
const beganAt = new Date().toISOString();
await mkdir(resolve(base, "executions"), { recursive: true });
await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
await writeFile(candidatePath, await readFile(sourceCandidate));
await writeFile(resolve(base, "input-hashes.json"), `${JSON.stringify(sourceHashes, null, 2)}\n`);
console.log(`Hex v5 recovery fixture: ${base}`);

const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const delay = (ms) => new Promise((done) => setTimeout(done, ms));
const arenaPath = (name) => resolve(base, "arenas", name);
const verifyPath = (name) => resolve(base, "verifiers", name);
const runnerArgs = (name, extra = []) => [runner, "--candidate", candidatePath, "--config", configPath, "--source-root", sourceRoot,
  "--run-root", arenaPath(name), "--max-seconds", "25", ...extra];
const verifierArgs = (name, extra = [], arena = arenaPath("clean")) => [verifier, "--run-root", arena,
  "--verify-root", verifyPath(name), "--max-seconds", "25", ...extra];
async function stableSources() {
  for (const [path, hash] of Object.entries(sourceHashes)) {
    assert.equal(sha256(await readFile(path)), hash, `Source changed during recovery test: ${path}`);
  }
}
async function launch(label, argv) {
  await stableSources();
  const executionId = `${String(executions.length + 1).padStart(2, "0")}-${label}`;
  const execution = { label, argv, startedAt: new Date().toISOString(), startedEpochMs: Date.now() };
  executions.push(execution);
  const child = spawn(process.execPath, argv, { cwd: root, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  const handle = { child, closed: false, stdout: "", stderr: "", timedOut: false };
  live.add(handle);
  child.stdout.on("data", (bytes) => { handle.stdout += bytes; });
  child.stderr.on("data", (bytes) => { handle.stderr += bytes; });
  child.on("error", (error) => { handle.stderr += `\n${error.stack ?? error}`; });
  // Every child is independently bounded, including failure-injection workers.
  const deadline = setTimeout(() => { handle.timedOut = true; child.kill("SIGKILL"); }, 30000);
  handle.finished = new Promise((done, reject) => child.once("close", async (code, signal) => {
    clearTimeout(deadline); handle.closed = true; live.delete(handle);
    Object.assign(execution, { code, signal, timedOut: handle.timedOut, endedAt: new Date().toISOString(), elapsedMs: Date.now() - execution.startedEpochMs });
    try {
      await Promise.all([
        writeFile(resolve(base, "executions", `${executionId}.stdout.log`), handle.stdout),
        writeFile(resolve(base, "executions", `${executionId}.stderr.log`), handle.stderr),
        writeFile(resolve(base, "executions", `${executionId}.json`), `${JSON.stringify(execution, null, 2)}\n`),
      ]);
      done({ ...execution, stdout: handle.stdout, stderr: handle.stderr });
    } catch (error) { reject(error); }
  }));
  return handle;
}
async function run(label, argv, expected) {
  const handle = await launch(label, argv), result = await handle.finished;
  assert.equal(result.timedOut, false, `${label}: child exceeded its 30 second bound`);
  assert.equal(result.code, expected, `${label}: ${result.stdout.slice(-3000)}\n${result.stderr.slice(-6000)}`);
  return result;
}
const runArena = (name, expected, extra = []) => run(`arena-${name}`, runnerArgs(name, extra), expected);
const runVerifier = (name, expected, extra = [], arena) => run(`verify-${name}`, verifierArgs(name, extra, arena), expected);
async function terminate(handle) {
  if (!handle.closed) handle.child.kill("SIGKILL");
  return handle.finished;
}
async function waitFor(handle, inspect, label, maximumMs = 12000) {
  const started = Date.now();
  while (Date.now() - started < maximumMs) {
    try { const value = await inspect(); if (value) return value; }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    assert.equal(handle.closed, false, `${label}: worker exited early: ${handle.stderr.slice(-3000)}`);
    await delay(50);
  }
  assert.fail(`${label}: durable progress was not observed within ${maximumMs} ms`);
}
async function games(name) {
  const directory = resolve(arenaPath(name), "games");
  return Promise.all((await readdir(directory)).filter((file) => file.endsWith(".json")).sort()
    .map((file) => json(resolve(directory, file))));
}
const semantic = ({ elapsedMs, runElapsedMs, candidateTimingsMs, integrity, identity, ...record }) => record;
async function snapshot(path) { return { bytes: await readFile(path), mtimeMs: (await stat(path)).mtimeMs }; }
async function unchanged(path, before) {
  assert.deepEqual(await readFile(path), before.bytes, `${path}: committed bytes changed`);
  assert.equal((await stat(path)).mtimeMs, before.mtimeMs, `${path}: completed unit was rewritten`);
}
async function snapshots(directory) {
  return Object.fromEntries(await Promise.all((await readdir(directory)).filter((file) => file.endsWith(".json"))
    .map(async (file) => [resolve(directory, file), await snapshot(resolve(directory, file))])));
}
async function allUnchanged(before) { for (const [path, saved] of Object.entries(before)) await unchanged(path, saved); }
const comparableReportKeys = ["identity", "verifiedGames", "plannedGames", "verifiedActions", "verifiedDecisions", "verifiedSearchActions",
  "terminalGames", "truncatedGames", "promotionPass", "summaryFieldsVerified", "gameHashesSha256"];
function compareReport(actual, clean) {
  for (const key of comparableReportKeys) assert.deepEqual(actual[key], clean[key], `resumed verification ${key}`);
}

async function main() {
  await runArena("clean", 0);
  const cleanGames = await games("clean");
  assert.equal(cleanGames.length, 3);
  assert.ok(cleanGames.every((game) => !game.terminal && game.truncationReason === "ACTION_LIMIT"
    && game.actions.length === 14 && game.prefixLength === 12), "Fixture must stay deliberately truncated");
  assert.equal((await json(resolve(arenaPath("clean"), "summary.json"))).promotionPass, false);
  checks.push("three-deliberately-truncated-recovery-games");

  for (const [name, fault, exit] of [["action", "after-action", 91], ["partial", "before-game-commit", 92], ["committed", "after-game-commit", 93]]) {
    await runArena(name, exit, ["--fault", fault]);
    const committed = await snapshots(resolve(arenaPath(name), "games"));
    if (name === "committed") assert.equal(Object.keys(committed).length, 1);
    if (name === "action") assert.equal((await json(resolve(arenaPath(name), "active-game.json"))).actions.length, 13);
    const durableActive = await json(resolve(arenaPath(name), "active-game.json"));
    const durableGames = await games(name);
    const durableBudget = Math.max(durableActive.runElapsedMs, ...durableGames.map(game => game.runElapsedMs));
    await runArena(name, 75, ["--max-new-games", "0"]);
    assert.ok((await json(resolve(arenaPath(name), "checkpoint.json"))).elapsedMs >= durableBudget,
      "resume must adopt active and orphan-committed budgets before computing any new action");
    await runArena(name, 0);
    assert.deepEqual((await games(name)).map(semantic), cleanGames.map(semantic));
    await allUnchanged(committed);
    if (name === "partial") {
      const interrupted = await readdir(resolve(arenaPath(name), "interrupted"));
      assert.equal(interrupted.length, 1);
      assert.equal(await readFile(resolve(arenaPath(name), "interrupted", interrupted[0]), "utf8"), '{"partial":');
    }
  }
  checks.push("action-before-commit-and-after-commit-resume", "completed-game-bytes-and-mtime-preserved", "partial-game-write-isolated",
    "active-and-orphan-game-budget-adopted-before-new-work");

  await runArena("write-failure", 1, ["--fault", "active-write-failure"]);
  const failedActive = await json(resolve(arenaPath("write-failure"), "active-game.json"));
  const failedProgress = await json(resolve(arenaPath("write-failure"), "progress.json"));
  const failedCheckpoint = await json(resolve(arenaPath("write-failure"), "checkpoint.json"));
  assert.equal(failedProgress.status, "FAILED");
  assert.equal(failedActive.actions.length, config.prefixMoves);
  assert.equal(failedProgress.progress_units, failedActive.actions.length,
    "a failed action write must not publish non-durable progress");
  assert.equal(failedCheckpoint.currentActions, failedActive.actions.length);
  await runArena("write-failure", 0);
  assert.deepEqual((await games("write-failure")).map(semantic), cleanGames.map(semantic));
  checks.push("failed-action-write-reports-only-durable-progress-and-resumes");

  await runArena("controls", 75, ["--max-new-games", "0"]);
  await writeFile(resolve(arenaPath("controls"), "PAUSE"), "recovery fixture");
  await runArena("controls", 75);
  assert.equal((await json(resolve(arenaPath("controls"), "progress.json"))).status, "PAUSED");
  await writeFile(resolve(arenaPath("controls"), "STOP"), "recovery fixture");
  await runArena("controls", 75);
  assert.equal((await json(resolve(arenaPath("controls"), "progress.json"))).status, "STOPPED");
  assert.equal((await games("controls")).length, 0);
  checks.push("arena-pause-stop-without-new-games");

  const killed = await launch("arena-real-kill", runnerArgs("killed", ["--test-hold-ms", "500", "--test-action-hold-ms", "250"]));
  try {
    await waitFor(killed, async () => (await json(resolve(arenaPath("killed"), "progress.json"))).status === "RUNNING", "arena started");
    assert.match((await runArena("killed", 75)).stderr, /DUPLICATE_WORKER/);
    const alias = resolve(base, "killed-arena-alias");
    await symlink(arenaPath("killed"), alias, process.platform === "win32" ? "junction" : "dir");
    const aliasArgs = runnerArgs("killed");
    aliasArgs[aliasArgs.indexOf("--run-root") + 1] = alias;
    assert.match((await run("arena-duplicate-realpath-alias", aliasArgs, 75)).stderr, /DUPLICATE_WORKER/);
    const active = await waitFor(killed, async () => {
      const record = await json(resolve(arenaPath("killed"), "active-game.json"));
      return record.actions.length === 13 && record;
    }, "arena committed in-flight action");
    const savedBudget = active.runElapsedMs;
    assert.ok(Number.isFinite(savedBudget) && savedBudget >= active.elapsedMs);
    const boundaryCheckpoint = await json(resolve(arenaPath("killed"), "checkpoint.json"));
    assert.ok(boundaryCheckpoint.elapsedMs < savedBudget, "per-action budget must be durable even while boundary checkpoint lags");
    const result = await terminate(killed);
    assert.notEqual(result.code, 0);
    assert.equal((await json(resolve(arenaPath("killed"), "active-game.json"))).actions.length, active.actions.length);
    await runArena("killed", 0);
    assert.ok((await json(resolve(arenaPath("killed"), "checkpoint.json"))).elapsedMs >= savedBudget, "resume must not roll back durable cumulative elapsed time");
    assert.deepEqual((await games("killed")).map(semantic), cleanGames.map(semantic));
  } finally { await terminate(killed); }
  checks.push("actual-worker-kill-after-durable-action", "duplicate-arena-worker-and-realpath-alias-excluded", "durable-cumulative-budget-restored-from-action-record");

  for (const target of ["identity", "candidate", "source"]) {
    const name = `corrupt-${target}`;
    await cp(arenaPath("clean"), arenaPath(name), { recursive: true });
    const committed = await snapshots(resolve(arenaPath(name), "games"));
    const path = target === "identity" ? resolve(arenaPath(name), "identity.json")
      : target === "candidate" ? resolve(arenaPath(name), "candidate.json") : resolve(arenaPath(name), "sources", "HexSearchAI.js");
    if (target === "identity") {
      const value = await json(path); value.configSha256 = "0".repeat(64);
      await writeFile(path, JSON.stringify(checked(value)));
    } else await writeFile(path, `${await readFile(path, "utf8")} `);
    const corrupted = await snapshot(path);
    assert.match((await runArena(name, 78)).stderr, /IDENTITY_MISMATCH|SOURCE_MISMATCH/);
    await unchanged(path, corrupted); await allUnchanged(committed);
  }
  checks.push("identity-candidate-and-source-corruption-rejected-without-rewrite");

  await runArena("active-template", 91, ["--fault", "after-action"]);
  for (const target of ["null-actions", "null-tail", "wrong-identity", "negative-budget", "null-budget", "budget-below-compute"]) {
    const name = `corrupt-active-${target}`;
    await cp(arenaPath("active-template"), arenaPath(name), { recursive: true });
    const activePath = resolve(arenaPath(name), "active-game.json");
    const checkpointPath = resolve(arenaPath(name), "checkpoint.json");
    const value = await json(activePath);
    if (target === "null-actions") value.actions = null;
    else if (target === "null-tail") value.actions.push(null);
    else if (target === "negative-budget") value.runElapsedMs = -1;
    else if (target === "null-budget") value.runElapsedMs = null;
    else if (target === "budget-below-compute") value.runElapsedMs = value.elapsedMs - 1;
    else value.identity = "0".repeat(64);
    await writeFile(activePath, JSON.stringify(checked(value)));
    const activeBefore = await snapshot(activePath), checkpointBefore = await snapshot(checkpointPath);
    assert.match((await runArena(name, 78)).stderr, /CORRUPT active game/);
    await unchanged(activePath, activeBefore);
    await unchanged(checkpointPath, checkpointBefore);
  }
  checks.push("resealed-null-active-actions-null-tail-and-wrong-identity-rejected-without-checkpoint-rewrite", "invalid-negative-and-undercharged-active-budget-rejected");

  await runVerifier("clean", 0);
  const cleanVerification = await json(resolve(verifyPath("clean"), "verification.json"));
  assert.equal(cleanVerification.verifiedGames, 3);
  assert.equal(cleanVerification.verifiedActions, 42);
  assert.equal(cleanVerification.verifiedDecisions, 6);
  assert.equal(cleanVerification.terminalGames, 0);
  assert.equal(cleanVerification.truncatedGames, 3);
  assert.equal(cleanVerification.promotionPass, false);
  checks.push("independent-replay-all-42-actions-and-six-policy-decisions");

  await runVerifier("orphan", 91, ["--fault", "after-proof"]);
  const orphanProofs = await snapshots(resolve(verifyPath("orphan"), "verified-games"));
  assert.equal(Object.keys(orphanProofs).length, 1);
  await runVerifier("orphan", 0); await allUnchanged(orphanProofs);
  const adopted = await json(resolve(verifyPath("orphan"), "verification.json"));
  compareReport(adopted, cleanVerification);
  assert.equal(adopted.restoredGames, 1); assert.equal(adopted.freshGames, 2);
  checks.push("orphan-proof-adopted-without-reverification");

  const verifying = await launch("verify-real-kill", verifierArgs("killed", ["--test-progress-hold-ms", "250", "--test-action-hold-ms", "250"]));
  try {
    await waitFor(verifying, async () => (await json(resolve(verifyPath("killed"), "progress.json"))).status === "RUNNING", "verifier started");
    assert.match((await runVerifier("killed", 78)).stderr, /EADDRINUSE|address already in use/i);
    const active = await waitFor(verifying, async () => {
      const proofFiles = await readdir(resolve(verifyPath("killed"), "verified-games"));
      const record = await json(resolve(verifyPath("killed"), "active-proof.json"));
      return proofFiles.some(file => file.endsWith(".json")) && record.nextAction === 13 && record;
    }, "verifier durable proof and in-flight action", 22000);
    await terminate(verifying);
    const saved = await snapshots(resolve(verifyPath("killed"), "verified-games"));
    assert.ok(Object.keys(saved).length >= 1);
    const interrupted = await json(resolve(verifyPath("killed"), "active-proof.json"));
    assert.equal(interrupted.unitId, active.unitId);
    assert.equal(interrupted.nextAction, 13);
    await runVerifier("killed", 94, ["--fault", "after-verify-action"]);
    const resumed = await json(resolve(verifyPath("killed"), "active-proof.json"));
    assert.equal(resumed.unitId, active.unitId);
    assert.equal(resumed.nextAction, 14, "next-action checkpoint must advance, not restart at action zero");
    await allUnchanged(saved);
    await runVerifier("killed", 0); await allUnchanged(saved);
    const complete = await json(resolve(verifyPath("killed"), "verification.json"));
    compareReport(complete, cleanVerification);
    assert.ok(complete.restoredGames >= 1);
    assert.equal(complete.restoredGames + complete.freshGames, 3);
  } finally { await terminate(verifying); }
  checks.push("verifier-real-kill-and-next-action-resume", "completed-proof-bytes-and-mtime-preserved", "duplicate-verifier-excluded");

  await mkdir(verifyPath("controls"), { recursive: true });
  await writeFile(resolve(verifyPath("controls"), "PAUSE"), "recovery fixture");
  await runVerifier("controls", 75);
  assert.equal((await json(resolve(verifyPath("controls"), "progress.json"))).status, "PAUSED");
  await writeFile(resolve(verifyPath("controls"), "STOP"), "recovery fixture");
  await runVerifier("controls", 75);
  assert.equal((await json(resolve(verifyPath("controls"), "progress.json"))).status, "STOPPED");
  checks.push("verifier-pause-stop");

  const proofsBeforePartial = await snapshots(resolve(verifyPath("orphan"), "verified-games"));
  await writeFile(resolve(verifyPath("orphan"), "verified-games", "incomplete.json.tmp-fixture"), '{"partial":');
  await runVerifier("orphan", 0); await allUnchanged(proofsBeforePartial);
  const partials = await readdir(resolve(verifyPath("orphan"), "interrupted"));
  assert.equal(partials.length, 1);
  assert.equal(await readFile(resolve(verifyPath("orphan"), "interrupted", partials[0]), "utf8"), '{"partial":');
  await cp(verifyPath("orphan"), verifyPath("corrupt-proof"), { recursive: true });
  const proofName = (await readdir(resolve(verifyPath("corrupt-proof"), "verified-games"))).find((name) => name.endsWith(".json"));
  const forgedPath = resolve(verifyPath("corrupt-proof"), "verified-games", proofName);
  const forged = await json(forgedPath); forged.gameSha256 = "0".repeat(64);
  await writeFile(forgedPath, JSON.stringify(checked(forged)));
  const corrupted = await snapshot(forgedPath);
  assert.match((await runVerifier("corrupt-proof", 78)).stderr, /CORRUPT previously verified game/);
  await unchanged(forgedPath, corrupted);
  checks.push("partial-proof-write-isolated", "semantically-forged-proof-rejected");

  for (const target of ["game", "proof"]) {
    const name = `live-mutation-${target}`, arena = arenaPath(name);
    await cp(arenaPath("clean"), arena, { recursive: true });
    const worker = await launch(`verify-${name}`, verifierArgs(name, ["--test-progress-hold-ms", "1000"], arena));
    try {
      const unitId = await waitFor(worker, async () => {
        const state = await json(resolve(verifyPath(name), "progress.json"));
        return state.progress_units >= 1 && state.last_verified_game;
      }, `live ${target} mutation window`);
      const path = target === "game" ? resolve(arena, "games", `${unitId}.json`)
        : resolve(verifyPath(name), "verified-games", `${unitId}.json`);
      await writeFile(path, `${await readFile(path, "utf8")} `);
      const result = await worker.finished;
      assert.equal(result.timedOut, false);
      assert.equal(result.code, 78, result.stderr);
      assert.match(result.stderr, target === "game" ? /GAME_MISMATCH finish/ : /PROOF_MISMATCH finish/);
    } finally { await terminate(worker); }
  }
  checks.push("post-verification-game-and-proof-mutation-rejected");
  await stableSources();
}

let failure;
try { await main(); }
catch (error) { failure = error; }
finally { await Promise.allSettled([...live].map(terminate)); }
const receipt = {
  status: failure ? "FAIL_HEX_V5_RECOVERY" : "PASS_HEX_V5_RECOVERY", fixture: base,
  beganAt, endedAt: new Date().toISOString(), plannedGames: 3, deliberatelyTruncated: true,
  limits: { childWallSeconds: 30, childExecutionSeconds: 25, arenaTotalBudgetSeconds: 180 },
  checks, executions,
  sourceHashes: Object.fromEntries(Object.entries(sourceHashes).map(([path, hash]) => [relative(root, path).replaceAll("\\", "/"), hash])),
  scope: "Direct bounded child processes and recovery fixtures only; no supervisor, natural-terminal, playing-strength, browser, deployment or promotion claim.",
  ...(failure ? { error: failure.stack ?? String(failure) } : {}),
};
await writeFile(resolve(base, "receipt.json"), `${JSON.stringify(receipt, null, 2)}\n`);
console.log(JSON.stringify({ status: receipt.status, fixture: base, checks: checks.length, executions: executions.length }));
if (failure) { console.error(failure.stack ?? failure); process.exitCode = 1; }
