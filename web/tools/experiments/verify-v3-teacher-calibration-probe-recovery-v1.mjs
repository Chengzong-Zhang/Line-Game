// Bounded synthetic supervision tests. No policy inference or real game creation.
// This receipt is deliberately separate from the real-native-core recovery check.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, rename, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, seal, unseal, atomic, immutable } from '../multiplayer-data-lib.mjs';
import { ROOT, CORE, prepare, hashFile, implementationHashes, runtimeSourceHashes } from './v3-teacher-calibration-probe-v1.mjs';

const SELF = fileURLToPath(import.meta.url);
const sleep = ms => new Promise(done => setTimeout(done, ms));
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const exists = async path => Boolean(await readFile(path).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)));
export async function verifyProbeRecovery({ output, artifactRoot } = {}) {
  const started = Date.now(), deadline = started + 60000;
  if (output) assert(!await exists(resolve(output)), 'Verification output must be fresh; preserve old receipts');
  const implementations = await implementationHashes(), sources = await runtimeSourceHashes();
  const base = resolve(artifactRoot ?? resolve(ROOT, 'local_artifacts/multiplayer-20261023'));
  await mkdir(base, { recursive: true });
  const root = await mkdtemp(resolve(base, 'v3-cost-recovery-'));
  const worker = resolve(ROOT, 'web/tools/experiments/v3-teacher-calibration-probe-v1.mjs');
  const launcher = resolve(ROOT, 'web/tools/experiments/v3-teacher-calibration-probe-launch-v1.mjs');
  const guard = resolve(ROOT, 'web/tools/multiplayer-data-deadline-guard.mjs');
  const children = new Set(), runs = new Set(), supervisedPids = new Set(), checks = [], cases = [];
  let failed = null;
  const execute = async (args, env = {}, executable = process.execPath) => {
    assert(Date.now() < deadline, 'Synthetic gate outer 60-second envelope exhausted');
    return new Promise((done, fail) => {
      const child = spawn(executable, args, { cwd: ROOT, windowsHide: true, env: { ...process.env, ...env } });
      children.add(child); let stdout = '', stderr = '';
      const timer = setTimeout(() => child.kill(), Math.max(1, Math.min(20000, deadline - Date.now())));
      child.stdout.on('data', value => { stdout += value; }); child.stderr.on('data', value => { stderr += value; });
      child.once('error', error => { clearTimeout(timer); children.delete(child); fail(error); });
      child.once('close', code => { clearTimeout(timer); children.delete(child); done({ code, stdout, stderr }); });
    });
  };
  const until = async (test, maximum = 12000) => {
    const end = Math.min(deadline, Date.now() + maximum);
    while (!await test()) { assert(Date.now() < end, 'Bounded synthetic wait exhausted'); await sleep(50); }
  };
  const state = async run => { const raw = await json(resolve(run, 'supervisor-state.json'), true); return raw ? unseal(raw) : null; };
  const collectOwnedPids = async () => {
    for (const run of runs) {
      const current = await state(run);
      if (Number.isInteger(current?.supervisor_pid)) supervisedPids.add(current.supervisor_pid);
      const guardRaw = await json(resolve(run, 'original-deadline-guard.json'), true);
      if (guardRaw) {
        const receipt = unseal(guardRaw); assert.equal(receipt.run, run);
        assert.equal(receipt.supervisorIdentity, current.identity); supervisedPids.add(receipt.pid);
      }
      for (const name of await readdir(run)) if (/^worker-\d+\.(?:launch|exit)\.json$/.test(name)) {
        const receipt = await json(resolve(run, name)); assert.equal(receipt.identity, current.identity);
        for (const field of ['host_pid', 'worker_pid']) if (Number.isInteger(receipt[field])) supervisedPids.add(receipt[field]);
      }
    }
    return [...supervisedPids];
  };
  const stopAndReapOwned = async () => {
    for (const run of runs) {
      const current = await state(run).catch(() => null);
      if (current && !['COMPLETE', 'FATAL', 'RETRY_EXHAUSTED', 'STOPPED', 'BUDGET_EXHAUSTED'].includes(current.status))
        await writeFile(resolve(run, 'STOP'), 'Synthetic gate cleanup.\n').catch(() => {});
    }
    for (const child of children) child.kill();
    await collectOwnedPids().catch(() => {});
    for (const pid of supervisedPids) if (alive(pid)) { try { process.kill(pid, 'SIGKILL'); } catch {} }
    while (Date.now() < deadline && [...supervisedPids].some(alive)) await sleep(25);
    return [...supervisedPids].filter(alive);
  };
  const make = async (name, changes = {}) => {
    const configPath = resolve(root, `${name}.config.json`), run = resolve(root, name);
    const config = { schema: 'lifeline-v3-calibration-cost-config-v1', recoveryFixture: true,
      scope: 'synthetic-supervision-only', maxWallSeconds: 20, stopNewStepsAfterSeconds: 12,
      fixtureSteps: 24, fixtureDelayMs: 40, ...changes };
    await writeFile(configPath, `${JSON.stringify(config)}\n`, { flag: 'wx' });
    await prepare(run, configPath); runs.add(run); return run;
  };
  const directBudget = async (run, expired = false) => {
    const protocol = unseal(await json(resolve(run, 'protocol.json'))), created = Date.now() - (expired ? 21000 : 0);
    await atomic(resolve(run, 'absolute-budget.json'), seal({ schema: 'lifeline-absolute-budget-v1',
      createdEpochMs: created, originalDeadlineEpochMs: created + protocol.config.maxWallSeconds * 1000,
      budgetMinutes: protocol.config.maxWallSeconds / 60, noResumeBudgetExtension: true,
      jobSha256: await hashFile(resolve(run, 'supervised-job.json')),
      protocolSha256: await hashFile(resolve(run, 'protocol.json')), guardSha256: await hashFile(guard) }));
  };
  const direct = run => execute([worker, 'run', '--root', run], { LIFELINE_SUPERVISOR_ATTEMPT: 'synthetic-direct-contract-test' });
  const launch = async (run, resume = false) => {
    const result = await execute([launcher, '--root', run, ...(resume ? ['--resume'] : [])]);
    assert.equal(result.code, 0, result.stderr);
    const receipt = JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
    for (const key of ['supervisorPid', 'workerPid', 'guardPid']) if (receipt[key]) supervisedPids.add(receipt[key]);
    return receipt;
  };
  // This is an independent timer in the test process; blocked worker CPU cannot delay it.
  const emergency = setTimeout(async () => {
    for (const run of runs) await writeFile(resolve(run, 'STOP'), 'Synthetic outer envelope reached.\n').catch(() => {});
    for (const child of children) child.kill();
    await collectOwnedPids().catch(() => {});
    // Only PIDs acknowledged by these newly-created fixture runs may be reaped.
    for (const pid of supervisedPids) if (alive(pid)) { try { process.kill(pid, 'SIGKILL'); } catch {} }
  }, 60000);
  try {
    const run = await make('crash-pause', { fixtureCrashAfterRecord: 2 });
    const first = await launch(run), budgetBytes = await readFile(resolve(run, 'absolute-budget.json'));
    const duplicate = await execute([launcher, '--root', run]);
    assert.notEqual(duplicate.code, 0); assert(!await exists(resolve(run, 'STOP')));
    checks.push('duplicate-launch-rejected-without-stopping-active-worker');
    await until(async () => {
      const current = await state(run);
      return current?.abnormal_exits === 1 && current.progress_units > 2 && Number.isInteger(current.worker_pid);
    });
    const duplicateWorker = await direct(run); assert.notEqual(duplicateWorker.code, 0);
    assert.match(duplicateWorker.stderr, /EADDRINUSE/); checks.push('worker-lease-rejects-direct-duplicate');
    await writeFile(resolve(run, 'PAUSE'), 'Explicit synthetic pause.\n');
    await until(async () => (await state(run))?.status === 'PAUSED');
    const paused = await state(run); assert(paused.progress_units > 0 && paused.progress_units < 24);
    const prefix = await json(resolve(run, 'checkpoint.json'));
    const prefixSha = await hashFile(resolve(run, `steps/${String(paused.progress_units - 1).padStart(5, '0')}.json`));
    const resumed = await launch(run, true); assert.notEqual(first.supervisorPid, resumed.supervisorPid);
    assert.deepEqual(await readFile(resolve(run, 'absolute-budget.json')), budgetBytes);
    await until(async () => (await state(run))?.status === 'COMPLETE');
    const complete = await state(run), cp = unseal(await json(resolve(run, 'checkpoint.json')));
    assert.equal(cp.fixtureCount, 24); assert.equal(cp.sequence, 24); assert.equal(complete.abnormal_exits, 1);
    assert.equal(await hashFile(resolve(run, `steps/${String(paused.progress_units - 1).padStart(5, '0')}.json`)), prefixSha);
    const receipt = unseal(await json(resolve(run, 'observation.json')));
    assert.equal(receipt.fixture, true); assert.equal(receipt.nativeOutcome, null); assert.equal(receipt.naturalTerminal, false);
    assert.equal(receipt.stepRefs.length, 24); assert.equal(unseal(prefix).sequence, paused.progress_units);
    checks.push('durable-orphan-record-recovered-once', 'pause-resume-preserves-original-budget-bytes', 'completed-prefix-preserved-on-resume');
    const completeBefore = await hashFile(resolve(run, 'observation.json'));
    await launch(run); assert.equal(await hashFile(resolve(run, 'observation.json')), completeBefore);
    checks.push('completed-launch-reuses-verified-observation');
    cases.push({ name: 'crash-pause-resume', attempts: complete.attempts, abnormalExits: complete.abnormal_exits,
      pausedProgress: paused.progress_units, finalProgress: complete.progress_units });

    const corrupt = await make('corrupt', { fixtureSteps: 2, fixtureDelayMs: 0 }); await directBudget(corrupt);
    const control = await direct(corrupt); assert.equal(control.code, 0, control.stderr);
    const cpPath = resolve(corrupt, 'checkpoint.json'), cpBytes = await readFile(cpPath), bad = unseal(JSON.parse(cpBytes));
    bad.fixtureCount++;
    await atomic(cpPath, seal(bad));
    const corruptResult = await direct(corrupt); assert.equal(corruptResult.code, 78);
    await writeFile(cpPath, cpBytes);
    const missing = resolve(corrupt, 'steps/00000.json'), preserved = resolve(corrupt, 'steps/00000.fixture-preserved');
    await rename(missing, preserved);
    const gapResult = await direct(corrupt); assert.equal(gapResult.code, 78); assert.match(gapResult.stderr, /journal has a gap/);
    await rename(preserved, missing);
    const frozenCore = resolve(corrupt, 'frozen', CORE);
    await writeFile(frozenCore, '\n// Deliberate local-fixture source drift. Expected hashes remain frozen.\n', { flag: 'a' });
    const sourceResult = await direct(corrupt); assert.equal(sourceResult.code, 78); assert.match(sourceResult.stderr, /Frozen V3 snapshot drift/);
    checks.push('resealed-checkpoint-corruption-fatal', 'journal-gap-fatal', 'frozen-source-drift-fatal-without-rehash');

    const expired = await make('expired', { fixtureSteps: 1, fixtureDelayMs: 0 }); await directBudget(expired, true);
    const expiredResult = await direct(expired); assert.equal(expiredResult.code, 75);
    assert.equal(unseal(await json(resolve(expired, 'checkpoint.json'))).sequence, 0);
    assert(!await exists(resolve(expired, 'observation.json')));
    const stopped = await make('stopped', { fixtureSteps: 1, fixtureDelayMs: 0 }); await directBudget(stopped);
    await writeFile(resolve(stopped, 'STOP'), 'Explicit synthetic stop.\n');
    const stopResult = await direct(stopped); assert.equal(stopResult.code, 75);
    assert.equal(unseal(await json(resolve(stopped, 'checkpoint.json'))).sequence, 0);
    assert(!await exists(resolve(stopped, 'observation.json')));
    checks.push('expired-budget-executes-no-step', 'explicit-stop-executes-no-step');

    const blocking = await make('synchronous-block', { maxWallSeconds: 12, stopNewStepsAfterSeconds: 2,
      fixtureSteps: 3, fixtureDelayMs: 0, fixtureBlockAt: 1 });
    const blockLaunch = await launch(blocking), blockBudget = unseal(await json(resolve(blocking, 'absolute-budget.json')));
    await until(async () => (await state(blocking))?.status === 'STOPPED');
    const blockedState = await state(blocking);
    assert(blockedState.updated_epoch_ms < blockBudget.originalDeadlineEpochMs, 'Unresponsive worker was not stopped before original deadline');
    const blockCp = unseal(await json(resolve(blocking, 'checkpoint.json'))); assert.equal(blockCp.sequence, 1);
    assert(!await exists(resolve(blocking, 'observation.json')));
    const exit = await json(resolve(blocking, `worker-${blockedState.attempts}.exit.json`));
    assert.equal(exit.cancelled, 'STOPPED'); assert.notEqual(exit.exit_code, 0);
    await until(async () => !alive(exit.worker_pid));
    assert.equal(blockLaunch.stopMarkerAtEpochMs, blockBudget.originalDeadlineEpochMs - 10000);
    const rejectedResume = await execute([launcher, '--root', blocking, '--resume']); assert.notEqual(rejectedResume.code, 0);
    checks.push('synchronous-worker-reaped-before-original-deadline', 'stop-is-not-resumable', 'unfinished-work-has-no-outcome');
    cases.push({ name: 'synchronous-block', savedSteps: blockCp.sequence, exitCode: exit.exit_code, signal: exit.signal,
      stopMarkerAtEpochMs: blockLaunch.stopMarkerAtEpochMs, stoppedAtEpochMs: blockedState.updated_epoch_ms,
      originalDeadlineEpochMs: blockBudget.originalDeadlineEpochMs });
    const outerScript = resolve(ROOT, 'web/tools/experiments/run-v3-teacher-calibration-cost-v1.ps1');
    for (const blockingCase of [false, true]) {
      const outerRun = await make(blockingCase ? 'outer-forced' : 'outer-complete', { fixtureSteps: 3,
        fixtureDelayMs: 0, ...(blockingCase ? { fixtureBlockAt: 1 } : {}) });
      const outerOutput = resolve(root, blockingCase ? 'outer-forced.json' : 'outer-complete.json');
      const outerArguments = ['-NoProfile', '-File', outerScript, '-RunRoot', outerRun,
        '-ExpectedProtocolSha256', await hashFile(resolve(outerRun, 'protocol.json')), '-Out', outerOutput, '-Fixture'];
      const pendingOuter = execute(outerArguments, {}, 'pwsh');
      if (blockingCase) {
        await until(async () => {
          const saved = await json(resolve(outerRun, 'checkpoint.json'), true);
          return saved && unseal(saved).sequence === 1;
        }, 3000);
        const duplicateOutput = resolve(root, 'outer-active-duplicate.json');
        const duplicateArguments = [...outerArguments]; duplicateArguments[duplicateArguments.indexOf('-Out') + 1] = duplicateOutput;
        const duplicateOuter = await execute(duplicateArguments, {}, 'pwsh'); assert.notEqual(duplicateOuter.code, 0);
        const rejected = await json(duplicateOutput);
        assert.equal(rejected.dispatched, false); assert.equal(rejected.stopSent, false);
        assert.equal(rejected.forcedReap, false); assert.deepEqual(rejected.ownedProcesses, []);
      }
      const execution = await pendingOuter;
      assert.equal(execution.code, 0, execution.stderr);
      const result = await json(outerOutput);
      assert.equal(result.fixture, true); assert.equal(result.maximumTotalWallMs, 6000);
      assert.equal(result.stopAtMs, 2000); assert.equal(result.forcedReapAtMs, 4000);
      assert.equal(result.outerSha256, implementations[outerScript]);
      assert.equal(result.sourcesUnchanged, true); assert.equal(result.residualCount, 0);
      assert(result.elapsedBeforeReportWriteMs < 6000);
      assert.equal(result.status, blockingCase ? 'STOPPED_SYNTHETIC_OUTER_WITH_PREFIX' : 'COMPLETE_SYNTHETIC_OUTER');
      assert.equal(result.forcedReap, blockingCase); assert.equal(result.savedProgress, blockingCase ? 1 : 3);
      if (blockingCase) assert(!await exists(resolve(outerRun, 'observation.json')));
      cases.push({ name: blockingCase ? 'outer-forced' : 'outer-complete', status: result.status,
        totalWallMs: result.elapsedBeforeReportWriteMs, forcedReap: result.forcedReap, residualCount: result.residualCount });
      if (!blockingCase) {
        const stopPath = resolve(outerRun, 'STOP');
        const beforeStop = await readFile(stopPath).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
        const duplicateOutput = resolve(root, 'outer-existing-duplicate.json');
        const duplicateArguments = [...outerArguments]; duplicateArguments[duplicateArguments.indexOf('-Out') + 1] = duplicateOutput;
        const duplicateOuter = await execute(duplicateArguments, {}, 'pwsh'); assert.notEqual(duplicateOuter.code, 0);
        const rejected = await json(duplicateOutput);
        assert.equal(rejected.dispatched, false); assert.equal(rejected.stopSent, false);
        assert.equal(rejected.forcedReap, false); assert.deepEqual(rejected.ownedProcesses, []);
        assert.deepEqual(await readFile(stopPath).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)), beforeStop);
      }
    }
    checks.push('same-outer-normal-completion-fixture', 'same-outer-forced-reap-fixture', 'outer-fixture-budget-distinct-from-real-60s',
      'duplicate-active-outer-never-dispatches-stops-or-reaps', 'existing-run-outer-rejection-preserves-stop-bytes');
    assert.deepEqual(await implementationHashes(), implementations); assert.deepEqual(await runtimeSourceHashes(), sources);
    await until(async () => !(await collectOwnedPids()).some(alive), 3000);
    const ownedPids = await collectOwnedPids(), residualPids = ownedPids.filter(alive);
    assert.deepEqual(residualPids, []); checks.push('all-fixture-supervisor-host-worker-guard-processes-exited');
    const proof = seal({ schema: 'lifeline-v3-calibration-probe-recovery-v1', status: 'PASS_SYNTHETIC_V3_PROBE_SUPERVISION',
      fixture: true, sourceHashesUnchanged: true, nodeVersion: process.version, implementationHashes: implementations,
      runtimeSourceHashes: sources, checks, cases, elapsedMs: Date.now() - started, maxWallMs: 60000,
      realCoreRecoveryVerified: false, nativeGamesPlayed: 0, costCalibrationComplete: false,
      artifactRoot: root, verifierSha256: await hashFile(SELF), ownedPids, residualPids, residualCount: 0 });
    assert(proof.elapsedMs < 60000); if (output) await immutable(resolve(output), proof); return proof;
  } catch (error) {
    failed = error;
    const residualPids = await stopAndReapOwned();
    if (output) await immutable(resolve(output), seal({ schema: 'lifeline-v3-calibration-probe-recovery-v1',
      status: 'FAIL_SYNTHETIC_V3_PROBE_SUPERVISION', fixture: true, error: error.message,
      checks, cases, elapsedMs: Date.now() - started, artifactRoot: root,
      implementationHashes: implementations, runtimeSourceHashes: sources,
      ownedPids: [...supervisedPids], residualPids, residualCount: residualPids.length }));
    throw error;
  } finally {
    clearTimeout(emergency);
    for (const child of children) child.kill();
    // Reap only this test's acknowledged descendants if cleanup could not finish cooperatively.
    if (failed || Date.now() >= deadline) await stopAndReapOwned();
  }
}
if (process.argv[1] && resolve(process.argv[1]) === SELF) {
  const index = process.argv.indexOf('--out');
  try { assert(index >= 0 && process.argv[index + 1], 'Explicit --out required');
    console.log(JSON.stringify(await verifyProbeRecovery({ output: process.argv[index + 1] })));
  } catch (error) { console.error(error.stack); process.exitCode = 1; }
}
