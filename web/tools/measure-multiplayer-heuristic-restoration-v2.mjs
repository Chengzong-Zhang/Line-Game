// Bounded actual-inheritance preflight. Never computes a new rollout cell.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha, unseal, json } from './multiplayer-data-lib.mjs';
import { FLAGS, schema, hashValue } from './multiplayer-heuristic-distillation-unqualified-lib-v2.mjs';

const SELF = fileURLToPath(import.meta.url), ROOT = resolve(dirname(SELF), '../..');
assert(process.argv[2] && process.argv[3], 'Expected recovery receipt and new output receipt paths');
const recoveryPath = resolve(process.argv[2]), output = resolve(process.argv[3]);
const throughLauncher = process.argv.includes('--through-launcher');
const base = resolve(ROOT, 'local_artifacts/multiplayer-20261023');
const started = Date.now(), scriptDeadline = started + 120000;
const ref = async path => ({ path: resolve(path), sha256: sha(await readFile(path)) });
const exists = async path => { try { await stat(path); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } };
const read = async path => unseal(await json(path));
const sleep = ms => new Promise(done => setTimeout(done, ms));
await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'heuristic-v2-actual-restoration-'));
const parentRoot = resolve(base, 'heuristic-distillation-unqualified-v1');
const worker = resolve(ROOT, 'web/tools/multiplayer-heuristic-distillation-unqualified-job-v2.mjs');
const supervisor = resolve(ROOT, 'web/tools/supervise-multiplayer-heuristic-job-v2.mjs');
const launcher = resolve(ROOT, 'web/tools/multiplayer-heuristic-distillation-unqualified-launch-v2.mjs');
const transport = resolve(ROOT, 'web/tools/multiplayer-heuristic-transport-v2.mjs');
const invocations = []; let activeChild = null, restorationObservedEpochMs = null;
async function execute(name, args, maximumMs, observe = false) {
  const command = [process.execPath, ...args], invokedEpochMs = Date.now();
  assert(invokedEpochMs < scriptDeadline);
  const child = spawn(process.execPath, args, { cwd: ROOT, windowsHide: true }); activeChild = child;
  let stdout = '', stderr = '', finished = false, stopRequested = false;
  child.stdout.on('data', bytes => stdout += bytes); child.stderr.on('data', bytes => stderr += bytes);
  const completed = new Promise((done, reject) => { child.once('error', reject); child.once('close', (code, signal) => { finished = true; done({ code, signal }); }); });
  const deadline = Math.min(scriptDeadline - 10000, invokedEpochMs + maximumMs);
  while (!finished) {
    if (observe && restorationObservedEpochMs === null && await exists(resolve(root, 'restoration-cost.json'))) restorationObservedEpochMs = Date.now();
    if (!stopRequested && Date.now() >= deadline) {
      stopRequested = true; await writeFile(resolve(root, 'STOP'), 'Bounded restoration-only measurement stopped at its outer deadline.\n', { flag: 'a' });
      child.kill('SIGTERM');
    }
    if (Date.now() >= deadline + 8000) { child.kill(); throw new Error('Restoration subprocess did not exit after STOP'); }
    await sleep(25);
  }
  const result = await completed; activeChild = null;
  const receipt = { name, command, cwd: ROOT, pid: child.pid, invokedEpochMs, finishedEpochMs: Date.now(), maximumMs, stopRequested, ...result, stdout, stderr };
  const path = resolve(root, `${name}-invocation.json`); await writeFile(path, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' }); invocations.push(await ref(path));
  assert.equal(result.code, 0, stderr); assert.equal(stopRequested, false); return receipt;
}
try {
  const parent = await read(resolve(parentRoot, 'protocol.json')), recovery = await json(recoveryPath);
  const expectedParent = 'd3a4b8333118b852a6b37c57c95e99c2449c2c279eb0b85b31a86b82c5326b55';
  assert.equal(hashValue(parent), expectedParent);
  const stopPath = resolve(ROOT, 'docs/verification/multiplayer-20261022/heuristic-unqualified-partial-stop-v1.json');
  const failurePath = resolve(ROOT, 'docs/verification/multiplayer-20261022/heuristic-fixed-bucket-failure-v1.json');
  assert.equal((await ref(stopPath)).sha256, '56134f07b367f3e8564feb3f3ef2f013706b1bee72d129613ea8d865f33cce4b');
  assert.equal((await ref(failurePath)).sha256, '633d231340e6b1add61fecc2957819e8de21cb080ca1da6fb43f58232ab21d5a');
  const config = { schema: schema('job'), ...FLAGS, fixture: false,
    parentProtocolRef: { ...await ref(resolve(parentRoot, 'protocol.json')), identity: expectedParent },
    parentStopSummaryRef: await ref(stopPath), parentCoverageFailureRef: await ref(failurePath),
    maxWallSeconds: 60, workerWallSeconds: 60, segmentSafetyMs: 2000, cellStartMarginMs: 2000,
    purpose: 'Cost-only first-missing-cell admission; no computation, label generation or production authorization.' };
  const configPath = resolve(root, 'preflight-config.json'); await writeFile(configPath, JSON.stringify(config, null, 2) + '\n', { flag: 'wx' });
  const preparation = await execute('prepare', [worker, 'prepare-cost', '--root', root, '--config', configPath, '--recovery-verification', recoveryPath], 45000);
  const protocol = await read(resolve(root, 'protocol.json')), ledger = await read(protocol.inheritanceLedgerRef.path);
  assert.equal(ledger.reusedCells, 1659); assert.equal(ledger.reusedLabels, 93); assert.equal(ledger.selectionCount, 109);
  assert.equal(ledger.entries.flatMap(row => row.cellOrigins).filter(row => row.protocolRef.identity === expectedParent).length, 1363);
  const typedValidation = await execute('typed-validation', [launcher, '--root', root, '--validate-only'], 30000);
  const transportValidation = await execute('transport-validation', [transport, '--root', root, '--validate-only'], 30000);
  for (const name of ['absolute-budget.json', 'supervisor-state.json', 'units']) assert.equal(await exists(resolve(root, name)), false, 'Validation-only path dispatched work');
  const invocation = await execute(throughLauncher ? 'actual-typed-handshake' : 'supervisor',
    throughLauncher ? [launcher, '--root', root] : [supervisor, '--job', resolve(root, 'supervised-job.json')], 65000, true);
  if (throughLauncher) {
    for (;;) {
      if (restorationObservedEpochMs === null && await exists(resolve(root, 'restoration-cost.json'))) restorationObservedEpochMs = Date.now();
      const current = await exists(resolve(root, 'supervisor-state.json')) ? await read(resolve(root, 'supervisor-state.json')) : null;
      const guard = await exists(resolve(root, 'original-deadline-guard.json')) ? await read(resolve(root, 'original-deadline-guard.json')) : null;
      const watcher = await exists(resolve(root, 'proposal-budget-watch.json')) ? await read(resolve(root, 'proposal-budget-watch.json')) : null;
      if (current?.status === 'COMPLETE' && current.worker_pid === null && guard?.status === 'COMPLETE_BEFORE_ORIGINAL_DEADLINE'
          && (!watcher || watcher.status !== 'RUNNING')) break;
      assert(!current || !['FATAL', 'RETRY_EXHAUSTED', 'STOPPED', 'BUDGET_EXHAUSTED'].includes(current.status), `Preflight supervisor ${current?.status}`);
      assert(Date.now() < scriptDeadline - 5000, 'Bounded actual handshake completion wait exhausted'); await sleep(25);
    }
  }
  const terminalObservedEpochMs = Date.now();
  if (restorationObservedEpochMs === null && await exists(resolve(root, 'restoration-cost.json'))) restorationObservedEpochMs = Date.now();
  const cost = await read(resolve(root, 'restoration-cost.json')), state = await read(resolve(root, 'supervisor-state.json'));
  assert.equal(cost.status, 'PREFLIGHT_FIRST_MISSING_CELL_ADMISSIBLE_NO_COMPUTATION');
  assert.equal(cost.inheritedV1CompleteCells, 1363); assert.equal(cost.reusedCells, 1659); assert.equal(cost.reusedLabels, 93);
  assert.equal(cost.newCellBudgetsCreated, 0); assert.equal(cost.newCellsComputed, 0);
  assert.equal(state.status, 'COMPLETE'); assert.equal(state.worker_pid, null); assert.equal(state.attempts, 1);
  for (const name of ['units', 'union-manifest.json', 'verification.json']) assert.equal(await exists(resolve(root, name)), false, `Unexpected computation artifact: ${name}`);
  assert.equal(await exists(resolve(root, 'absolute-budget.json')), throughLauncher);
  for (const [path, expected] of Object.entries(protocol.files)) assert.equal((await ref(path)).sha256, expected, `Inherited input changed: ${path}`);
  const sourceHashes = { ...recovery.sourceHashes, [SELF]: (await ref(SELF)).sha256 };
  for (const [path, expected] of Object.entries(sourceHashes)) assert.equal((await ref(path)).sha256, expected);
  const report = { schema: schema('actual-restoration-measurement'), status: 'MEASURED_ACTUAL_V1_INHERITANCE_RESTORE_V2', ...FLAGS,
    fixture: false, runRoot: root, parentProtocolIdentity: expectedParent, recoveryRef: await ref(recoveryPath),
    inheritedV1CompleteCells: 1363, inheritedTrialCompleteCells: 296, inheritedCompleteCells: 1659, inheritedLabels: 93,
    oldFailureCount: (await read(protocol.oldFailureLedgerRef.path)).failures.length,
    completedInheritedInputsRehashed: Object.keys(protocol.files).length,
    maximumRestoreMs: restorationObservedEpochMs - invocation.invokedEpochMs,
    measurementStart: throughLauncher ? 'ACTUAL_TYPED_LAUNCHER_SPAWN' : 'SUPERVISOR_SPAWN',
    fullSupervisorExitMs: throughLauncher ? null : invocation.finishedEpochMs - invocation.invokedEpochMs,
    actualLauncherAcknowledgementMs: throughLauncher ? invocation.finishedEpochMs - invocation.invokedEpochMs : null,
    terminalSupervisorObservedMs: terminalObservedEpochMs - invocation.invokedEpochMs,
    typedValidationOnlyMs: typedValidation.finishedEpochMs - typedValidation.invokedEpochMs,
    transportValidationOnlyMs: transportValidation.finishedEpochMs - transportValidation.invokedEpochMs,
    actualTypedHandshake: throughLauncher ? JSON.parse(invocation.stdout.trim().split(/\r?\n/).at(-1)) : null,
    separatelyMeasuredStageSumMs: throughLauncher ? null : (typedValidation.finishedEpochMs - typedValidation.invokedEpochMs)
      + (transportValidation.finishedEpochMs - transportValidation.invokedEpochMs) + (restorationObservedEpochMs - invocation.invokedEpochMs),
    preparationMs: preparation.finishedEpochMs - preparation.invokedEpochMs,
    workerProcessUptimeMs: cost.workerProcessUptimeMs, workerEntryToAdmissionMs: cost.workerEntryToAdmissionMs,
    contextMs: cost.contextMs, metadataMs: cost.metadataMs, runtimeAndFirstStateMs: cost.runtimeAndFirstStateMs,
    firstSampleId: cost.firstSampleId, computationCellIdentity: cost.computationCellIdentity,
    newCellBudgetsCreated: 0, newCellsComputed: 0, newLabelsCreated: 0, unionProduced: false,
    supervisorStateRef: await ref(resolve(root, 'supervisor-state.json')), restorationCostRef: await ref(resolve(root, 'restoration-cost.json')),
    protocolRef: await ref(resolve(root, 'protocol.json')), configRef: await ref(configPath), invocations, sourceHashes,
    elapsedMs: Date.now() - started, maximumWallMs: 120000, command: process.argv,
    boundary: (throughLauncher ? 'One actual typed-launcher handshake and complete supervised preflight to first admissible missing cell.'
      : 'One actual complete supervisor restart to first admissible missing cell. Typed and transport validation-only stages were measured separately; their sum is not an actual launcher handshake.')
      + ' Includes the applicable identity-files scans, worker host/module startup, metadata and first state/teacher. Filesystem cache is not claimed cold. This observation is not a general runtime bound, completed label job, fitting, strength verification or approval of a new total budget.' };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, maximumRestoreMs: report.maximumRestoreMs, fullSupervisorExitMs: report.fullSupervisorExitMs,
    inheritedCells: report.inheritedCompleteCells, newCellsComputed: 0, root, elapsedMs: report.elapsedMs }));
} catch (error) {
  await writeFile(resolve(root, 'STOP'), `Restoration measurement failed closed: ${error.message}\n`, { flag: 'a' }).catch(() => {});
  activeChild?.kill('SIGTERM');
  await writeFile(output.replace(/\.json$/, '.partial.json'), JSON.stringify({ status: 'FAILED_ACTUAL_RESTORATION_PREFLIGHT_V2', ...FLAGS, root,
    invocations, elapsedMs: Date.now() - started, error: error.stack }, null, 2) + '\n', { flag: 'wx' }); throw error;
}
