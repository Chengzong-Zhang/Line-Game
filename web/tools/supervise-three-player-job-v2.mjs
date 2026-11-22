// Derived from supervise-three-player-job.mjs SHA-256 b786735c9b8e4d87900116fe17f75f18b8e946c3aaaa0233576b9e2ae65452b6.
// Bounded local supervision. Workers own scientific checkpoint validation;
// this process owns lifetime, duplicate exclusion, budgets and retry evidence.
import { createHash, randomBytes } from "node:crypto";
import { fork, spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { appendFile, mkdir, readFile, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { closeSync, openSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const WINDOWS_GUARDIAN = resolve(dirname(SELF), "windows-job-guardian-20261117.ps1");
const WINDOWS_POWERSHELL = process.platform === "win32"
  ? resolve(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe") : null;
const sha = (value) => createHash("sha256").update(value).digest("hex");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const exists = async (path) => { try { await readFile(path); return true; } catch (error) { if (error.code === "ENOENT") return false; throw error; } };
const remove = async (path) => { try { await unlink(path); } catch (error) { if (error.code !== "ENOENT") throw error; } };
function seal(body) { return { ...body, integrity: sha(JSON.stringify(body)) }; }
function verifySeal(value) {
  const { integrity, ...body } = value;
  if (integrity !== sha(JSON.stringify(body))) throw new Error("Corrupt supervisor state integrity.");
  return body;
}
async function atomic(path, value) {
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`);
  for (let attempt = 0; ; attempt++) {
    try { await rename(temporary, path); break; }
    catch (error) {
      if (process.platform !== "win32" || !["EPERM", "EBUSY", "EACCES"].includes(error.code) || attempt >= 7) throw error;
      await sleep(10 * (attempt + 1));
    }
  }
}
async function readJSON(path, optional = false) {
  try { return JSON.parse(await readFile(path, "utf8")); }
  catch (error) { if (optional && error.code === "ENOENT") return null; throw new Error(`Invalid JSON ${path}: ${error.message}`); }
}
async function lease(runRoot, role) {
  const canonical = process.platform === "win32" ? runRoot.toLowerCase() : runRoot;
  const port = (role === "supervisor" ? 20000 : 40000) + parseInt(sha(`${role}:${canonical}`).slice(0, 8), 16) % 20000;
  const server = createServer((socket) => socket.destroy());
  try {
    await new Promise((done, fail) => {
      server.once("error", fail);
      server.listen({ host: "127.0.0.1", port, exclusive: true }, done);
    });
  } catch (error) {
    error.exitCode = error.code === "EADDRINUSE" ? 76 : 78;
    throw error;
  }
  server.unref();
  return { port, close: () => new Promise((done) => server.close(done)) };
}
function positive(value, fallback, name, maximum = 86400) {
  value ??= fallback;
  if (!Number.isFinite(value) || value <= 0 || value > maximum) throw new Error(`Invalid ${name}.`);
  return value;
}
async function loadJob(path) {
  const raw = await readFile(path);
  const job = JSON.parse(raw);
  if (job.schema !== "lifeline-supervised-job-v1" || !Array.isArray(job.command)
      || job.command.length < 2 || job.command.some((part) => typeof part !== "string" || !part)
      || !isAbsolute(job.run_root ?? "") || !isAbsolute(job.cwd ?? "")
      || !Array.isArray(job.identity_files) || job.identity_files.length < 2) {
    throw new Error("Invalid supervisor job. Use absolute run_root/cwd and frozen identity_files.");
  }
  if (job.absolute_deadline_epoch_ms !== undefined && (!Number.isSafeInteger(job.absolute_deadline_epoch_ms) || job.absolute_deadline_epoch_ms <= 0)) {
    throw new Error("Invalid absolute_deadline_epoch_ms.");
  }
  job.max_wall_seconds = positive(job.max_wall_seconds, 1800, "max_wall_seconds");
  job.worker_wall_seconds = positive(job.worker_wall_seconds, 300, "worker_wall_seconds");
  job.stop_grace_seconds = positive(job.stop_grace_seconds, 3, "stop_grace_seconds", 30);
  job.poll_ms = positive(job.poll_ms, 200, "poll_ms", 2000);
  job.retry_base_ms = positive(job.retry_base_ms, 30000, "retry_base_ms", 120000);
  job.retry_cap_ms = positive(job.retry_cap_ms, 120000, "retry_cap_ms", 120000);
  if (!Number.isSafeInteger(job.retry_base_ms) || !Number.isSafeInteger(job.retry_cap_ms)
      || job.retry_base_ms > job.retry_cap_ms) throw new Error("Invalid retry backoff bounds.");
  for (const [key, fallback] of [["max_restarts", 3], ["max_no_progress_exits", 3]]) {
    job[key] ??= fallback;
    if (!Number.isInteger(job[key]) || job[key] < 0 || job[key] > 100 || (key === "max_no_progress_exits" && !job[key])) {
      throw new Error(`Invalid ${key}.`);
    }
  }
  const identityFiles = {};
  for (const path of [SELF, ...(process.platform === "win32" ? [WINDOWS_GUARDIAN, WINDOWS_POWERSHELL, process.execPath] : []), ...job.identity_files.map((path) => resolve(job.cwd, path))]) {
    identityFiles[path] = sha(await readFile(path));
  }
  const identity = sha(JSON.stringify({ raw_job_sha256: sha(raw), identity_files: identityFiles }));
  return { job, identity, identityFiles, rawHash: sha(raw) };
}

// This lightweight host remains responsive while the worker runs CPU code.
// The IPC channel closes on supervisor death, so the host kills/reaps its own
// child. Its separate OS lease prevents a replacement from overlapping it.
async function hostMain(jobPath, attempt, expectedIdentity) {
  const { job, identity } = await loadJob(jobPath);
  if (identity !== expectedIdentity) throw new Error("Job drift before worker spawn.");
  const runRoot = await realpath(job.run_root);
  const guard = await lease(runRoot, "worker-host");
  let child, cancelled = null;
  const terminate = (reason) => {
    cancelled ??= reason;
    if (child && child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  };
  if (process.platform === "win32") {
    const nonce = randomBytes(32).toString("hex");
    let guardian, cancelled = null, launch = null, output = "", diagnostics = "";
    const cancel = (reason) => {
      cancelled ??= reason;
      if (guardian?.stdin.writable) guardian.stdin.end("cancel\n");
    };
    const onDisconnect = () => cancel("SUPERVISOR_EXIT");
    const onMessage = (message) => { if (message?.type === "cancel") cancel(message.reason ?? "CANCELLED"); };
    process.on("disconnect", onDisconnect); process.on("message", onMessage);
    try {
      if (!process.connected) throw new Error("Supervisor disconnected before guardian spawn.");
      // The query is performed while this host is alive; its exact 64-bit
      // FILETIME remains a decimal string and never passes through a JS number.
      const query = `[Console]::Out.Write([Diagnostics.Process]::GetProcessById(${process.pid}).StartTime.ToUniversalTime().ToFileTimeUtc().ToString([Globalization.CultureInfo]::InvariantCulture))`;
      const probe = spawnSync(WINDOWS_POWERSHELL, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
        Buffer.from(query, "utf16le").toString("base64")], { windowsHide: true, encoding: "utf8", timeout: 10000 });
      const hostCreationFiletime = probe.stdout?.trim();
      if (probe.error || probe.status !== 0 || !/^[0-9]{1,20}$/.test(hostCreationFiletime ?? "")) {
        throw new Error("Cannot establish host creation identity.");
      }
      if (!process.connected || cancelled) throw new Error("Supervisor disconnected before guardian spawn.");
      guardian = spawn(WINDOWS_POWERSHELL, ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", WINDOWS_GUARDIAN,
        "-HostPid", String(process.pid), "-Nonce", nonce], {
        cwd: job.cwd, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, LIFELINE_GUARDIAN_ATTEMPT: String(attempt) },
      });
      guardian.stdin.on("error", () => {});
      await atomic(resolve(runRoot, `worker-${attempt}.guardian.json`),
        { attempt, host_pid: process.pid, guardian_pid: guardian.pid, identity });
      const payload = { nonce, host_image: process.execPath, host_creation_filetime: hostCreationFiletime, name: sha(runRoot.toLowerCase()), cwd: job.cwd,
        command: job.command, stdout: resolve(runRoot, `worker-${attempt}.stdout.log`),
        stderr: resolve(runRoot, `worker-${attempt}.stderr.log`) };
      guardian.stdin.write(`${JSON.stringify(payload)}\n`);
      if (cancelled) guardian.stdin.end("cancel\n");
      let pending = "";
      guardian.stdout.on("data", (chunk) => {
        pending += chunk.toString();
        const lines = pending.split(/\r?\n/); pending = lines.pop();
        for (const line of lines) {
          const match = /^STARTED (\d+)$/.exec(line);
          if (match) {
            launch = { attempt, host_pid: process.pid, guardian_pid: guardian.pid,
              worker_pid: Number(match[1]), started_epoch_ms: Date.now(), identity };
            // Completion awaits this write before it writes the exit receipt.
            launchWrite = atomic(resolve(runRoot, `worker-${attempt}.launch.json`), launch).then(() => {
              if (process.connected) process.send({ type: "started", ...launch });
            });
          } else output += `${line}\n`;
        }
      });
      let launchWrite = Promise.resolve();
      guardian.stderr.on("data", (chunk) => { diagnostics += chunk.toString(); });
      const result = await new Promise((done) => {
        guardian.once("error", (error) => done({ exit_code: 78, signal: null, spawn_error: error.message }));
        guardian.once("close", (code, signal) => done({ exit_code: code ?? 78, signal }));
      });
      await launchWrite;
      if (diagnostics) await appendFile(resolve(runRoot, `worker-${attempt}.stderr.log`), diagnostics);
      if (!launch && result.exit_code === 0) result.exit_code = 78;
      const receipt = { ...(launch ?? { attempt, host_pid: process.pid, guardian_pid: guardian.pid, identity }),
        ...result, cancelled, finished_epoch_ms: Date.now() };
      await atomic(resolve(runRoot, `worker-${attempt}.exit.json`), receipt);
      if (process.connected) process.send({ type: "finished", ...receipt });
    } finally {
      process.off("disconnect", onDisconnect); process.off("message", onMessage);
      if (guardian?.stdin.writable) guardian.stdin.end("cancel\n");
      await guard.close();
      if (process.connected) process.disconnect();
    }
    return;
  }
  process.on("disconnect", () => terminate("SUPERVISOR_EXIT"));
  process.on("message", (message) => { if (message?.type === "cancel") terminate(message.reason ?? "CANCELLED"); });
  const stdout = openSync(resolve(runRoot, `worker-${attempt}.stdout.log`), "a");
  const stderr = openSync(resolve(runRoot, `worker-${attempt}.stderr.log`), "a");
  try {
    if (!process.connected) throw new Error("Supervisor disconnected before worker spawn.");
    child = spawn(job.command[0], job.command.slice(1), {
      cwd: job.cwd, windowsHide: true, stdio: ["ignore", stdout, stderr],
      env: { ...process.env, LIFELINE_SUPERVISOR_ATTEMPT: String(attempt) },
    });
    const completion = new Promise((done) => {
      child.once("error", (error) => done({ exit_code: null, signal: null, spawn_error: error.code ?? error.message }));
      child.once("close", (code, signal) => done({ exit_code: code, signal }));
    });
    const started = Date.now();
    const launch = { attempt, host_pid: process.pid, worker_pid: child.pid, started_epoch_ms: started, identity };
    await atomic(resolve(runRoot, `worker-${attempt}.launch.json`), launch);
    if (process.connected) process.send({ type: "started", ...launch });
    const result = await completion;
    const receipt = { ...launch, ...result, cancelled, finished_epoch_ms: Date.now() };
    await atomic(resolve(runRoot, `worker-${attempt}.exit.json`), receipt);
    if (process.connected) process.send({ type: "finished", ...receipt });
  } finally {
    terminate("HOST_EXIT");
    closeSync(stdout); closeSync(stderr);
    await guard.close();
    if (process.connected) process.disconnect();
  }
}

async function supervisorMain(jobPath, resume) {
  const frozen = await loadJob(jobPath), { job, identity } = frozen;
  await mkdir(job.run_root, { recursive: true });
  const runRoot = await realpath(job.run_root);
  const guard = await lease(runRoot, "supervisor");
  const statePath = resolve(runRoot, "supervisor-state.json");
  let state, host = null, exitRequested = null;
  const save = async () => atomic(statePath, seal({ ...state, updated_epoch_ms: Date.now() }));
  const event = async (type, details = {}) => appendFile(resolve(runRoot, "supervisor-events.jsonl"),
    `${JSON.stringify({ type, time_epoch_ms: Date.now(), supervisor_pid: process.pid, ...details })}\n`);
  const finish = async (status, exitCode, details = {}) => {
    state = { ...state, status, ...details, active_attempt: null, worker_pid: null };
    await save(); await event(status, details);
    return exitCode;
  };
  const deferRetry = async () => {
    // Backoff remains bound to the original deadline, not a new compute window.
    const delay = Math.min(job.retry_cap_ms, job.retry_base_ms * 2 ** Math.min(20, Math.max(0, state.abnormal_exits - 1)));
    state.retry_not_before_epoch_ms = Date.now() + delay;
    await save();
    await event("RETRY_DEFERRED", { retry_not_before_epoch_ms: state.retry_not_before_epoch_ms, delay_ms: delay });
  };
  const marker = async () => (await exists(resolve(runRoot, "STOP"))) ? "STOPPED"
    : (await exists(resolve(runRoot, "PAUSE"))) ? "PAUSED" : null;
  const fingerprint = async name => {
    const path = resolve(runRoot, name);
    try {
      const info = await stat(path, { bigint: true });
      return { sha256: sha(await readFile(path)), mtime_ns: String(info.mtimeNs),
        ctime_ns: String(info.ctimeNs), size: String(info.size) };
    } catch (error) { if (error.code === "ENOENT") return null; throw error; }
  };
  const outcomeFingerprints = async () => ({ progress: await fingerprint("progress.json"),
    incomplete: await fingerprint("incomplete-search.json") });
  // Exit 78 is normally fatal. Only this exact versioned data compiler has a
  // documented, distinct 78 outcome for a bounded search that produced no label.
  const isDefensiveDataJob = async () => {
    const normalize = path => process.platform === "win32" ? path.toLowerCase() : path;
    if (!isAbsolute(job.command[0]) || !isAbsolute(job.command[1])) return false;
    const expected = resolve(dirname(SELF), "defensive-training-data-v1.mjs");
    if (normalize(resolve(job.command[1])) !== normalize(expected)) return false;
    const compiler = await realpath(expected);
    const samePath = async (a, b) => normalize(await realpath(a)) === normalize(await realpath(b));
    if (!await samePath(job.command[0], process.execPath) || !await samePath(job.command[1], compiler)
        || !Object.keys(frozen.identityFiles).some(path => normalize(path) === normalize(compiler))) return false;
    const option = name => {
      const indexes = job.command.flatMap((value, index) => value === name ? [index] : []);
      if (indexes.length !== 1 || indexes[0] + 1 >= job.command.length) throw new Error(`Invalid compiler ${name} binding.`);
      return resolve(job.cwd, job.command[indexes[0] + 1]);
    };
    const input = option("--input"), dataRoot = option("--run-root");
    if (!await samePath(dataRoot, runRoot)
        || !Object.keys(frozen.identityFiles).some(path => normalize(path) === normalize(input))) {
      throw new Error("Data compiler input or run root is not frozen to this job.");
    }
    return { input };
  };
  let defensiveDataJob = null;
  const progress = async () => {
    const value = await readJSON(resolve(runRoot, "progress.json"), true);
    // Check syntax here; semantic/hash validation remains the worker's job.
    await readJSON(resolve(runRoot, "checkpoint.json"), true);
    if (!value) return null;
    if (!["RUNNING", "YIELDED", "PAUSED", "STOPPED", "COMPLETE", "FAILED", "FATAL",
      ...(defensiveDataJob ? ["NO_LABEL_INCOMPLETE_SEARCH"] : [])].includes(value.status)
        || typeof value.identity !== "string" || !value.identity
        || !Number.isSafeInteger(value.progress_units) || value.progress_units < 0) throw new Error("Invalid worker progress contract.");
    if (state.worker_identity && value.identity !== state.worker_identity) throw new Error("Worker progress identity drift.");
    if (value.progress_units < state.progress_units) throw new Error("Worker progress regressed.");
    state.worker_identity ??= value.identity;
    state.progress_units = value.progress_units;
    return value;
  };
  const noLabelEvidence = async (current, fresh) => {
    if (!defensiveDataJob || current?.status !== "NO_LABEL_INCOMPLETE_SEARCH") throw new Error("Invalid no-label worker status.");
    const fingerprints = await outcomeFingerprints();
    if (!fingerprints.progress || !fingerprints.incomplete) throw new Error("No-label evidence is missing.");
    if (fresh) {
      if (!state.attempt_evidence_before
          || ["progress", "incomplete"].some(name => JSON.stringify(fingerprints[name])
            === JSON.stringify(state.attempt_evidence_before[name]))) {
        throw new Error("No-label evidence was not freshly written by this attempt.");
      }
    } else if (JSON.stringify(fingerprints) !== JSON.stringify(state.outcome_fingerprints)) {
      throw new Error("No-label evidence changed after the recorded outcome.");
    }
    const checkpoint = verifySeal(await readJSON(resolve(runRoot, "checkpoint.json")));
    const incomplete = await readJSON(resolve(runRoot, "incomplete-search.json"));
    const plans = await readJSON(defensiveDataJob.input);
    if (!Array.isArray(plans) || !Array.isArray(checkpoint.completed)
        || checkpoint.identity !== current.identity || incomplete.identity !== current.identity
        || !Number.isSafeInteger(checkpoint.units) || checkpoint.units !== checkpoint.completed.length
        || checkpoint.units !== current.progress_units || checkpoint.units !== current.completed_samples
        || current.total_samples !== plans.length || checkpoint.units >= plans.length
        || incomplete.sampleId !== plans[checkpoint.units]?.id || incomplete.label !== null
        || incomplete.search?.complete !== false || incomplete.search?.completedDepth !== 0
        || !((incomplete.status === "NO_LABEL_INCOMPLETE_SEARCH"
          && ["NODE_BUDGET", "TIME_BUDGET", "PLY_LIMIT"].includes(incomplete.search.incompleteReason))
          || (incomplete.status === "NO_LABEL_INSUFFICIENT_ACTUAL_DEPTH"
            && incomplete.search.incompleteReason === "INSUFFICIENT_ACTUAL_DEPTH"))) {
      throw new Error("Invalid or inconsistent no-label evidence.");
    }
    for (const [index, record] of checkpoint.completed.entries()) {
      if (!record || !/^[-a-zA-Z0-9_]{1,100}$/.test(record.id) || record.id !== plans[index]?.id
          || record.split !== plans[index]?.split || record.path !== `samples/${record.id}.json`
          || !/^[a-f0-9]{64}$/.test(record.sha256)
          || sha(await readFile(resolve(runRoot, record.path))) !== record.sha256) {
        throw new Error("Completed data unit failed no-label checkpoint verification.");
      }
    }
    return { worker_status: current.status, worker_exit_code: 78, sample_id: incomplete.sampleId,
      worker_outcome: incomplete.status, incomplete_reason: incomplete.search.incompleteReason,
      outcome_fingerprints: fingerprints };
  };
  let lastInterpreterCheck = 0;
  const checkIdentity = async (forceInterpreter = false) => {
    if (sha(await readFile(jobPath)) !== frozen.rawHash) throw new Error("Supervisor job configuration drift.");
    const checkInterpreter = forceInterpreter || Date.now() - lastInterpreterCheck >= 10000;
    for (const [path, hash] of Object.entries(frozen.identityFiles)) {
      if (!checkInterpreter && process.platform === "win32" && [WINDOWS_POWERSHELL, process.execPath].includes(path)) continue;
      if (sha(await readFile(path)) !== hash) throw new Error(`Frozen source/configuration drift: ${path}`);
    }
    if (checkInterpreter) lastInterpreterCheck = Date.now();
  };
  const onSignal = () => { exitRequested = "INTERRUPTED"; };
  process.on("SIGINT", onSignal); process.on("SIGTERM", onSignal);
  try {
    const previous = await readJSON(statePath, true);
    if (previous) {
      state = verifySeal(previous);
      if (state.identity !== identity) throw new Error("Frozen job identity changed; use a new run root.");
    } else {
      state = { schema: "lifeline-supervisor-state-v1", identity, status: "PREPARED",
        attempts: 0, abnormal_exits: 0, no_progress_exits: 0, progress_units: 0,
        worker_identity: null, active_attempt: null, deadline_epoch_ms: Math.min(Date.now() + job.max_wall_seconds * 1000, job.absolute_deadline_epoch_ms ?? Infinity) };
    }
    if (state.retry_not_before_epoch_ms != null && (!Number.isSafeInteger(state.retry_not_before_epoch_ms) || state.retry_not_before_epoch_ms <= 0)) throw new Error("Invalid retry_not_before_epoch_ms.");
    state.supervisor_pid = process.pid;
    state.supervisor_lease_port = guard.port;
    defensiveDataJob = await isDefensiveDataJob();
    if (state.status === "DATA_INCOMPLETE") {
      await checkIdentity(true);
      const details = await noLabelEvidence(await progress(), false);
      return await finish("DATA_INCOMPLETE", 78, details);
    }
    if (resume) {
      await remove(resolve(runRoot, "PAUSE")); await remove(resolve(runRoot, "STOP"));
      await event("EXPLICIT_RESUME");
    }
    if (state.status === "FATAL" || state.status === "RETRY_EXHAUSTED") throw new Error("Terminal failure requires investigation and a new run root.");
    if (state.status === "COMPLETE") {
      if ((await progress())?.status !== "COMPLETE") throw new Error("Completed supervisor has inconsistent worker progress.");
      // Invoke the idempotent worker again so it validates its own full
      // checkpoint/evidence before repeating COMPLETE. No completed unit may
      // rerun. COMPLETE remains an operational status, not a strength claim.
    }
    if (!resume && ["PAUSED", "STOPPED", "INTERRUPTED"].includes(state.status)) return await finish(state.status, 75);
    if (state.active_attempt !== null) {
      await event("RECOVER_SUPERVISOR_EXIT", { prior_attempt: state.active_attempt });
      const recoveredProgress = await progress();
      const recoveredExit = await readJSON(resolve(runRoot, `worker-${state.active_attempt}.exit.json`), true);
      if (recoveredProgress?.status === "NO_LABEL_INCOMPLETE_SEARCH") {
        if (recoveredExit?.identity !== identity || recoveredExit.exit_code !== 78 || recoveredExit.cancelled !== null) {
          throw new Error("No-label recovery lacks a matching completed worker exit.");
        }
        await checkIdentity(true);
        return await finish("DATA_INCOMPLETE", 78, await noLabelEvidence(recoveredProgress, true));
      }
      if (recoveredExit && (recoveredExit.identity !== identity || recoveredExit.attempt !== state.active_attempt)) {
        throw new Error("Recovered worker exit receipt identity or attempt mismatch.");
      }
      if (recoveredExit?.exit_code === 78 || recoveredProgress?.status === "FATAL") {
        throw new Error("Recovered worker reported fatal exit (78) or fatal progress; inspect exit source and diagnostics.");
      }
      state.abnormal_exits++;
      state.no_progress_exits = state.progress_units > (state.attempt_start_units ?? 0) ? 0 : state.no_progress_exits + 1;
      state.active_attempt = null;
      if (state.abnormal_exits > job.max_restarts || state.no_progress_exits >= job.max_no_progress_exits) {
        return await finish("RETRY_EXHAUSTED", 1);
      }
      await deferRetry();
    }
    await save();
    while (true) {
      await checkIdentity(true);
      const current = await progress();
      const paused = await marker();
      if (paused) return await finish(paused, 75);
      if (exitRequested) return await finish(exitRequested, 75);
      if (Date.now() >= state.deadline_epoch_ms) return await finish("BUDGET_EXHAUSTED", 75);
      if (current?.status === "FATAL") throw new Error("Worker reported fatal configuration/checkpoint error.");
      if (current?.status === "NO_LABEL_INCOMPLETE_SEARCH") throw new Error("Unaccounted no-label status requires investigation.");
      if (state.retry_not_before_epoch_ms && Date.now() < state.retry_not_before_epoch_ms) {
        await sleep(Math.min(job.poll_ms, state.retry_not_before_epoch_ms - Date.now(), state.deadline_epoch_ms - Date.now()));
        continue;
      }
      const before = state.progress_units;
      const attempt = state.attempts + 1;
      state.attempts = attempt; state.active_attempt = attempt; state.attempt_start_units = before; state.status = "RUNNING";
      state.retry_not_before_epoch_ms = null;
      if (defensiveDataJob) state.attempt_evidence_before = await outcomeFingerprints();
      await save();
      await event("WORKER_START", { attempt, progress_units: before });
      let outcome = null, hostExit = null, cancellation = null, noticeAt = null, fatalError = null;
      const started = Date.now();
      host = fork(SELF, ["--worker-host", jobPath, String(attempt), identity], {
        cwd: job.cwd, windowsHide: true, stdio: ["ignore", "ignore", "ignore", "ipc"],
      });
      host.on("message", (message) => {
        if (message?.type === "started") state.worker_pid = message.worker_pid;
        if (message?.type === "finished") outcome = message;
      });
      host.on("error", (error) => { hostExit = { code: 1, error: error.message }; });
      host.on("exit", (code, signal) => { hostExit = { code, signal }; });
      while (!hostExit) {
        try {
          await checkIdentity(); await progress();
          const requested = await marker();
          if (requested && noticeAt === null) { noticeAt = Date.now(); cancellation = requested; }
          if (exitRequested) cancellation = exitRequested;
          if (Date.now() >= state.deadline_epoch_ms) cancellation = "BUDGET_EXHAUSTED";
          if (!cancellation && Date.now() - started >= job.worker_wall_seconds * 1000) cancellation = "WORKER_TIMEOUT";
        } catch (error) { fatalError = error; cancellation = "FATAL"; }
        // PAUSE/STOP first allow a safe worker checkpoint; budget is a hard cap.
        const readyToCancel = cancellation && (!["PAUSED", "STOPPED"].includes(cancellation)
          || Date.now() - noticeAt >= job.stop_grace_seconds * 1000);
        if (readyToCancel && host.connected) host.send({ type: "cancel", reason: cancellation });
        await save();
        await sleep(job.poll_ms);
      }
      host = null;
      await progress();
      if (fatalError) throw fatalError;
      if (!outcome && hostExit.code === 76) {
        // A recently orphaned host is still reaping its worker. No second worker
        // ran; preserve this attempt's receipt and let the bounded wall cap govern.
        await event("WORKER_LEASE_BUSY", { attempt });
        state.active_attempt = null;
        await save(); await sleep(Math.max(250, job.poll_ms));
        continue;
      }
      const code = outcome?.exit_code ?? hostExit.code;
      await event("WORKER_EXIT", { attempt, code, signal: outcome?.signal ?? hostExit.signal,
        code_source: outcome ? "worker_host_report" : "worker_host_exit", outcome: outcome ?? null, host_exit: hostExit,
        cancellation, progress_units: state.progress_units });
      const last = await progress();
      if (cancellation && ["PAUSED", "STOPPED", "BUDGET_EXHAUSTED", "INTERRUPTED"].includes(cancellation)) {
        return await finish(cancellation, 75);
      }
      if (last?.status === "NO_LABEL_INCOMPLETE_SEARCH") {
        if (code !== 78 || cancellation || !outcome || outcome.identity !== identity || outcome.cancelled !== null) {
          throw new Error("No-label status lacks its matching worker exit 78.");
        }
        await checkIdentity(true);
        return await finish("DATA_INCOMPLETE", 78, await noLabelEvidence(last, true));
      }
      if (code === 78 || last?.status === "FATAL") throw new Error("Worker or host reported fatal exit (78) or fatal progress; inspect exit source and diagnostics.");
      if (code === 0) {
        if (last?.status !== "COMPLETE") throw new Error("Worker exit 0 without COMPLETE progress.");
        return await finish("COMPLETE", 0);
      }
      if (last && ["PAUSED", "STOPPED"].includes(last.status)) return await finish(last.status, 75);
      const improved = state.progress_units > before;
      state.no_progress_exits = improved ? 0 : state.no_progress_exits + 1;
      const yielded = code === 75 && last?.status === "YIELDED";
      if (!yielded) state.abnormal_exits++;
      state.active_attempt = null;
      if (state.abnormal_exits > job.max_restarts || state.no_progress_exits >= job.max_no_progress_exits) {
        return await finish("RETRY_EXHAUSTED", 1);
      }
      if (!yielded) await deferRetry();
      else { await save(); await sleep(Math.min(1000, 100 * Math.max(1, state.abnormal_exits))); }
    }
  } catch (error) {
    if (host?.connected) {
      host.send({ type: "cancel", reason: "FATAL" });
      await new Promise((done) => host.once("exit", done));
      host = null;
    }
    if (state) await finish("FATAL", 78, { error: error.message });
    else await atomic(resolve(runRoot, `supervisor-rejection-${Date.now()}.json`), { status: "FATAL", error: error.message });
    process.stderr.write(`${error.message}\n`);
    return 78;
  } finally {
    process.off("SIGINT", onSignal); process.off("SIGTERM", onSignal);
    await guard.close();
  }
}

try {
  if (process.argv[2] === "--worker-host") {
    await hostMain(resolve(process.argv[3]), Number(process.argv[4]), process.argv[5]);
  } else {
    const index = process.argv.indexOf("--job");
    if (index < 0 || !process.argv[index + 1]) throw new Error("Usage: node supervise-three-player-job.mjs --job ABSOLUTE_JOB_JSON [--resume]");
    process.exitCode = await supervisorMain(resolve(process.argv[index + 1]), process.argv.includes("--resume"));
  }
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = error.exitCode ?? 78;
}
