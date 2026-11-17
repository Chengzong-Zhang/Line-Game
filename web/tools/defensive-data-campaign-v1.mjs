// Incremental qualified-data campaign. The original compiler remains the only
// label producer. Run under the existing guardian/supervisor, never standalone.
import { readFile, mkdir, realpath, rename, stat, unlink } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFENSIVE_TRAINING_CONTRACT } from "../web前端/DefensiveTrainingTeacher.js";
import { defensiveDataMain, assertSourceBoundDefensiveSample, SOURCES } from "./defensive-training-data-v1.mjs";
import { readDefensiveManifest, readDefensiveSample, checkDefensiveSplits } from "./train-defensive-policy-v1.mjs";
import { atomic, lease, readJson, root, sealed, sha, unseal } from "./neural-posttraining-data-v2.mjs";

const SELF = fileURLToPath(import.meta.url);
const check = (ok, message) => { if (!ok) throw new Error(message); };
const parse = bytes => JSON.parse(bytes.toString("utf8"));
const exists = async path => { try { await readFile(path); return true; } catch (error) { if (error.code === "ENOENT") return false; throw error; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Objects are unordered for duplicate detection; arrays retain their supplied
// order. This deliberately does not claim to canonicalize history/set arrays.
const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const hex = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const incompleteReasons = ["NODE_BUDGET", "TIME_BUDGET", "PLY_LIMIT"];
const DEADLINE = Symbol("campaign deadline");

async function frozenInputs(planPath) {
  const planBytes = await readFile(planPath), plan = parse(planBytes);
  check(DEFENSIVE_TRAINING_CONTRACT.qualificationVersion === "actual-replies-alpha-beta-visited-v3",
    "Campaign requires the current actual-replies v3 teacher contract");
  check(plan?.schema === "lifeline-defensive-campaign-plan-v1" && isAbsolute(plan.input ?? "")
    && isAbsolute(plan.supervisor_job ?? "")
    && (plan.scope === "g11-duel-v3" || plan.scope === "fixture-small" && process.argv.includes("--test-only"))
    && Number.isSafeInteger(plan.deadline_epoch_ms) && plan.deadline_epoch_ms > 0
    && Number.isInteger(plan.max_interrupted_retries) && plan.max_interrupted_retries >= 0 && plan.max_interrupted_retries <= 3,
  "Invalid campaign plan or absolute deadline");
  const limits = plan.limits, targets = plan.targets;
  check(limits && Number.isInteger(limits.maxNodes) && limits.maxNodes > 0
    && Number.isFinite(limits.timeMs) && limits.timeMs > 0
    && Number.isInteger(limits.maxVerificationNodes) && limits.maxVerificationNodes > 0
    && Number.isFinite(limits.verificationTimeMs) && limits.verificationTimeMs > 0
    && targets && Number.isInteger(targets.train) && targets.train > 0
    && Number.isInteger(targets.validation) && targets.validation > 0, "Invalid campaign limits or targets");
  const inputBytes = await readFile(plan.input), positions = parse(inputBytes);
  const jobBytes = await readFile(plan.supervisor_job), job = parse(jobBytes);
  check(job?.schema === "lifeline-supervised-job-v1" && isAbsolute(job.cwd ?? "") && isAbsolute(job.run_root ?? "")
    && Array.isArray(job.command) && job.command.length >= 2 && Array.isArray(job.identity_files)
    && Number.isSafeInteger(job.absolute_deadline_epoch_ms) && job.absolute_deadline_epoch_ms > 0
    && job.absolute_deadline_epoch_ms <= plan.deadline_epoch_ms,
  "Campaign supervisor job must bind an equal or earlier absolute deadline");
  check(Array.isArray(positions) && positions.length > 0 && positions.length <= 100000
    && positions.every(row => row && /^[-a-zA-Z0-9_]{1,100}$/.test(row.id)
      && ["train", "validation"].includes(row.split) && row.state && typeof row.state === "object")
    && new Set(positions.map(row => row.id)).size === positions.length, "Invalid campaign input records");
  if (plan.scope === "g11-duel-v3") check(positions.every(({ state }) => state.gridSize === 11 && state.playerCount === 2
    && state.boardShape === "triangle" && state.rulesVersion === "territory-v3"
    && state.protectionRule === "duel-first-unprotected-v1" && state.gameOver === false
    && (state.rootMode ?? "classic") === "classic" && !state.isTopologyBoard),
  "Production campaign is limited to live g11 triangle duel-first territory-v3 classic states");
  const hashes = positions.map(row => sha(JSON.stringify(row.state)));
  const duplicateKeys = positions.map(row => sha(JSON.stringify(canonical(row.state))));
  check(new Set(duplicateKeys).size === duplicateKeys.length, "Duplicate full state in campaign inputs");
  for (const split of ["train", "validation"])
    check(positions.filter(row => row.split === split).length >= targets[split], `Insufficient ${split} inputs for target`);
  const bound = [...new Set([SELF, ...SOURCES.map(path => resolve(root, path)),
    resolve(root, "web/tools/train-defensive-policy-v1.mjs"), resolve(root, "web/tools/supervise-three-player-job.mjs"),
    resolve(root, "web/tools/supervise-ai-experiment-20261117.mjs"),
    resolve(root, "web/tools/windows-job-guardian-20261117.ps1"), resolve(root, "web/package.json"), process.execPath])];
  const hashesByPath = Object.fromEntries(await Promise.all(bound.map(async path => [path, sha(await readFile(path))])));
  const normalize = path => process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path);
  const identities = new Set(job.identity_files.map(path => normalize(resolve(job.cwd, path))));
  const implicit = new Set([normalize(resolve(root, "web/tools/supervise-three-player-job.mjs")),
    ...(process.platform === "win32" ? [normalize(resolve(root, "web/tools/windows-job-guardian-20261117.ps1")), normalize(process.execPath)] : [])]);
  check([planPath, plan.input, ...bound].every(path => implicit.has(normalize(path)) || identities.has(normalize(path))),
    "Supervisor job does not freeze the complete campaign source/input set");
  const producerHashes = Object.fromEntries(SOURCES.map(path => [path, hashesByPath[resolve(root, path)]]));
  const identity = sha(JSON.stringify({ schema: "lifeline-defensive-campaign-identity-v1", plan: sha(planBytes),
    input: sha(inputBytes), supervisor_job: sha(jobBytes), sources: hashesByPath, contract: DEFENSIVE_TRAINING_CONTRACT }));
  return { plan, planBytes, inputBytes, job, jobBytes, positions, hashes, bound, hashesByPath, producerHashes, identity };
}

async function campaignMain(planPath, requestedRoot) {
  check(/^[1-9][0-9]*$/.test(process.env.LIFELINE_SUPERVISOR_ATTEMPT ?? ""),
    "Campaign must run under the existing supervised worker host");
  const frozen = await frozenInputs(planPath), { plan, positions, hashes } = frozen;
  await mkdir(requestedRoot, { recursive: true });
  const runRoot = await realpath(requestedRoot), norm = path => process.platform === "win32" ? path.toLowerCase() : path;
  let allowed = false;
  for (const path of [resolve(root, "working/tmp"), resolve(root, "working/local_artifacts")]) {
    try { const parent = await realpath(path); if (norm(runRoot).startsWith(`${norm(parent)}${process.platform === "win32" ? "\\" : "/"}`)) allowed = true; }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  check(allowed, "Campaign run root must be inside working/tmp or working/local_artifacts");
  const identity = sha(JSON.stringify({ frozen_identity: frozen.identity, run_root: norm(runRoot) }));
  const samePath = (a, b) => norm(resolve(a)) === norm(resolve(b));
  const jobOption = name => {
    const indexes = frozen.job.command.flatMap((value, index) => value === name ? [index] : []);
    check(indexes.length === 1 && indexes[0] + 1 < frozen.job.command.length, `Invalid supervisor ${name}`);
    return resolve(frozen.job.cwd, frozen.job.command[indexes[0] + 1]);
  };
  check(samePath(frozen.job.cwd, root) && samePath(frozen.job.run_root, runRoot)
    && samePath(frozen.job.command[0], process.execPath) && samePath(frozen.job.command[1], SELF)
    && samePath(jobOption("--plan"), planPath) && samePath(jobOption("--run-root"), runRoot)
    && same(frozen.job.command.slice(2), process.argv.slice(2)), "Actual worker command disagrees with frozen supervisor job");
  // Match the exact supervisor job identity and the actual guardian launch PID.
  // A mere environment variable or an unrelated job file is not supervision.
  const supervisorSelf = resolve(root, "web/tools/supervise-three-player-job.mjs");
  const guardian = resolve(root, "web/tools/windows-job-guardian-20261117.ps1");
  const powershell = process.platform === "win32" ? resolve(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe") : null;
  const supervisorFiles = {};
  for (const path of [supervisorSelf, ...(process.platform === "win32" ? [guardian, powershell, process.execPath] : []),
    ...frozen.job.identity_files.map(path => resolve(frozen.job.cwd, path))]) supervisorFiles[path] = sha(await readFile(path));
  const supervisorIdentity = sha(JSON.stringify({ raw_job_sha256: sha(frozen.jobBytes), identity_files: supervisorFiles }));
  const attempt = Number(process.env.LIFELINE_SUPERVISOR_ATTEMPT);
  const launchPath = resolve(runRoot, `worker-${attempt}.launch.json`), waitUntil = Math.min(Date.now() + 5000, plan.deadline_epoch_ms);
  while (!await exists(launchPath) && Date.now() < waitUntil) await new Promise(done => setTimeout(done, 25));
  const supervisorState = unseal(await readJson(resolve(runRoot, "supervisor-state.json")));
  const launch = await readJson(launchPath);
  check(supervisorState.identity === supervisorIdentity && supervisorState.active_attempt === attempt
    && Number.isSafeInteger(supervisorState.deadline_epoch_ms) && supervisorState.deadline_epoch_ms <= plan.deadline_epoch_ms
    && launch.identity === supervisorIdentity && launch.attempt === attempt && launch.worker_pid === process.pid,
  "Campaign lacks its matching supervised worker launch evidence");
  const fixtureFault = process.argv.includes("--fixture-interrupt-after-receipt");
  const fixtureManifestGap = process.argv.includes("--fixture-interrupt-manifest-gap");
  const fixtureMissingManifest = process.argv.includes("--fixture-remove-committed-manifest");
  if (fixtureFault || fixtureManifestGap || fixtureMissingManifest || plan.scope === "fixture-small") {
    const temporary = await realpath(resolve(root, "working/tmp"));
    check(process.argv.includes("--test-only")
      && norm(runRoot).startsWith(`${norm(temporary)}${process.platform === "win32" ? "\\" : "/"}`),
    "Fault injection is limited to explicit temporary test runs");
  }
  const lock = await lease(runRoot);
  const cpPath = resolve(runRoot, "campaign-checkpoint.json"), progressPath = resolve(runRoot, "progress.json");
  let cp;
  const checkFrozen = async () => {
    check(sha(await readFile(planPath)) === sha(frozen.planBytes)
      && sha(await readFile(plan.input)) === sha(frozen.inputBytes)
      && sha(await readFile(plan.supervisor_job)) === sha(frozen.jobBytes), "Campaign plan/input/job drift");
    for (const path of frozen.bound) check(sha(await readFile(path)) === frozen.hashesByPath[path], `Campaign source drift: ${path}`);
  };
  const counts = () => ({ train: cp.outcomes.filter(row => row.kind === "QUALIFIED" && row.split === "train").length,
    validation: cp.outcomes.filter(row => row.kind === "QUALIFIED" && row.split === "validation").length });
  const targetMet = () => { const c = counts(); return c.train >= plan.targets.train && c.validation >= plan.targets.validation; };
  const save = async (status, outcome = null) => {
    await atomic(cpPath, sealed(cp));
    const outcomeCounts = Object.fromEntries(["QUALIFIED", "NO_LABEL", "VERIFY_BUDGET_UNKNOWN", "SKIPPED_QUOTA"]
      .map(kind => [kind, cp.outcomes.filter(row => row.kind === kind).length]));
    await atomic(progressPath, { identity, status, progress_units: cp.outcomes.length,
      qualified_samples: counts(), processed_inputs: cp.outcomes.length,
      attempted_inputs: cp.outcomes.filter(row => row.kind !== "SKIPPED_QUOTA").length,
      skipped_quota: cp.outcomes.filter(row => row.kind === "SKIPPED_QUOTA").length,
      unprocessed_inputs: positions.length - cp.outcomes.length, total_inputs: positions.length,
      attempt_starts: cp.outcomes.reduce((sum, row) => sum + row.attempts, 0) + (cp.active?.starts ?? 0),
      outcome_counts: outcomeCounts,
      campaign_outcome: outcome, deadline_epoch_ms: plan.deadline_epoch_ms });
  };
  const flag = async () => await exists(resolve(runRoot, "STOP")) ? "STOPPED"
    : await exists(resolve(runRoot, "PAUSE")) ? "PAUSED" : null;
  const shardFor = index => resolve(runRoot, "shards", String(index).padStart(6, "0"));
  const samplePath = (index, row) => resolve(shardFor(index), "samples", `${row.id}.json`);
  // The frozen producer validates the full source-bound sample before its
  // atomic sample write and emits this manifest only after its checkpoint is
  // complete. Verify that complete chain without re-running the teacher.
  const producerProof = async (index, row, expectedIdentity, inputHash, sampleHash, allowRunning = false) => {
    const shard = shardFor(index), loaded = await readDefensiveManifest(shard), manifest = loaded.manifest;
    check(manifest.identity === expectedIdentity && manifest.input_sha256 === inputHash
      && same(manifest.source_hashes, frozen.producerHashes) && manifest.samples.length === 1
      && manifest.samples[0].id === row.id && manifest.samples[0].split === row.split
      && manifest.samples[0].sha256 === sampleHash, "Producer manifest identity or sample drift");
    const sample = await readDefensiveSample(shard, manifest, manifest.samples[0]);
    check(sample.identity === expectedIdentity && sample.sourceStateHash === hashes[index]
      && same(sample.sourceState, row.state), "Producer manifest source mismatch");
    const checkpoint = unseal(await readJson(resolve(shard, "checkpoint.json")));
    const progress = await readJson(resolve(shard, "progress.json"));
    check(checkpoint.identity === expectedIdentity && checkpoint.units === 1
      && Array.isArray(checkpoint.completed) && checkpoint.completed.length === 1
      && checkpoint.completed[0].id === row.id && checkpoint.completed[0].split === row.split
      && checkpoint.completed[0].path === `samples/${row.id}.json` && checkpoint.completed[0].sha256 === sampleHash
      && progress.identity === expectedIdentity && (progress.status === "COMPLETE" || allowRunning && progress.status === "RUNNING")
      && progress.progress_units === 1
      && progress.completed_samples === 1 && progress.total_samples === 1,
    "Producer checkpoint/progress mismatch");
    return { method: "frozen_producer_completed_source_bound_check", manifest_sha256: loaded.manifestHash,
      checkpoint_sha256: sha(await readFile(resolve(shard, "checkpoint.json"))),
      progress_sha256: sha(await readFile(resolve(shard, "progress.json"))), producer_progress: progress.status };
  };
  const validateUnindexedSampleState = async (shard, row, expectedIdentity, sampleHash) => {
    const rawCheckpoint = await readJson(resolve(shard, "checkpoint.json"), true);
    const progress = await readJson(resolve(shard, "progress.json"), true);
    check(progress?.status !== "COMPLETE", "Completed producer is missing its committed manifest");
    if (!rawCheckpoint) { check(progress === null, "Unindexed sample has progress without checkpoint"); return; }
    const checkpoint = unseal(rawCheckpoint);
    check(checkpoint.identity === expectedIdentity && Array.isArray(checkpoint.completed)
      && checkpoint.units === checkpoint.completed.length && [0, 1].includes(checkpoint.units),
    "Unindexed producer checkpoint is invalid");
    if (checkpoint.units === 1) {
      const record = checkpoint.completed[0];
      check(record.id === row.id && record.split === row.split && record.path === `samples/${row.id}.json`
        && record.sha256 === sampleHash, "Unindexed producer sample/checkpoint mismatch");
    }
    if (progress) check(checkpoint.units === 1 && progress.identity === expectedIdentity
      && progress.status === "RUNNING" && progress.progress_units === 1
      && progress.completed_samples === 1 && progress.total_samples === 1, "Unindexed producer progress is invalid");
  };
  const verifyUnknownEvidence = async (index, input, record) => {
    const shard = shardFor(index), output = samplePath(index, input);
    check(record.reason === "VERIFICATION_BUDGET_UNKNOWN" && typeof record.detail === "string"
      && sha(await readFile(resolve(shard, "input.json"))) === record.shard_input_sha256,
    "Verification-unknown receipt or input changed");
    if (record.sample_sha256) check(sha(await readFile(output)) === record.sample_sha256, "Unknown sample changed");
    else check(!await exists(output), "Unexpected sample appeared for verification-unknown unit");
    for (const [key, file] of [["progress_sha256", "progress.json"], ["checkpoint_sha256", "checkpoint.json"], ["manifest_sha256", "manifest.json"]]) {
      if (Object.hasOwn(record, key)) {
        const path = resolve(shard, file);
        if (record[key] === null) check(!await exists(path), `Unknown evidence ${file} appeared`);
        else check(sha(await readFile(path)) === record[key], `Unknown evidence ${file} changed`);
      }
    }
  };
  const append = async (index, kind, details) => {
    const row = positions[index], record = { campaign_identity: identity, index, id: row.id, split: row.split,
      source_sha256: hashes[index], kind, attempts: cp.active?.starts ?? 0,
      attempt_history: cp.active?.history ?? [], ...details };
    const receiptPath = resolve(runRoot, "receipts", `${String(index).padStart(6, "0")}.json`);
    const existing = await readJson(receiptPath, true);
    if (existing) check(same(unseal(existing), record), "Campaign receipt changed");
    else await atomic(receiptPath, sealed(record));
    const faultMarker = resolve(runRoot, "fixture-interruption.json");
    if (fixtureFault && !await exists(faultMarker)) {
      await atomic(faultMarker, { index, receipt_sha256: sha(await readFile(receiptPath)), kind });
      process.kill(process.pid, "SIGKILL");
    }
    cp.outcomes.push({ ...record, receipt_sha256: sha(await readFile(receiptPath)) });
    cp.active = null;
    await save("RUNNING");
  };
  const verifyRecorded = async () => {
    check(Array.isArray(cp.outcomes) && cp.outcomes.length <= positions.length, "Invalid campaign outcome index");
    const seenQualified = { train: 0, validation: 0 };
    for (const [index, row] of cp.outcomes.entries()) {
      const input = positions[index], receiptPath = resolve(runRoot, "receipts", `${String(index).padStart(6, "0")}.json`);
      const bytes = await readFile(receiptPath), receipt = unseal(parse(bytes));
      const { receipt_sha256, ...record } = row;
      check(row.index === index && row.id === input.id && row.split === input.split && row.source_sha256 === hashes[index]
        && row.campaign_identity === identity && Number.isInteger(row.attempts)
        && (row.kind === "SKIPPED_QUOTA" ? row.attempts === 0 : row.attempts >= 1)
        && Array.isArray(row.attempt_history) && row.attempt_history.length === row.attempts
        && hex(receipt_sha256) && sha(bytes) === receipt_sha256 && same(receipt, record), "Campaign committed receipt drift");
      if (row.kind === "QUALIFIED") {
        check(sha(await readFile(samplePath(index, input))) === row.sample_sha256
          && sha(await readFile(resolve(shardFor(index), "input.json"))) === row.shard_input_sha256,
        "Previously verified campaign sample or input changed");
        if (row.qualification?.method === "frozen_producer_completed_source_bound_check") {
          const shard = shardFor(index);
          check(row.qualification.producer_progress === "COMPLETE"
            && sha(await readFile(resolve(shard, "manifest.json"))) === row.qualification.manifest_sha256
            && sha(await readFile(resolve(shard, "checkpoint.json"))) === row.qualification.checkpoint_sha256
            && sha(await readFile(resolve(shard, "progress.json"))) === row.qualification.progress_sha256,
          "Previously verified producer evidence changed");
        } else check(row.qualification?.method === "source_bound_replay_for_unindexed_sample",
          "Unknown sample qualification proof");
        seenQualified[row.split]++;
      }
      else if (row.kind === "NO_LABEL") check(sha(await readFile(resolve(shardFor(index), "incomplete-search.json")))
        === row.incomplete_sha256 && sha(await readFile(resolve(shardFor(index), "checkpoint.json"))) === row.checkpoint_sha256
        && sha(await readFile(resolve(shardFor(index), "progress.json"))) === row.progress_sha256
        && sha(await readFile(resolve(shardFor(index), "input.json"))) === row.shard_input_sha256,
      "Previously recorded no-label evidence changed");
      else if (row.kind === "VERIFY_BUDGET_UNKNOWN") await verifyUnknownEvidence(index, input, row);
      else check(row.kind === "SKIPPED_QUOTA" && seenQualified[row.split] >= plan.targets[row.split],
        "Unknown campaign outcome or premature quota skip");
    }
    check(cp.active === null || cp.active && cp.active.index === cp.outcomes.length
      && Number.isInteger(cp.active.starts) && cp.active.starts >= 1
      && cp.active.starts <= plan.max_interrupted_retries + 1 && Array.isArray(cp.active.history)
      && cp.active.history.length === cp.active.starts, "Invalid active campaign attempt");
  };
  async function publish() {
    check(targetMet(), "Cannot publish a campaign with unmet split targets");
    const selected = cp.outcomes.filter(row => row.kind === "QUALIFIED"), final = resolve(runRoot, "dataset"),
      staging = resolve(runRoot, "dataset-staging");
    let finalized = false;
    try { finalized = (await stat(final)).isDirectory(); } catch (error) { if (error.code !== "ENOENT") throw error; }
    const dataset = finalized ? final : staging;
    const datasetIdentity = sha(JSON.stringify({ schema: "lifeline-defensive-campaign-dataset-v1", campaign_identity: identity,
      selected: selected.map(row => ({ id: row.id, split: row.split, sample_sha256: row.sample_sha256 })) }));
    const records = [], lineage = [];
    for (const row of selected) {
      await checkFrozen();
      if (Date.now() >= plan.deadline_epoch_ms) throw DEADLINE;
      const originalBytes = await readFile(samplePath(row.index, positions[row.index]));
      check(sha(originalBytes) === row.sample_sha256, "Verified sample changed before publication");
      const original = unseal(parse(originalBytes)), updated = { ...original, identity: datasetIdentity };
      check(same(updated.label, original.label) && same(updated.sourceState, original.sourceState)
        && updated.sourceStateHash === original.sourceStateHash, "Campaign repackaging changed label/source");
      const path = `samples/${row.id}.json`, absolute = resolve(dataset, path), prior = await readJson(absolute, true);
      if (prior) check(same(unseal(prior), updated), "Existing campaign dataset sample drift");
      else await atomic(absolute, sealed(updated));
      const outputHash = sha(await readFile(absolute));
      records.push({ id: row.id, split: row.split, path, sha256: outputHash });
      lineage.push({ id: row.id, source_sha256: row.source_sha256, shard_identity: row.shard_identity,
        shard_input_sha256: row.shard_input_sha256, original_sample_sha256: row.sample_sha256,
        qualification: row.qualification, output_sample_sha256: outputHash });
    }
    const manifest = { schema: "lifeline-defensive-training-dataset-v1", identity: datasetIdentity,
      contract: DEFENSIVE_TRAINING_CONTRACT, source_hashes: frozen.producerHashes, input_sha256: sha(frozen.inputBytes),
      samples: records, status: "COMPLETE_DATA_NOT_TRAINED", minimumCompletedDepth: 3,
      campaign_provenance: { schema: "lifeline-defensive-campaign-dataset-v1", campaign_identity: identity,
        semantics: "qualified subset repackaged from individually validated producer samples; only wrapper identity changed", lineage },
      limitations: "Campaign-selected subset; failed and unattempted inputs remain in the campaign ledger; not trained or strength verified." };
    const manifestPath = resolve(dataset, "manifest.json"), prior = await readJson(manifestPath, true);
    if (prior) check(same(prior, manifest), "Existing campaign manifest drift");
    else await atomic(manifestPath, manifest);
    // These are exactly the current consumer's manifest/sample/split checks.
    // Source-bound teacher replay was completed once before each immutable
    // receipt; identical label/source/features make another replay redundant.
    const consumer = await readDefensiveManifest(dataset), values = [];
    for (const record of consumer.manifest.samples) values.push(await readDefensiveSample(dataset, consumer.manifest, record));
    checkDefensiveSplits(values);
    if (Date.now() >= plan.deadline_epoch_ms) throw DEADLINE;
    if (!finalized) await rename(staging, final);
    cp.dataset = { manifest_sha256: consumer.manifestHash, identity: datasetIdentity, count: records.length };
  }
  try {
    const prior = await readJson(cpPath, true);
    cp = prior ? unseal(prior) : { schema: "lifeline-defensive-campaign-checkpoint-v1", identity,
      outcomes: [], active: null, dataset: null };
    check(cp.identity === identity && cp.schema === "lifeline-defensive-campaign-checkpoint-v1", "Campaign identity drift");
    await checkFrozen();
    await verifyRecorded();
    while (true) {
      const requested = await flag();
      if (requested) { await save(requested, requested); return 75; }
      if (Date.now() >= plan.deadline_epoch_ms) { await save("STOPPED", "BUDGET_EXHAUSTED_PARTIAL"); return 75; }
      if (targetMet()) {
        await publish();
        await save("COMPLETE", "TARGET_MET_DATASET_READY_NOT_TRAINED"); return 0;
      }
      if (cp.outcomes.length >= positions.length) { await save("STOPPED", "PLAN_EXHAUSTED_PARTIAL"); return 75; }
      const index = cp.outcomes.length, row = positions[index], shard = shardFor(index);
      if (!cp.active && counts()[row.split] >= plan.targets[row.split]) {
        await append(index, "SKIPPED_QUOTA", { reason: "SPLIT_TARGET_REACHED" });
        continue;
      }
      const resumedActive = cp.active !== null;
      if (!cp.active) cp.active = { index, starts: 1,
        history: [{ attempt: 1, started_epoch_ms: Date.now(), outcome: "STARTED" }] };
      await save("RUNNING");
      await mkdir(shard, { recursive: true });
      const input = resolve(shard, "input.json"), inputBytes = Buffer.from(`${JSON.stringify([row])}\n`);
      if (await exists(input)) check(sha(await readFile(input)) === sha(inputBytes), "Shard input drift");
      else await atomic(input, [row]);
      // atomic JSON adds a newline; the compiler hashes actual input bytes.
      // Use the same bytes in the producer identity for both fresh and resumed shards.
      const actualInput = await readFile(input);
      check(same(parse(actualInput), [row]), "Shard input changed");
      const producerInputHash = sha(actualInput);
      const settings = { maxNodes: plan.limits.maxNodes, timeMs: plan.limits.timeMs };
      const expectedIdentity = sha(JSON.stringify({ source_hashes: frozen.producerHashes, input_sha256: producerInputHash,
        settings, contract: DEFENSIVE_TRAINING_CONTRACT }));
      const output = samplePath(index, row);
      const runProducer = () => defensiveDataMain(["--input", input, "--run-root", shard, "--max-new-units", "1",
        "--max-nodes-per-label", String(settings.maxNodes), "--time-ms-per-label", String(settings.timeMs),
        "--max-verification-nodes-per-label", String(plan.limits.maxVerificationNodes),
        "--verification-time-ms-per-label", String(plan.limits.verificationTimeMs)]);
      const receiptPath = resolve(runRoot, "receipts", `${String(index).padStart(6, "0")}.json`);
      const unindexedReceipt = await readJson(receiptPath, true);
      if (unindexedReceipt) {
        const record = unseal(unindexedReceipt);
        check(record.campaign_identity === identity && record.index === index && record.id === row.id
          && record.split === row.split && record.source_sha256 === hashes[index]
          && Number.isInteger(record.attempts) && record.attempts >= 1
          && Array.isArray(record.attempt_history) && record.attempt_history.length === record.attempts
          && ["QUALIFIED", "NO_LABEL", "VERIFY_BUDGET_UNKNOWN"].includes(record.kind),
        "Unindexed campaign receipt identity drift");
        if (record.kind === "QUALIFIED") check(record.shard_identity === expectedIdentity
          && record.shard_input_sha256 === producerInputHash && sha(await readFile(output)) === record.sample_sha256,
        "Unindexed verified sample drift");
        if (record.kind === "QUALIFIED" && record.qualification?.method === "frozen_producer_completed_source_bound_check") {
          check(record.qualification.producer_progress === "COMPLETE"
            && sha(await readFile(resolve(shard, "manifest.json"))) === record.qualification.manifest_sha256
            && sha(await readFile(resolve(shard, "checkpoint.json"))) === record.qualification.checkpoint_sha256
            && sha(await readFile(resolve(shard, "progress.json"))) === record.qualification.progress_sha256,
          "Unindexed producer evidence drift");
        } else if (record.kind === "QUALIFIED") check(record.qualification?.method === "source_bound_replay_for_unindexed_sample",
          "Unindexed sample qualification proof missing");
        if (record.kind === "NO_LABEL") check(record.shard_identity === expectedIdentity
          && record.shard_input_sha256 === producerInputHash
          && sha(await readFile(resolve(shard, "incomplete-search.json"))) === record.incomplete_sha256
          && sha(await readFile(resolve(shard, "checkpoint.json"))) === record.checkpoint_sha256
          && sha(await readFile(resolve(shard, "progress.json"))) === record.progress_sha256,
        "Unindexed no-label evidence drift");
        if (record.kind === "VERIFY_BUDGET_UNKNOWN") await verifyUnknownEvidence(index, row, record);
        cp.outcomes.push({ ...record, receipt_sha256: sha(await readFile(receiptPath)) });
        cp.active = null;
        await save("RUNNING");
        continue;
      }
      let code;
      if (await exists(output)) { code = 0; cp.active.history.at(-1).outcome = "RECOVERED_SAMPLE"; }
      else if ((await readJson(resolve(shard, "progress.json"), true))?.status === "NO_LABEL_INCOMPLETE_SEARCH") {
        code = 78; cp.active.history.at(-1).outcome = "RECOVERED_NO_LABEL";
      }
      else {
        if (resumedActive) {
          check(cp.active.starts <= plan.max_interrupted_retries, "Campaign interrupted retry limit reached");
          cp.active.history.at(-1).outcome = "INTERRUPTED_OR_UNKNOWN";
          cp.active.history.at(-1).observed_epoch_ms = Date.now();
          cp.active.starts++;
          cp.active.history.push({ attempt: cp.active.starts, started_epoch_ms: Date.now(), outcome: "STARTED" });
          await save("RUNNING");
        }
        try { code = await runProducer(); }
        catch (error) {
          if (/verification budget insufficient or unknown|Reply search verification budget insufficient/.test(error.message)) {
            cp.active.history.at(-1).outcome = "VERIFICATION_BUDGET_UNKNOWN";
            cp.active.history.at(-1).finished_epoch_ms = Date.now();
            await append(index, "VERIFY_BUDGET_UNKNOWN", { reason: "VERIFICATION_BUDGET_UNKNOWN", detail: error.message,
              shard_identity: expectedIdentity, shard_input_sha256: producerInputHash,
              progress_sha256: await exists(resolve(shard, "progress.json"))
                ? sha(await readFile(resolve(shard, "progress.json"))) : null,
              checkpoint_sha256: await exists(resolve(shard, "checkpoint.json"))
                ? sha(await readFile(resolve(shard, "checkpoint.json"))) : null });
            continue;
          }
          throw error;
        }
        cp.active.history.at(-1).outcome = `PRODUCER_EXIT_${code}`;
      }
      const manifestFaultMarker = resolve(runRoot, "fixture-manifest-gap.json");
      if (fixtureManifestGap && code === 0 && await exists(resolve(shard, "manifest.json")) && !await exists(manifestFaultMarker)) {
        // Recreate the producer's legitimate crash boundary: manifest exists,
        // checkpoint has the sample, but final progress write has not landed.
        const progress = await readJson(resolve(shard, "progress.json"));
        check(progress.status === "COMPLETE" && progress.progress_units === 1, "Invalid manifest-gap fixture");
        await atomic(resolve(shard, "progress.json"), { ...progress, status: "RUNNING" });
        await atomic(manifestFaultMarker, { index, sample_sha256: sha(await readFile(output)) });
        process.kill(process.pid, "SIGKILL");
      }
      const missingManifestMarker = resolve(runRoot, "fixture-missing-manifest.json");
      if (fixtureMissingManifest && code === 0 && await exists(resolve(shard, "manifest.json")) && !await exists(missingManifestMarker)) {
        const sampleHash = sha(await readFile(output));
        await unlink(resolve(shard, "manifest.json"));
        await atomic(missingManifestMarker, { index, sample_sha256: sampleHash });
        process.kill(process.pid, "SIGKILL");
      }
      if (cp.active.history.at(-1).outcome.startsWith("RECOVERED_"))
        cp.active.history.at(-1).observed_epoch_ms = Date.now();
      else cp.active.history.at(-1).finished_epoch_ms = Date.now();
      await checkFrozen();
      if (code === 0) {
        const bytes = await readFile(output), value = unseal(parse(bytes));
        check(value.id === row.id && value.split === row.split && value.identity === expectedIdentity
          && value.sourceStateHash === hashes[index] && same(value.sourceState, row.state), "Shard sample source/identity drift");
        let qualification;
        try {
          if (await exists(resolve(shard, "manifest.json"))) {
            qualification = await producerProof(index, row, expectedIdentity, producerInputHash, sha(bytes), true);
            if (qualification.producer_progress === "RUNNING") {
              check(resumedActive && cp.active.starts <= plan.max_interrupted_retries,
                "Incomplete producer finalization cannot be adopted without bounded recovery");
              cp.active.history.at(-1).outcome = "INTERRUPTED_OR_UNKNOWN";
              cp.active.history.at(-1).observed_epoch_ms = Date.now();
              cp.active.starts++;
              cp.active.history.push({ attempt: cp.active.starts, started_epoch_ms: Date.now(), outcome: "PRODUCER_RECOVERY_STARTED" });
              await save("RUNNING");
              const recoveredCode = await runProducer();
              check(recoveredCode === 0, `Producer finalization returned ${recoveredCode}`);
              cp.active.history.at(-1).outcome = "PRODUCER_RECOVERY_EXIT_0";
              cp.active.history.at(-1).finished_epoch_ms = Date.now();
              qualification = await producerProof(index, row, expectedIdentity, producerInputHash, sha(bytes));
            }
          } else {
            await validateUnindexedSampleState(shard, row, expectedIdentity, sha(bytes));
            assertSourceBoundDefensiveSample(value, { maxVerificationNodes: plan.limits.maxVerificationNodes,
              verificationTimeMs: plan.limits.verificationTimeMs });
            qualification = { method: "source_bound_replay_for_unindexed_sample" };
          }
        }
        catch (error) {
          if (/verification budget insufficient or unknown|Reply search verification budget insufficient/.test(error.message)) {
            await append(index, "VERIFY_BUDGET_UNKNOWN", { reason: "VERIFICATION_BUDGET_UNKNOWN", detail: error.message,
              sample_sha256: sha(bytes), shard_identity: expectedIdentity, shard_input_sha256: producerInputHash });
            continue;
          }
          throw error;
        }
        await append(index, "QUALIFIED", { sample_sha256: sha(bytes), shard_identity: value.identity,
          shard_input_sha256: producerInputHash, qualification });
      } else if (code === 78) {
        const incomplete = await readJson(resolve(shard, "incomplete-search.json"));
        const progress = await readJson(resolve(shard, "progress.json"));
        const state = unseal(await readJson(resolve(shard, "checkpoint.json")));
        check(progress.identity === expectedIdentity && progress.status === "NO_LABEL_INCOMPLETE_SEARCH" && progress.progress_units === 0
          && state.identity === expectedIdentity && state.units === 0 && Array.isArray(state.completed) && state.completed.length === 0
          && incomplete.identity === expectedIdentity && incomplete.sampleId === row.id && incomplete.label === null
          && incomplete.search?.complete === false && incomplete.search.completedDepth === 0
          && ((incomplete.status === "NO_LABEL_INCOMPLETE_SEARCH" && incompleteReasons.includes(incomplete.search.incompleteReason))
            || (incomplete.status === "NO_LABEL_INSUFFICIENT_ACTUAL_DEPTH" && incomplete.search.incompleteReason === "INSUFFICIENT_ACTUAL_DEPTH")),
        "Invalid shard no-label evidence");
        await append(index, "NO_LABEL", { worker_status: incomplete.status, reason: incomplete.search.incompleteReason,
          incomplete_sha256: sha(await readFile(resolve(shard, "incomplete-search.json"))),
          checkpoint_sha256: sha(await readFile(resolve(shard, "checkpoint.json"))),
          progress_sha256: sha(await readFile(resolve(shard, "progress.json"))),
          shard_input_sha256: producerInputHash, shard_identity: expectedIdentity });
      } else if (code === 75) {
        const paused = await flag();
        if (paused) { await save(paused, paused); return 75; }
        throw new Error("Shard yielded unexpectedly; preserve active evidence for recovery");
      } else throw new Error(`Unexpected defensive compiler exit ${code}`);
    }
  } catch (error) {
    if (error === DEADLINE) { if (cp) await save("STOPPED", "BUDGET_EXHAUSTED_PARTIAL"); return 75; }
    // Preserve checkpoint and progress bytes on corruption or source drift.
    // The existing supervisor classifies this nonzero exit as fatal.
    await atomic(resolve(runRoot, `campaign-rejection-${Date.now()}.json`), {
      status: "FATAL", reason: "EVIDENCE_OR_CONFIGURATION_ERROR", error: String(error?.message ?? error),
      campaign_identity: identity, time_epoch_ms: Date.now() });
    throw error;
  } finally { await new Promise(done => lock.close(done)); }
}

try {
  const option = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; };
  check(option("--plan") && option("--run-root"), "Use --plan ABSOLUTE_PLAN --run-root ABSOLUTE_RUN_ROOT");
  check(isAbsolute(option("--plan")) && isAbsolute(option("--run-root")), "Campaign paths must be absolute");
  process.exitCode = await campaignMain(resolve(option("--plan")), resolve(option("--run-root")));
} catch (error) { process.stderr.write(`${error.stack}\n`); process.exitCode = 78; }
