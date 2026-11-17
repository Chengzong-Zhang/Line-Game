// Windows-only, bounded in-flight control fixtures. No fitting or product data.
// The g11 state previously produced no label; no completed product sample is reused.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { GameEngine } from "../web前端/GameEngine.js";
import { serializeEngineState } from "../web前端/AIStateProtocol.js";
import { SOURCES } from "./defensive-training-data-v1.mjs";
import { unseal } from "./neural-posttraining-data-v2.mjs";

assert.equal(process.platform, "win32", "These fixtures require the real Windows Job Object guardian");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const supervisor = resolve(root, "web/tools/supervise-three-player-job.mjs");
const campaign = resolve(root, "web/tools/defensive-data-campaign-v1.mjs");
const powershell = resolve(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
const originalInput = resolve(root, "working/tmp/high-level-ai-20261117/teacher-product-calibration/qualified-data-LhaJfI/input.json");
const sourcePaths = [campaign, resolve(root, "web/tools/defensive-training-data-v1.mjs"),
  resolve(root, "web/web前端/DefensiveTrainingTeacher.js"), supervisor,
  resolve(root, "web/tools/windows-job-guardian-20261117.ps1"), resolve(root, "web/tools/train-defensive-policy-v1.mjs"),
  ...SOURCES.map(path => resolve(root, path)), process.execPath];
const sha = value => createHash("sha256").update(value).digest("hex");
const read = async path => JSON.parse(await readFile(path, "utf8"));
const sleep = ms => new Promise(done => setTimeout(done, ms));
const exists = async path => { try { await readFile(path); return true; } catch (e) { if (e.code === "ENOENT") return false; throw e; } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { if (e.code === "ESRCH") return false; throw e; } };
const execFileAsync = promisify(execFile);
const startMs = Date.now(), suiteDeadline = startMs + 115000;
const active = new Set();
const suiteWatchdog = setTimeout(() => {
  for (const handle of active) if (handle.child.exitCode === null && handle.child.signalCode === null) handle.child.kill("SIGTERM");
}, Math.max(1, suiteDeadline - Date.now()));
suiteWatchdog.unref();
const sourceHashes = Object.fromEntries(await Promise.all([...new Set(sourcePaths)].map(async path => [path, sha(await readFile(path))])));
assert.equal(sourceHashes[campaign], "a7d0a3441893e887fe8f754d0e59139ff00fefd543722f27730022ef3ace15e7");
assert.equal(sourceHashes[resolve(root, "web/tools/defensive-training-data-v1.mjs")], "97a7c8f5ed82002135e32ee152c48459d6a401be8ba707e8d8eb638431b33e4b");
assert.equal(sourceHashes[resolve(root, "web/web前端/DefensiveTrainingTeacher.js")], "c86e350ab406bf6f759e1b15f8fed398dbe31de8d58791556ede0e8f430d1b16");
assert.equal(sourceHashes[supervisor], "b786735c9b8e4d87900116fe17f75f18b8e946c3aaaa0233576b9e2ae65452b6");
const originalBytes = await readFile(originalInput);
assert.equal(sha(originalBytes), "1548987851b3ad4fc9992c9c5194b5711e8a39397868e05cf024e06f31a6756b");
const original = JSON.parse(originalBytes), g11 = original.find(row => row.id === "validation-left-diagonal")?.state;
const oldRoot = dirname(originalInput), oldCheckpointBytes = await readFile(resolve(oldRoot, "checkpoint.json"));
const oldCheckpoint = unseal(JSON.parse(oldCheckpointBytes));
assert.equal(oldCheckpoint.units, 1);
assert.equal(oldCheckpoint.completed[0].id, "train-left-root");
assert.ok(oldCheckpoint.completed.every(row => row.id !== "validation-left-diagonal"));
const oldCompletedSample = resolve(oldRoot, oldCheckpoint.completed[0].path);
assert.equal(sha(await readFile(oldCompletedSample)), oldCheckpoint.completed[0].sha256);
assert.ok(g11 && g11.gridSize === 11 && g11.playerCount === 2 && g11.gameOver === false
  && g11.boardShape === "triangle" && g11.rulesVersion === "territory-v3"
  && g11.protectionRule === "duel-first-unprotected-v1" && g11.rootMode === "classic");
const g11Hash = sha(JSON.stringify(g11));
assert.equal(g11Hash, "7fe7c4da009a974d4d2adc9091a8c2d5a089aef125d1c55dedc5862a40bc2f9a");
const smallEngine = new GameEngine({ gridSize: 5, playerCount: 2, rulesVersion: "territory-v3", deferTerritoryUpdates: true });
smallEngine._isReplayingBatch = true;
for (const point of [[2, 0], [3, 1], [0, 1], [0, 4]]) assert.equal(smallEngine.playMove(point).success, true);
const small = serializeEngineState(smallEngine);
const parent = resolve(root, "working/tmp");
await mkdir(parent, { recursive: true });
const base = await mkdtemp(resolve(parent, "defensive-campaign-inflight-"));
console.log(JSON.stringify({ status: "STARTED", fixture_root: base }));

async function setup(name, completedFirst, deadlineAfterMs) {
  const runRoot = resolve(base, name);
  await mkdir(runRoot, { recursive: true });
  const input = resolve(runRoot, "input.json"), planPath = resolve(runRoot, "plan.json"), jobPath = resolve(runRoot, "job.json");
  const rows = completedFirst
    ? [{ id: "completed-small", split: "train", state: small }, { id: "active-g11", split: "validation", state: g11 }]
    : [{ id: "active-g11", split: "train", state: g11 }, { id: "unused-small", split: "validation", state: small }];
  await writeFile(input, JSON.stringify(rows));
  const deadline = Date.now() + deadlineAfterMs;
  const plan = { schema: "lifeline-defensive-campaign-plan-v1", scope: "fixture-small", input, supervisor_job: jobPath,
    deadline_epoch_ms: deadline, max_interrupted_retries: 2,
    limits: { maxNodes: 5000000, timeMs: 60000, maxVerificationNodes: 5000000, verificationTimeMs: 60000 },
    targets: { train: 1, validation: 1 } };
  await writeFile(planPath, JSON.stringify(plan));
  const job = { schema: "lifeline-supervised-job-v1", run_root: runRoot, cwd: root,
    command: [process.execPath, campaign, "--plan", planPath, "--run-root", runRoot, "--test-only"],
    identity_files: [campaign, planPath, input, ...SOURCES.map(path => resolve(root, path)),
      resolve(root, "web/tools/train-defensive-policy-v1.mjs"), resolve(root, "web/tools/supervise-ai-experiment-20261117.mjs"),
      resolve(root, "web/package.json"), process.execPath], max_wall_seconds: 90, absolute_deadline_epoch_ms: deadline,
    worker_wall_seconds: 75, max_restarts: 2, max_no_progress_exits: 2, poll_ms: 50, stop_grace_seconds: 0.25 };
  await writeFile(jobPath, JSON.stringify(job));
  return { name, runRoot, input, planPath, jobPath, deadline, job, activeIndex: completedFirst ? 1 : 0 };
}

function start(job, resume = false) {
  assert.ok(Date.now() < suiteDeadline, "Suite exceeded its 115-second bound");
  const child = spawn(process.execPath, [supervisor, "--job", job.jobPath, ...(resume ? ["--resume"] : [])],
    { cwd: root, windowsHide: true });
  let output = "";
  child.stdout.on("data", chunk => { output += chunk; }); child.stderr.on("data", chunk => { output += chunk; });
  const handle = { child, job, output: () => output, close: null };
  handle.close = new Promise((done, fail) => {
    child.once("error", fail); child.once("close", (code, signal) => { active.delete(handle); done({ code, signal, output }); });
  });
  active.add(handle);
  return handle;
}
async function waitUntil(fn, label, ms = 12000) {
  const end = Math.min(Date.now() + ms, suiteDeadline);
  while (Date.now() < end) {
    try { const result = await fn(); if (result) return result; } catch (error) { if (error.code !== "ENOENT") throw error; }
    await sleep(50);
  }
  throw new Error(`Timed out waiting for ${label}`);
}
async function waitClose(handle, ms = 8000) {
  const timeout = Math.min(ms, Math.max(1, suiteDeadline - Date.now()));
  let timer;
  try { return await Promise.race([handle.close, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Supervisor did not stop")), timeout); })]); }
  finally { clearTimeout(timer); }
}
async function cpuAndCommand(pid) {
  assert.ok(Number.isSafeInteger(pid) && pid > 0);
  const script = `$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); `
    + `$p=Get-Process -Id ${pid}; $w=Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}'; `
    + `$a=$p.TotalProcessorTime.TotalMilliseconds; $ca=$p.StartTime.ToUniversalTime().ToFileTimeUtc().ToString(); `
    + `Start-Sleep -Milliseconds 1000; $p.Refresh(); $b=$p.TotalProcessorTime.TotalMilliseconds; `
    + `$cb=$p.StartTime.ToUniversalTime().ToFileTimeUtc().ToString(); `
    + `[pscustomobject]@{pid=${pid};creation_before=$ca;creation_after=$cb;cpu_before_ms=$a;cpu_after_ms=$b;command=$w.CommandLine} | ConvertTo-Json -Compress`;
  const { stdout } = await execFileAsync(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
    Buffer.from(script, "utf16le").toString("base64")], { windowsHide: true, timeout: 6000, encoding: "utf8" });
  const result = JSON.parse(stdout.trim());
  assert.match(result.creation_before, /^[0-9]+$/);
  assert.equal(result.creation_before, result.creation_after, "Worker PID was reused during CPU observation");
  assert.ok(result.cpu_after_ms - result.cpu_before_ms >= 100, "Expected actual worker CPU growth");
  assert.ok(typeof result.command === "string" && result.command.toLowerCase().includes(campaign.toLowerCase()));
  return result;
}
async function producerLeaseOpen(shard) {
  const port = 40000 + parseInt(sha(resolve(shard).toLowerCase()).slice(0, 8), 16) % 20000;
  return await new Promise(done => {
    const socket = createConnection({ host: "127.0.0.1", port });
    let settled = false;
    const finish = result => { if (!settled) { settled = true; socket.destroy(); done(result); } };
    socket.setTimeout(500, () => finish(false));
    socket.once("connect", () => finish(true)); socket.once("error", () => finish(false));
  });
}
async function activeSearch(job, handle, expectedAttempt, expectedStarts) {
  const index = job.activeIndex, shard = resolve(job.runRoot, "shards", String(index).padStart(6, "0"));
  const sample = resolve(shard, "samples/active-g11.json");
  const snapshot = async () => {
    if (handle.child.exitCode !== null || handle.child.signalCode !== null) throw new Error(`Supervisor exited before in-flight proof: ${handle.output()}`);
    const state = unseal(await read(resolve(job.runRoot, "supervisor-state.json")));
    const cp = unseal(await read(resolve(job.runRoot, "campaign-checkpoint.json")));
    const progress = await read(resolve(job.runRoot, "progress.json"));
    if (state.active_attempt !== expectedAttempt || !state.worker_pid || cp.active?.index !== index
      || cp.active.starts !== expectedStarts || cp.outcomes.length !== index || progress.progress_units !== index
      || !await exists(resolve(shard, "input.json")) || !await producerLeaseOpen(shard)) return null;
    const launch = await read(resolve(job.runRoot, `worker-${expectedAttempt}.launch.json`));
    if (launch.worker_pid !== state.worker_pid || launch.identity !== state.identity) return null;
    const rows = await read(resolve(shard, "input.json"));
    assert.equal(rows.length, 1); assert.equal(rows[0].id, "active-g11");
    assert.equal(sha(JSON.stringify(rows[0].state)), g11Hash);
    assert.equal(await exists(sample), false);
    assert.equal(await exists(resolve(shard, "incomplete-search.json")), false);
    return { state, cp, progress, launch };
  };
  const before = await waitUntil(snapshot, `${job.name} g11 producer start`);
  const cpu = await cpuAndCommand(before.state.worker_pid);
  assert.ok(cpu.command.toLowerCase().includes(job.planPath.toLowerCase()));
  assert.ok(cpu.command.toLowerCase().includes(job.runRoot.toLowerCase()));
  const after = await snapshot();
  assert.ok(after && after.state.worker_pid === before.state.worker_pid, "Worker or active unit changed during CPU sample");
  return { attempt: expectedAttempt, active_index: index, committed_units: after.cp.outcomes.length,
    progress_units: after.progress.progress_units, active_starts: after.cp.active.starts,
    input_sha256: sha(await readFile(resolve(shard, "input.json"))), state_sha256: g11Hash,
    launch: before.launch, cpu, captured_epoch_ms: Date.now(),
    producer_lease_observed_open: true,
    scope: "same PID and creation time; actual CPU growth while campaign has a live g11 shard, producer lease and no output; no sampled JavaScript call stack" };
}
async function checkedExit(job, handle, proof, expectedStatus, expectedCancellation) {
  const waitMs = expectedStatus === "BUDGET_EXHAUSTED" ? Math.max(8000, job.deadline - Date.now() + 8000) : 8000;
  const result = await waitClose(handle, waitMs);
  assert.equal(result.code, 75, result.output);
  const state = unseal(await read(resolve(job.runRoot, "supervisor-state.json")));
  assert.equal(state.status, expectedStatus);
  assert.equal(state.deadline_epoch_ms, job.deadline);
  const receipt = await read(resolve(job.runRoot, `worker-${proof.attempt}.exit.json`));
  assert.equal(receipt.identity, proof.launch.identity);
  assert.equal(receipt.worker_pid, proof.launch.worker_pid);
  assert.equal(receipt.host_pid, proof.launch.host_pid);
  assert.equal(receipt.guardian_pid, proof.launch.guardian_pid);
  assert.equal(receipt.cancelled, expectedCancellation);
  for (const pid of [receipt.worker_pid, receipt.host_pid, receipt.guardian_pid]) {
    await waitUntil(async () => !alive(pid), `process ${pid} exit`, 4000);
  }
  return { supervisor_status: state.status, supervisor_exit: result.code, supervisor_deadline_epoch_ms: state.deadline_epoch_ms,
    worker_exit: receipt };
}
async function interruptedUnit(job, proof) {
  const index = job.activeIndex, shard = resolve(job.runRoot, "shards", String(index).padStart(6, "0"));
  const cp = unseal(await read(resolve(job.runRoot, "campaign-checkpoint.json")));
  const progress = await read(resolve(job.runRoot, "progress.json"));
  assert.equal(cp.active.index, index); assert.equal(cp.active.starts, proof.active_starts);
  assert.equal(cp.outcomes.length, index); assert.equal(progress.progress_units, index);
  assert.equal(sha(await readFile(resolve(shard, "input.json"))), proof.input_sha256);
  for (const path of [resolve(shard, "samples/active-g11.json"), resolve(shard, "incomplete-search.json"),
    resolve(job.runRoot, "receipts", `${String(index).padStart(6, "0")}.json`)]) assert.equal(await exists(path), false);
  return { active_index: index, active_starts: cp.active.starts, committed_units: cp.outcomes.length,
    progress_units: progress.progress_units, g11_sample_incomplete_and_receipt_absent: true };
}
async function committed(job) {
  const cp = unseal(await read(resolve(job.runRoot, "campaign-checkpoint.json")));
  assert.equal(cp.outcomes.length, 1);
  assert.equal(cp.outcomes[0].id, "completed-small");
  assert.equal(cp.outcomes[0].kind, "QUALIFIED");
  assert.equal(cp.outcomes[0].attempts, 1);
  const sample = resolve(job.runRoot, "shards/000000/samples/completed-small.json");
  const sampleHash = sha(await readFile(sample));
  assert.equal(sampleHash, cp.outcomes[0].sample_sha256);
  const receipt = await readFile(resolve(job.runRoot, "receipts/000000.json"));
  assert.equal(sha(receipt), cp.outcomes[0].receipt_sha256);
  const info = await stat(sample, { bigint: true });
  const shard = resolve(job.runRoot, "shards/000000");
  return { record: cp.outcomes[0], sample_sha256: sampleHash, sample_mtime_ns: String(info.mtimeNs),
    receipt_sha256: sha(receipt), producer_manifest_sha256: sha(await readFile(resolve(shard, "manifest.json"))),
    producer_checkpoint_sha256: sha(await readFile(resolve(shard, "checkpoint.json"))),
    producer_progress_sha256: sha(await readFile(resolve(shard, "progress.json"))) };
}

const evidence = { schema: "lifeline-defensive-campaign-inflight-fixture-v1", status: "RUNNING",
  fixture_root: base, source_hashes: sourceHashes, test_sha256: sha(await readFile(fileURLToPath(import.meta.url))),
  reused_unqualified_g11_input_sha256: sha(originalBytes), g11_state_sha256: g11Hash,
  note: "The g11 state was an earlier no-label case, not a completed product sample; no JavaScript stack sampling was performed.", cases: {} };
try {
  // STOP: initial g11 unit is active with zero committed units and zero progress.
  const stop = await setup("stop-inflight", false, 25000);
  let running = start(stop);
  const stopProof = await activeSearch(stop, running, 1, 1);
  assert.equal(stopProof.progress_units, 0);
  await writeFile(resolve(stop.runRoot, "STOP"), "fixture stop\n");
  const stopped = await checkedExit(stop, running, stopProof, "STOPPED", "STOPPED");
  const stoppedUnit = await interruptedUnit(stop, stopProof);
  assert.equal(await exists(resolve(stop.runRoot, "STOP")), true);
  const stoppedCheckpoint = await readFile(resolve(stop.runRoot, "campaign-checkpoint.json"));
  const stoppedAgain = await waitClose(start(stop));
  assert.equal(stoppedAgain.code, 75, stoppedAgain.output);
  assert.equal(await exists(resolve(stop.runRoot, "STOP")), true);
  assert.equal((await read(resolve(stop.runRoot, "supervisor-state.json"))).attempts, 1);
  assert.deepEqual(await readFile(resolve(stop.runRoot, "campaign-checkpoint.json")), stoppedCheckpoint);
  evidence.cases.stop = { run_root: stop.runRoot, job_sha256: sha(await readFile(stop.jobPath)),
    plan_sha256: sha(await readFile(stop.planPath)), proof: stopProof, stopped, stopped_unit: stoppedUnit,
    marker_preserved_without_resume: true };

  // PAUSE: the first small fixture label is durable before the live g11 unit.
  const pause = await setup("pause-resume-inflight", true, 40000);
  running = start(pause);
  const pauseProof = await activeSearch(pause, running, 1, 1);
  const savedBefore = await committed(pause);
  await writeFile(resolve(pause.runRoot, "PAUSE"), "fixture pause\n");
  const paused = await checkedExit(pause, running, pauseProof, "PAUSED", "PAUSED");
  const pausedUnit = await interruptedUnit(pause, pauseProof);
  assert.equal(await exists(resolve(pause.runRoot, "PAUSE")), true);
  assert.deepEqual(await committed(pause), savedBefore);
  const checkpointBefore = await readFile(resolve(pause.runRoot, "campaign-checkpoint.json"));
  const withoutResume = await waitClose(start(pause));
  assert.equal(withoutResume.code, 75, withoutResume.output);
  assert.equal(await exists(resolve(pause.runRoot, "PAUSE")), true);
  assert.equal((await read(resolve(pause.runRoot, "supervisor-state.json"))).attempts, 1);
  assert.deepEqual(await readFile(resolve(pause.runRoot, "campaign-checkpoint.json")), checkpointBefore);
  await unlink(resolve(pause.runRoot, "PAUSE")); // Only this fixture's marker; explicit test control.
  running = start(pause, true);
  const resumedProof = await activeSearch(pause, running, 2, 2);
  assert.ok(resumedProof.launch.worker_pid !== pauseProof.launch.worker_pid
    || resumedProof.cpu.creation_before !== pauseProof.cpu.creation_before,
  "Resumed work must be a different process instance");
  assert.deepEqual(await committed(pause), savedBefore);
  await writeFile(resolve(pause.runRoot, "STOP"), "fixture stop after resume\n");
  const resumedStop = await checkedExit(pause, running, resumedProof, "STOPPED", "STOPPED");
  const resumedStoppedUnit = await interruptedUnit(pause, resumedProof);
  assert.deepEqual(await committed(pause), savedBefore);
  const pauseFinalCp = unseal(await read(resolve(pause.runRoot, "campaign-checkpoint.json")));
  assert.equal(pauseFinalCp.active.index, 1); assert.equal(pauseFinalCp.active.starts, 2);
  assert.equal(await exists(resolve(pause.runRoot, "STOP")), true);
  const noRestart = await waitClose(start(pause));
  assert.equal(noRestart.code, 75, noRestart.output);
  assert.equal((await read(resolve(pause.runRoot, "supervisor-state.json"))).attempts, 2);
  assert.equal(await exists(resolve(pause.runRoot, "STOP")), true);
  evidence.cases.pause = { run_root: pause.runRoot, job_sha256: sha(await readFile(pause.jobPath)),
    plan_sha256: sha(await readFile(pause.planPath)), proof: pauseProof, paused, paused_unit: pausedUnit,
    marker_preserved_without_resume: true, committed: savedBefore, resumed_proof: resumedProof,
    stopped_after_resume: resumedStop, resumed_stopped_unit: resumedStoppedUnit, committed_unchanged: true };

  // Wait for an actual fixed deadline while g11 work is in flight.
  const deadline = await setup("deadline-inflight", false, 20000);
  running = start(deadline);
  const deadlineProof = await activeSearch(deadline, running, 1, 1);
  assert.equal(deadlineProof.progress_units, 0);
  const bounded = await checkedExit(deadline, running, deadlineProof, "BUDGET_EXHAUSTED", "BUDGET_EXHAUSTED");
  const deadlineUnit = await interruptedUnit(deadline, deadlineProof);
  assert.ok(Date.now() >= deadline.deadline);
  const deadlineCheckpoint = await readFile(resolve(deadline.runRoot, "campaign-checkpoint.json"));
  const stateBeforeResume = unseal(await read(resolve(deadline.runRoot, "supervisor-state.json")));
  const resumedExpired = await waitClose(start(deadline, true));
  assert.equal(resumedExpired.code, 75, resumedExpired.output);
  const stateAfterResume = unseal(await read(resolve(deadline.runRoot, "supervisor-state.json")));
  assert.equal(stateAfterResume.status, "BUDGET_EXHAUSTED");
  assert.equal(stateAfterResume.deadline_epoch_ms, deadline.deadline);
  assert.equal(stateAfterResume.attempts, stateBeforeResume.attempts);
  assert.deepEqual(await readFile(resolve(deadline.runRoot, "campaign-checkpoint.json")), deadlineCheckpoint);
  assert.deepEqual(await readFile(originalInput), originalBytes);
  assert.deepEqual(await readFile(resolve(oldRoot, "checkpoint.json")), oldCheckpointBytes);
  assert.equal(sha(await readFile(oldCompletedSample)), oldCheckpoint.completed[0].sha256);
  evidence.cases.deadline = { run_root: deadline.runRoot, job_sha256: sha(await readFile(deadline.jobPath)),
    plan_sha256: sha(await readFile(deadline.planPath)), proof: deadlineProof, bounded, interrupted_unit: deadlineUnit,
    expired_resume_did_not_extend_or_restart: true };

  for (const [path, expected] of Object.entries(sourceHashes)) assert.equal(sha(await readFile(path)), expected, `Source drift: ${path}`);
  evidence.status = "PASS";
  evidence.wall_ms = Date.now() - startMs;
  await writeFile(resolve(base, "inflight-evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify({ status: "PASS", wall_ms: evidence.wall_ms, fixture_root: base,
    stop: "STOPPED", pause: "PAUSED_RESUMED_STOPPED", deadline: "BUDGET_EXHAUSTED_NO_EXTENSION",
    completed_fixture_sample_preserved: true, process_instances_gone: true,
    scope: "actual CPU and active producer state; no direct JavaScript stack sample" }));
} finally {
  clearTimeout(suiteWatchdog);
  // Only child supervisors created by this fixture are signalled. Their own
  // guardians drain descendants; no arbitrary or previously running PID is killed.
  for (const handle of [...active]) {
    try { await writeFile(resolve(handle.job.runRoot, "STOP"), "fixture cleanup\n"); } catch { /* preserve original failure */ }
    try { await Promise.race([handle.close, sleep(2500)]); } catch { /* preserve original failure */ }
    if (handle.child.exitCode === null && handle.child.signalCode === null) {
      handle.child.kill("SIGTERM");
      try { await Promise.race([handle.close, sleep(2500)]); } catch { /* preserve original failure */ }
    }
    if (handle.child.exitCode === null && handle.child.signalCode === null) {
      handle.child.kill("SIGKILL");
      try { await Promise.race([handle.close, sleep(2500)]); } catch { /* preserve original failure */ }
    }
  }
}
