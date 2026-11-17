// Short independent fixtures only; no product training or game evaluation.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../web前端/GameEngine.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";
import { SOURCES } from "./defensive-training-data-v1.mjs";
import { loadDefensiveDataset } from "./train-defensive-policy-v1.mjs";
import { unseal } from "./neural-posttraining-data-v2.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const supervisor = resolve(root, "web/tools/supervise-three-player-job.mjs");
const campaign = resolve(root, "web/tools/defensive-data-campaign-v1.mjs");
const parent = resolve(root, "working/tmp");
await mkdir(parent, { recursive: true });
const base = await mkdtemp(resolve(parent, "defensive-campaign-fixture-"));
const sha = value => createHash("sha256").update(value).digest("hex");
const read = async path => JSON.parse(await readFile(path, "utf8"));
const sleep = ms => new Promise(done => setTimeout(done, ms));
const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { if (error.code === "ESRCH") return false; throw error; } };
const suiteDeadline = Date.now() + 55000;
async function run(path, extra = []) {
  const remaining = suiteDeadline - Date.now();
  assert.ok(remaining > 0, "Bounded campaign fixture suite timed out");
  const child = spawn(process.execPath, [supervisor, "--job", path, ...extra], { cwd: root, windowsHide: true });
  let output = "";
  child.stdout.on("data", chunk => { output += chunk; }); child.stderr.on("data", chunk => { output += chunk; });
  const timer = setTimeout(() => child.kill("SIGKILL"), Math.min(30000, remaining));
  try { return await new Promise((done, fail) => {
    child.once("error", fail); child.once("close", (code, signal) => done({ code, signal, output }));
  }); } finally { clearTimeout(timer); }
}
function position(gridSize, rulesVersion, moves = []) {
  const engine = new GameEngine({ gridSize, playerCount: 2, rulesVersion, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const point of moves) assert.equal(engine.playMove(point).success, true);
  return serializeEngineState(engine);
}
const moves = [[2, 0], [3, 1], [0, 1], [0, 4]];
const train = position(5, "territory-v3", moves), valid = position(5, "territory-v2", moves), wide = position(11, "territory-v3");
async function setup(name, rows, { fault = false, manifestGap = false, missingManifest = false,
  limits = {}, targets = { train: 1, validation: 1 } } = {}) {
  const runRoot = resolve(base, name);
  await mkdir(runRoot, { recursive: true });
  const input = resolve(runRoot, "input.json"), planPath = resolve(runRoot, "plan.json"), jobPath = resolve(runRoot, "job.json");
  await writeFile(input, JSON.stringify(rows));
  const deadline = Date.now() + 120000;
  const plan = { schema: "lifeline-defensive-campaign-plan-v1", scope: "fixture-small", input,
    supervisor_job: jobPath, deadline_epoch_ms: deadline,
    max_interrupted_retries: 2, limits: { maxNodes: 200, timeMs: 5000, maxVerificationNodes: 200,
      verificationTimeMs: 5000, ...limits }, targets };
  await writeFile(planPath, JSON.stringify(plan));
  const job = { schema: "lifeline-supervised-job-v1", run_root: runRoot, cwd: root,
    command: [process.execPath, campaign, "--plan", planPath, "--run-root", runRoot, "--test-only",
      ...(fault ? ["--fixture-interrupt-after-receipt"] : []),
      ...(manifestGap ? ["--fixture-interrupt-manifest-gap"] : []),
      ...(missingManifest ? ["--fixture-remove-committed-manifest"] : [])],
    identity_files: [campaign, planPath, input, ...SOURCES.map(path => resolve(root, path)),
      resolve(root, "web/tools/train-defensive-policy-v1.mjs"), resolve(root, "web/tools/supervise-ai-experiment-20261117.mjs"),
      resolve(root, "web/package.json"), process.execPath], max_wall_seconds: 90, absolute_deadline_epoch_ms: deadline,
    worker_wall_seconds: 60, max_restarts: 2, max_no_progress_exits: 2, poll_ms: 50, stop_grace_seconds: 0.2 };
  await writeFile(jobPath, JSON.stringify(job));
  return { runRoot, input, planPath, jobPath, deadline };
}

const complete = await setup("complete-after-miss", [
  { id: "train", split: "train", state: train }, { id: "miss", split: "validation", state: wide },
  { id: "validation", split: "validation", state: valid },
], { fault: true });
await writeFile(resolve(complete.runRoot, "PAUSE"), "");
assert.equal((await run(complete.jobPath)).code, 75);
const pauseState = await read(resolve(complete.runRoot, "supervisor-state.json"));
assert.equal(pauseState.status, "PAUSED");
const completed = await run(complete.jobPath, ["--resume"]);
assert.equal(completed.code, 0, completed.output);
const supervisorState = await read(resolve(complete.runRoot, "supervisor-state.json"));
const progress = await read(resolve(complete.runRoot, "progress.json"));
const checkpointBytes = await readFile(resolve(complete.runRoot, "campaign-checkpoint.json"));
const checkpoint = unseal(JSON.parse(checkpointBytes));
assert.equal(supervisorState.status, "COMPLETE");
assert.equal(supervisorState.deadline_epoch_ms, pauseState.deadline_epoch_ms);
assert.ok(supervisorState.attempts >= 2, "The hard-killed worker must be recovered");
assert.deepEqual(checkpoint.outcomes.map(row => row.kind), ["QUALIFIED", "NO_LABEL", "QUALIFIED"]);
assert.equal(progress.campaign_outcome, "TARGET_MET_DATASET_READY_NOT_TRAINED");
assert.deepEqual(progress.qualified_samples, { train: 1, validation: 1 });
assert.equal(progress.attempted_inputs, 3);
assert.equal(checkpoint.outcomes[0].attempts, 1, "Receipt adoption must not repeat the successful label");
assert.ok(checkpoint.outcomes.filter(row => row.kind === "QUALIFIED")
  .every(row => row.qualification.method === "frozen_producer_completed_source_bound_check"));
const interrupted = await read(resolve(complete.runRoot, "fixture-interruption.json"));
assert.equal(interrupted.receipt_sha256, checkpoint.outcomes[0].receipt_sha256);
const dataset = resolve(complete.runRoot, "dataset");
const loaded = await loadDefensiveDataset(dataset, { maxVerificationNodes: 200, verificationTimeMs: 5000 });
assert.equal(loaded.samples.length, 2);
assert.equal(loaded.manifest.campaign_provenance.schema, "lifeline-defensive-campaign-dataset-v1");
for (const row of checkpoint.outcomes.filter(item => item.kind === "QUALIFIED")) {
  const original = unseal(await read(resolve(complete.runRoot, "shards", String(row.index).padStart(6, "0"), "samples", `${row.id}.json`)));
  const repackaged = loaded.samples.find(sample => sample.id === row.id);
  assert.deepEqual(repackaged.label, original.label);
  assert.deepEqual(repackaged.sourceState, original.sourceState);
  assert.equal(repackaged.sourceStateHash, original.sourceStateHash);
  assert.notEqual(repackaged.identity, original.identity);
}
const qualifiedBytes = await readFile(resolve(complete.runRoot, "shards/000000/samples/train.json"));
const idempotent = await run(complete.jobPath, ["--resume"]);
assert.equal(idempotent.code, 0, idempotent.output);
assert.deepEqual(await readFile(resolve(complete.runRoot, "campaign-checkpoint.json")), checkpointBytes);
assert.deepEqual(await readFile(resolve(complete.runRoot, "shards/000000/samples/train.json")), qualifiedBytes);

const clean = await setup("clean-control", [
  { id: "train", split: "train", state: train }, { id: "miss", split: "validation", state: wide },
  { id: "validation", split: "validation", state: valid },
]);
const cleanResult = await run(clean.jobPath);
assert.equal(cleanResult.code, 0, cleanResult.output);
const cleanCheckpoint = unseal(await read(resolve(clean.runRoot, "campaign-checkpoint.json")));
assert.deepEqual(cleanCheckpoint.outcomes.map(row => row.kind), checkpoint.outcomes.map(row => row.kind));
const cleanDataset = await loadDefensiveDataset(resolve(clean.runRoot, "dataset"),
  { maxVerificationNodes: 200, verificationTimeMs: 5000 });
for (const recovered of loaded.samples) {
  const control = cleanDataset.samples.find(sample => sample.id === recovered.id);
  assert.ok(control);
  assert.equal(control.sourceStateHash, recovered.sourceStateHash);
  assert.deepEqual(control.label.moves, recovered.label.moves);
  const { elapsedMs: ignoredRecovered, ...recoveredSearch } = recovered.label.search;
  const { elapsedMs: ignoredControl, ...controlSearch } = control.label.search;
  assert.deepEqual(controlSearch, recoveredSearch);
}

const partial = await setup("partial", [{ id: "train", split: "train", state: train },
  { id: "miss", split: "validation", state: wide }]);
const partialResult = await run(partial.jobPath);
assert.equal(partialResult.code, 75, partialResult.output);
const partialProgress = await read(resolve(partial.runRoot, "progress.json"));
assert.equal(partialProgress.status, "STOPPED");
assert.equal(partialProgress.campaign_outcome, "PLAN_EXHAUSTED_PARTIAL");
assert.deepEqual(partialProgress.qualified_samples, { train: 1, validation: 0 });
await assert.rejects(readFile(resolve(partial.runRoot, "dataset/manifest.json")), { code: "ENOENT" });
const partialBytes = await readFile(resolve(partial.runRoot, "campaign-checkpoint.json"));
assert.equal((await run(partial.jobPath, ["--resume"])).code, 75);
assert.deepEqual(await readFile(resolve(partial.runRoot, "campaign-checkpoint.json")), partialBytes);

const manifestGap = await setup("manifest-progress-gap", [{ id: "train", split: "train", state: train },
  { id: "validation", split: "validation", state: valid }], { manifestGap: true });
const recoveredGap = await run(manifestGap.jobPath);
assert.equal(recoveredGap.code, 0, recoveredGap.output);
const gapCheckpoint = unseal(await read(resolve(manifestGap.runRoot, "campaign-checkpoint.json")));
const gapMarker = await read(resolve(manifestGap.runRoot, "fixture-manifest-gap.json"));
assert.equal(gapCheckpoint.outcomes[0].attempts, 2);
assert.equal(gapCheckpoint.outcomes[0].attempt_history[1].outcome, "PRODUCER_RECOVERY_EXIT_0");
assert.equal(gapCheckpoint.outcomes[0].qualification.producer_progress, "COMPLETE");
assert.equal(gapCheckpoint.outcomes[0].sample_sha256, gapMarker.sample_sha256);
assert.equal((await read(resolve(manifestGap.runRoot, "shards/000000/progress.json"))).status, "COMPLETE");

const missingManifest = await setup("missing-committed-manifest", [{ id: "train", split: "train", state: train },
  { id: "validation", split: "validation", state: valid }], { missingManifest: true });
const missingResult = await run(missingManifest.jobPath);
assert.equal(missingResult.code, 78, missingResult.output);
assert.equal((await read(resolve(missingManifest.runRoot, "supervisor-state.json"))).status, "FATAL");
const missingMarker = await read(resolve(missingManifest.runRoot, "fixture-missing-manifest.json"));
assert.equal(sha(await readFile(resolve(missingManifest.runRoot, "shards/000000/samples/train.json"))), missingMarker.sample_sha256);
await assert.rejects(readFile(resolve(missingManifest.runRoot, "dataset/manifest.json")), { code: "ENOENT" });

const unknown = await setup("verification-unknown", [{ id: "train", split: "train", state: train },
  { id: "validation", split: "validation", state: valid }], { limits: { maxVerificationNodes: 1 } });
const unknownResult = await run(unknown.jobPath);
assert.equal(unknownResult.code, 75, unknownResult.output);
const unknownCheckpoint = unseal(await read(resolve(unknown.runRoot, "campaign-checkpoint.json")));
assert.deepEqual(unknownCheckpoint.outcomes.map(row => row.kind), ["VERIFY_BUDGET_UNKNOWN", "VERIFY_BUDGET_UNKNOWN"]);
assert.ok(unknownCheckpoint.outcomes.every(row => row.attempts === 1));
await assert.rejects(readFile(resolve(unknown.runRoot, "dataset/manifest.json")), { code: "ENOENT" });

const duplicate = await setup("duplicate-splits", [{ id: "one", split: "train", state: train },
  { id: "two", split: "validation", state: Object.fromEntries(Object.entries(train).reverse()) }]);
assert.equal((await run(duplicate.jobPath)).code, 78);
assert.equal((await read(resolve(duplicate.runRoot, "supervisor-state.json"))).status, "FATAL");

const badDeadline = await setup("late-supervisor-deadline", [{ id: "train", split: "train", state: train },
  { id: "validation", split: "validation", state: valid }]);
const badDeadlineJob = await read(badDeadline.jobPath);
badDeadlineJob.absolute_deadline_epoch_ms = badDeadline.deadline + 1;
await writeFile(badDeadline.jobPath, JSON.stringify(badDeadlineJob));
assert.equal((await run(badDeadline.jobPath)).code, 78);
assert.equal((await read(resolve(badDeadline.runRoot, "supervisor-state.json"))).status, "FATAL");

const stopped = await setup("stop-before-work", [{ id: "train", split: "train", state: train },
  { id: "validation", split: "validation", state: valid }]);
await writeFile(resolve(stopped.runRoot, "STOP"), "");
assert.equal((await run(stopped.jobPath)).code, 75);
const stoppedState = await read(resolve(stopped.runRoot, "supervisor-state.json"));
assert.equal(stoppedState.status, "STOPPED");
assert.equal(stoppedState.attempts, 0);

// Corruption must stop, not regenerate a completed input or publish new data.
await writeFile(resolve(complete.runRoot, "shards/000000/samples/train.json"), "tampered");
const corrupt = await run(complete.jobPath, ["--resume"]);
assert.equal(corrupt.code, 78, corrupt.output);
assert.equal((await read(resolve(complete.runRoot, "supervisor-state.json"))).status, "FATAL");
for (const job of [complete, clean, partial, manifestGap, missingManifest, unknown, duplicate, badDeadline, stopped]) {
  const state = await read(resolve(job.runRoot, "supervisor-state.json"));
  for (let attempt = 1; attempt <= state.attempts; attempt++) {
    const exitPath = resolve(job.runRoot, `worker-${attempt}.exit.json`);
    let receipt;
    try { receipt = await read(exitPath); } catch (error) { if (error.code === "ENOENT") continue; throw error; }
    for (const pid of [receipt.host_pid, receipt.guardian_pid, receipt.worker_pid].filter(Boolean)) {
      for (let i = 0; i < 20 && alive(pid); i++) await sleep(25);
      assert.equal(alive(pid), false, `Process ${pid} survived the fixture`);
    }
  }
}
console.log(JSON.stringify({ status: "PASS", outcomes: checkpoint.outcomes.map(row => row.kind),
  completedSamples: loaded.samples.length, interruptedReceiptAdopted: true, cleanRecoveredParity: true, manifestProgressGapRecovered: true,
  missingCommittedManifest: "FATAL", exhaustedIsPartial: true,
  verificationBudget: "UNKNOWN_NOT_CORRUPT", duplicateSplit: "FATAL", lateDeadline: "FATAL", corruptSample: "FATAL",
  processesGone: true, fixtureRoot: base,
  sampleHash: sha(qualifiedBytes) }));
