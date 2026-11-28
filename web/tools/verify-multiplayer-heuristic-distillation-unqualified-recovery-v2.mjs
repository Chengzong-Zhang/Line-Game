// Bounded synthetic recovery checks. Old v1 production evidence is read-only.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp, unlink, link } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha, seal, unseal, json, atomic, immutable, lease } from './multiplayer-data-lib.mjs';
import { FLAGS, schema, hashValue, computationIdentity, executionIdentity, segmentController, ControlStop,
  verifiedReader, RECOVERY_CHECKS, implementationPaths } from './multiplayer-heuristic-distillation-unqualified-lib-v2.mjs';
import { boundedMap } from './multiplayer-verified-io-v2.mjs';

const SELF = fileURLToPath(import.meta.url), ROOT = resolve(dirname(SELF), '../..'), output = resolve(process.argv[2]);
const started = Date.now(), deadline = started + 240000, children = new Set(), supervised = new Set(), checks = [];
const base = resolve(ROOT, 'local_artifacts/multiplayer-20261023'); await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'heuristic-v2-recovery-'));
const worker = resolve(ROOT, 'web/tools/multiplayer-heuristic-distillation-unqualified-job-v2.mjs');
const oldWorker = resolve(ROOT, 'web/tools/multiplayer-heuristic-distillation-unqualified-job-v1.mjs');
const launcher = resolve(ROOT, 'web/tools/multiplayer-heuristic-distillation-unqualified-launch-v2.mjs');
const supervisor = resolve(ROOT, 'web/tools/supervise-multiplayer-heuristic-job-v2.mjs');
const sourceHashes = Object.fromEntries(await Promise.all([...implementationPaths(ROOT), SELF].map(async path => [path, sha(await readFile(path))])));
const invocationRefs = [], sourceSnapshotRefs = [];
await mkdir(resolve(root, 'invocations'), { recursive: true });
for (const [path, sha256] of Object.entries(sourceHashes)) {
  const snapshotPath = resolve(root, 'source-snapshot', relative(ROOT, path));
  await mkdir(dirname(snapshotPath), { recursive: true });
  const bytes = await readFile(path); assert.equal(sha(bytes), sha256);
  await writeFile(snapshotPath, bytes, { flag: 'wx' });
  sourceSnapshotRefs.push({ path, snapshotPath, sha256 });
}
let invocationNumber = 0;
const sleep = ms => new Promise(done => setTimeout(done, ms));
const hash = async path => sha(await readFile(path));
const ref = async path => ({ path, sha256: await hash(path) });
const read = async path => unseal(await json(path));
const command = (run, extra = []) => [worker, 'run', '--root', run, ...extra];
function start(args, maximumMs = 45000) {
  assert(Date.now() < deadline); const id = ++invocationNumber, startedEpochMs = Date.now();
  const child = spawn(process.execPath, args, { cwd: ROOT, windowsHide: true }); children.add(child);
  let stdout = '', stderr = ''; child.stdout.on('data', data => stdout += data); child.stderr.on('data', data => stderr += data);
  const timer = setTimeout(() => child.kill(), Math.min(maximumMs, deadline - Date.now()));
  return { child, completed: new Promise((done, reject) => { child.once('error', reject); child.once('close', async (code, signal) => {
    clearTimeout(timer); children.delete(child);
    try {
      const invocation = { id, command: [process.execPath, ...args], cwd: ROOT, pid: child.pid,
        startedEpochMs, finishedEpochMs: Date.now(), maximumMs, code, signal, stdout, stderr };
      const path = resolve(root, 'invocations', `${String(id).padStart(3, '0')}.json`);
      await writeFile(path, JSON.stringify(invocation, null, 2) + '\n', { flag: 'wx' }); invocationRefs.push(await ref(path));
      done({ code, signal, stdout, stderr });
    } catch (error) { reject(error); }
  }); }) };
}
const execute = async (args, maximumMs) => await start(args, maximumMs).completed;
const until = async (test, limit = 30000) => { const end = Math.min(Date.now() + limit, deadline);
  while (Date.now() < end) { if (await test()) return; await sleep(50); } throw new Error('Bounded fixture condition timeout'); };
const exists = async path => { try { await readFile(path); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } };
const watchdog = setTimeout(async () => { for (const run of supervised) await writeFile(resolve(run, 'STOP'), 'Fixture deadline\n').catch(() => {}); for (const child of children) child.kill(); }, 240000);
let common, parent, oldHashes;
async function setup(name, configChanges = {}) {
  const run = resolve(root, name), config = resolve(root, `${name}-config.json`); await atomic(config, { ...common, ...configChanges });
  const result = await execute([worker, 'prepare', '--root', run, '--config', config]); assert.equal(result.code, 0, result.stderr);
  return run;
}
async function semantics(run) {
  const union = await read(resolve(run, 'union-manifest.json')), rows = [];
  for (const entry of union.entries) { const label = entry.origin.labelOrigin ? (await read(entry.origin.labelOrigin.labelRef.path)).label : null;
    rows.push({ sampleId: entry.sampleRef.sampleId, status: entry.status, eligible: entry.fitEligible,
      selectedPoint: label?.selectedPoint, target: label?.conditionalTarget,
      cells: await Promise.all(entry.origin.cellOrigins.map(async origin => { const value = await read(origin.cellRef.path);
        if (value.status !== 'COMPLETE') return { status: value.status, point: value.point, horizon: value.horizon, response: value.response };
        const { elapsedMs, ...cell } = value.cell; return cell; })) }); }
  return rows;
}
try {
  let inFlight = 0, peakInFlight = 0;
  const ordered = Array.from({ length: 35 }, (_, i) => i);
  const mapped = await boundedMap(ordered, async value => { inFlight++; peakInFlight = Math.max(peakInFlight, inFlight);
    await sleep(value % 3); inFlight--; return value; });
  assert.deepEqual(mapped, ordered); assert.equal(inFlight, 0); assert(peakInFlight > 1 && peakInFlight <= 16);
  checks.push('concurrent-input-check-order-and-bound');
  let completedChecks = 0;
  await assert.rejects(boundedMap(ordered, async value => { inFlight++;
    try { await sleep(value === 0 ? 1 : 3); if (value === 0) throw new Error('Synthetic parallel integrity failure'); completedChecks++; }
    finally { inFlight--; } }), /Synthetic parallel integrity failure/);
  assert.equal(inFlight, 0); assert(completedChecks < ordered.length); checks.push('concurrent-input-check-failure-settled');
  const cachedFixturePath = resolve(root, 'cached-block-fixture.json'); await atomic(cachedFixturePath, { fixture: true });
  const cacheReader = verifiedReader(); await cacheReader.bytes(cachedFixturePath); await cacheReader.block([cachedFixturePath]);
  await assert.rejects(cacheReader.bytes(cachedFixturePath), /Heldout/); checks.push('cached-alias-block-rechecked');
  // Force the worker to publish STOPPED and exit zero before the supervisor's
  // next poll; this is a legal cooperative stop, not an incomplete success.
  const fastStop = resolve(root, 'cooperative-stop'), fastWorker = resolve(root, 'cooperative-stop-worker.mjs');
  await mkdir(fastStop, { recursive: true });
  await writeFile(fastWorker, `import {writeFile} from 'node:fs/promises';\nimport {resolve} from 'node:path';\nimport {createHash} from 'node:crypto';\nconst root=process.argv[2],body={status:'STOPPED',identity:'synthetic-cooperative-stop',progress_units:0};\nif(process.argv[3]!=='stale')await writeFile(resolve(root,'STOP'),'Synthetic cooperative stop\\n');\nawait writeFile(resolve(root,'progress.json'),JSON.stringify({...body,integrity:createHash('sha256').update(JSON.stringify(body)).digest('hex')}));\n`);
  const fastJob = resolve(fastStop, 'job.json'); await atomic(fastJob, { schema: 'lifeline-supervised-job-v1', run_root: fastStop, cwd: ROOT,
    command: [process.execPath, fastWorker, fastStop], identity_files: [fastWorker, SELF], max_wall_seconds: 10, worker_wall_seconds: 5,
    stop_grace_seconds: 1, poll_ms: 1000, max_restarts: 0, max_no_progress_exits: 1 });
  const stopped = await execute([supervisor, '--job', fastJob], 12000);
  assert.equal(stopped.code, 75, stopped.stderr); assert.equal((await read(resolve(fastStop, 'supervisor-state.json'))).status, 'STOPPED');
  const fastEvents = (await readFile(resolve(fastStop, 'supervisor-events.jsonl'), 'utf8')).trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(fastEvents.find(row => row.type === 'WORKER_EXIT').cancellation, null);
  checks.push('cooperative-stop-before-poll-is-terminal');
  const staleStop = resolve(root, 'stale-stop'), staleJob = resolve(staleStop, 'job.json'); await mkdir(staleStop, { recursive: true });
  await atomic(staleJob, { ...await json(fastJob), run_root: staleStop, command: [process.execPath, fastWorker, staleStop, 'stale'] });
  const staleResult = await execute([supervisor, '--job', staleJob], 12000);
  assert.equal(staleResult.code, 78); assert.equal((await read(resolve(staleStop, 'supervisor-state.json'))).status, 'FATAL');
  checks.push('stale-stop-snapshot-without-marker-rejected');
  // Make a new synthetic v1 parent using the already prepared size5 development
  // source whitelist. No production labels or heldout bodies are opened.
  const fixtureConfigPath = resolve(base, 'heuristic-unqualified-recovery-mADmCi/clean-config.json');
  const fixtureConfig = await json(fixtureConfigPath); assert.equal(fixtureConfig.fixture, true);
  parent = resolve(root, 'synthetic-v1-parent'); const parentConfig = resolve(root, 'synthetic-parent-config.json');
  await atomic(parentConfig, { ...fixtureConfig, workerWallSeconds: 60, maxWallSeconds: 120 });
  let result = await execute([oldWorker, 'prepare', '--root', parent, '--config', parentConfig]); assert.equal(result.code, 0, result.stderr);
  result = await execute([oldWorker, 'run', '--root', parent, '--test-crash-after-cells', '1']); assert.equal(result.code, 72, result.stderr);
  const parentProtocol = await read(resolve(parent, 'protocol.json')), parentIdentity = hashValue(parentProtocol);
  const selected = parentProtocol.selections[0], directory = resolve(parent, 'units', selected.sampleId), proposal = (await read(resolve(directory, 'proposal.json'))).proposal;
  const firstPath = resolve(directory, 'candidate-0-h2-medium.json'), firstCell = await read(firstPath);
  const firstUnits = firstCell.actions + 1;
  result = await execute([oldWorker, 'run', '--root', parent, '--test-crash-after-actions', String(firstUnits + 1)]); assert.equal(result.code, 71, result.stderr);
  // A separate constructed old exhausted execution exercises the failure ledger.
  // It is explicitly synthetic, not claimed as a real timed-out native rollout.
  assert(proposal.candidates.length >= 2);
  const computation = computationIdentity(proposal.teacherIdentity, proposal.sourceIdentity, proposal.candidates[1].point, 'medium', 2);
  const syntheticTimeMs = parentProtocol.config.cellTimeMs;
  const syntheticBudget = { schema: `${schema('cell-absolute-budget').replace('-v2', '-v1')}`, identity: parentIdentity,
    cellIdentity: computation, createdEpochMs: Date.now() - syntheticTimeMs - 1, timeMs: syntheticTimeMs, originalDeadlineEpochMs: Date.now() - 1, noResumeBudgetExtension: true };
  syntheticBudget.originalDeadlineEpochMs = syntheticBudget.createdEpochMs + syntheticBudget.timeMs;
  const failureBudgetPath = resolve(directory, 'candidate-1-h2-medium.budget.json'); await immutable(failureBudgetPath, seal(syntheticBudget));
  await immutable(resolve(directory, 'candidate-1-h2-medium.json'), seal({ schema: schema('cell-record').replace('-v2', '-v1'), identity: parentIdentity,
    leafContractIdentity: parentProtocol.leafContractIdentity, cellBudgetSha256: await hash(failureBudgetPath), status: 'BUDGET_EXHAUSTED',
    point: proposal.candidates[1].point, horizon: 2, response: 'medium', actions: 0, elapsedWallMs: syntheticTimeMs + 1, elapsedMs: 0, eligible: false }));
  await writeFile(resolve(parent, 'STOP'), 'Synthetic prior experiment stopped; old failures stay failed.\n', { flag: 'wx' });
  await immutable(resolve(parent, 'supervisor-state.json'), seal({ schema: 'lifeline-supervisor-state-v1', status: 'STOPPED', worker_pid: null }));
  await immutable(resolve(parent, 'absolute-budget.json'), seal({ schema: 'lifeline-absolute-budget-v1', originalDeadlineEpochMs: Date.now() - 1, noResumeBudgetExtension: true }));
  const stopPath = resolve(root, 'old-stop.json'), coveragePath = resolve(root, 'old-coverage.json');
  await atomic(stopPath, { status: 'STOPPED_FIXED_BUCKET_FAILED_NOT_COMPLETE', protocolIdentity: parentIdentity, fixture: true });
  await atomic(coveragePath, { status: 'FAIL_FIXED_P4_VALIDATION_LATE_NONEMPTY_BUCKET', protocolIdentity: parentIdentity, fixture: true });
  common = { schema: schema('job'), ...FLAGS, fixture: true, parentProtocolRef: { ...await ref(resolve(parent, 'protocol.json')), identity: parentIdentity },
    parentStopSummaryRef: await ref(stopPath), parentCoverageFailureRef: await ref(coveragePath), maxWallSeconds: 90,
    workerWallSeconds: 60, segmentSafetyMs: 1000, cellStartMarginMs: 1000 };
  const clean = await setup('clean'), ledger = await read(resolve(clean, 'inheritance-ledger.json')), failures = await read(resolve(clean, 'old-failure-ledger.json'));
  assert.equal(failures.failures.length, 2); assert.deepEqual(failures.failures.map(row => row.status).sort(), ['BUDGET_EXHAUSTED', 'INCOMPLETE']);
  const inheritedRefs = ledger.entries.flatMap(entry => [entry.proposalOrigin?.proposalRef, entry.labelOrigin?.labelRef,
    ...entry.cellOrigins.flatMap(origin => [origin.cellRef, origin.budgetRef]), ...entry.oldFailures.flatMap(origin => [origin.cellRef, origin.budgetRef, origin.checkpointRef])]).filter(Boolean);
  oldHashes = Object.fromEntries(inheritedRefs.map(value => [value.path, value.sha256]));
  result = await execute(command(clean)); assert.equal(result.code, 0, result.stderr); const expected = await semantics(clean);
  const union = await read(resolve(clean, 'union-manifest.json')); assert.equal(union.entries.length, 2);
  assert(union.entries.some(entry => new Set(entry.origin.cellOrigins.map(origin => origin.protocolRef.identity)).size === 2));
  for (const [path, expectedHash] of Object.entries(oldHashes)) assert.equal(await hash(path), expectedHash);
  checks.push('inherited-complete-original-bytes', 'old-failures-remain-failed', 'mixed-cell-origin-union');
  let clock = 0; const control = segmentController({ started: 0, segmentMs: 60000, cellTimeMs: 30000, safetyMs: 1000, startMarginMs: 1000, now: () => clock, checkExternal: async () => {} });
  clock = 27999; await control.beforeNewCell(); clock = 28001; await assert.rejects(control.beforeNewCell(), error => error instanceof ControlStop && error.status === 'YIELDED');
  clock = 40000; await control.withinCell(); clock = 59000; await assert.rejects(control.withinCell(), ControlStop);
  checks.push('full-cell-before-segment-admission', 'cell-allowed-past-segment-midpoint');
  const resumed = await setup('resumed'); result = await execute(command(resumed, ['--test-crash-after-actions', '2'])); assert.equal(result.code, 71, result.stderr);
  const resumedStem = resolve(resumed, 'units', selected.sampleId, 'candidate-0-h2-simple'), budgetBytes = await readFile(`${resumedStem}.budget.json`);
  result = await execute(command(resumed)); assert.equal(result.code, 0, result.stderr); assert.deepEqual(await semantics(resumed), expected);
  assert.equal(await hash(`${resumedStem}.budget.json`), sha(budgetBytes)); checks.push('action-checkpoint-hard-exit-recovery', 'same-v2-cell-absolute-deadline');
  const afterCell = await setup('after-cell'); result = await execute(command(afterCell, ['--test-crash-after-cells', '1'])); assert.equal(result.code, 72, result.stderr);
  const immutablePath = resolve(afterCell, 'units', selected.sampleId, 'candidate-0-h2-simple.json'), immutableHash = await hash(immutablePath);
  result = await execute(command(afterCell)); assert.equal(result.code, 0, result.stderr); assert.equal(await hash(immutablePath), immutableHash); assert.deepEqual(await semantics(afterCell), expected);
  checks.push('immutable-result-recovery');
  const proofHash = await hash(resolve(afterCell, 'verification.json')); result = await execute(command(afterCell)); assert.equal(result.code, 0, result.stderr);
  assert.equal(await hash(resolve(afterCell, 'verification.json')), proofHash); checks.push('completed-rerun-preserves-bytes');
  for (const kind of ['checkpoint', 'result']) {
    const run = await setup(`corrupt-${kind}`), extra = kind === 'checkpoint' ? ['--test-crash-after-actions', '2'] : ['--test-crash-after-cells', '1'];
    result = await execute(command(run, extra)); assert.equal(result.code, kind === 'checkpoint' ? 71 : 72, result.stderr);
    const path = resolve(run, 'units', selected.sampleId, `candidate-0-h2-simple${kind === 'checkpoint' ? '.checkpoint' : ''}.json`);
    const broken = await json(path); broken.identity = 'corrupt'; await atomic(path, broken);
    result = await execute(command(run)); assert.equal(result.code, 78); checks.push(`${kind}-corruption-rejected`);
  }
  const drift = await setup('corrupt-input'); const badConfig = await json(resolve(root, 'corrupt-input-config.json')); badConfig.cellStartMarginMs++;
  await atomic(resolve(root, 'corrupt-input-config.json'), badConfig); result = await execute(command(drift)); assert.equal(result.code, 78); checks.push('input-corruption-rejected');
  const wrongFailure = structuredClone(failures.failures[0]); wrongFailure.status = 'COMPLETE'; assert(!['BUDGET_EXHAUSTED', 'INCOMPLETE'].includes(wrongFailure.status));
  // The actual producer must reject a COMPLETE old cell with exhausted shape.
  const originalFailureBytes = await readFile(failures.failures.find(row => row.cellRef).cellRef.path), failurePath = failures.failures.find(row => row.cellRef).cellRef.path;
  const wrong = unseal(JSON.parse(originalFailureBytes)); wrong.status = 'COMPLETE'; await atomic(failurePath, seal(wrong));
  try { const run = resolve(root, 'wrong-failure'), config = resolve(root, 'wrong-failure-config.json'); await atomic(config, common);
    result = await execute([worker, 'prepare', '--root', run, '--config', config]); assert.equal(result.code, 78); }
  finally { await writeFile(failurePath, originalFailureBytes); } checks.push('failure-origin-complete-rejected');
  const duplicate = await setup('duplicate'), unlock = await lease(duplicate); try { result = await execute(command(duplicate)); assert.equal(result.code, 76); } finally { await unlock(); }
  checks.push('duplicate-worker-rejected');
  const controls = await setup('controls'); for (const marker of ['PAUSE', 'STOP']) { await writeFile(resolve(controls, marker), 'Fixture control\n'); result = await execute(command(controls)); assert.equal(result.code, 0, result.stderr);
    assert.equal((await read(resolve(controls, 'progress.json'))).status, marker === 'PAUSE' ? 'PAUSED' : 'STOPPED'); await unlink(resolve(controls, marker)); }
  checks.push('pause-stop-preserves-progress');
  const heldoutManifest = await read(parentProtocol.inventory.sourceManifestRef.path), heldout = heldoutManifest.episodes.find(row => row.split === 'heldout'), heldoutPath = resolve(parentProtocol.dataRoot, heldout.path), alias = resolve(root, 'heldout-alias.json');
  await link(heldoutPath, alias); const isolatedReader = verifiedReader(); await isolatedReader.block([heldoutPath]); await assert.rejects(isolatedReader.read(alias), /Heldout/); checks.push('heldout-alias-rejected');
  const supervisedRun = await setup('supervised', { requireAbsoluteBudget: true }), jobPath = resolve(supervisedRun, 'supervised-job.json'), job = await json(jobPath);
  job.command.push('--test-crash-after-actions', '2'); await atomic(jobPath, job); supervised.add(supervisedRun);
  result = await execute([launcher, '--root', supervisedRun], 35000); assert.equal(result.code, 0, result.stderr);
  const launchAck = JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1)); assert(Number.isInteger(launchAck.supervisorPid));
  await until(async () => (await read(resolve(supervisedRun, 'supervisor-state.json'))).status === 'COMPLETE');
  assert.equal((await read(resolve(supervisedRun, 'supervisor-state.json'))).attempts, 2); assert.deepEqual(await semantics(supervisedRun), expected);
  checks.push('detached-supervisor-recovery', 'launcher-actual-pid-ack');
  const paused = await setup('paused-launch', { requireAbsoluteBudget: true }), pausedJob = await json(resolve(paused, 'supervised-job.json')); pausedJob.command.push('--test-delay-ms', '400'); await atomic(resolve(paused, 'supervised-job.json'), pausedJob); supervised.add(paused);
  result = await execute([launcher, '--root', paused], 35000); assert.equal(result.code, 0, result.stderr); const globalBudget = await readFile(resolve(paused, 'absolute-budget.json'));
  await writeFile(resolve(paused, 'PAUSE'), 'Fixture pause after actual launch\n'); await until(async () => (await read(resolve(paused, 'supervisor-state.json'))).status === 'PAUSED');
  await until(async () => (await read(resolve(paused, 'proposal-budget-watch.json'))).status !== 'RUNNING'); await sleep(150);
  result = await execute([launcher, '--root', paused, '--resume'], 35000); assert.equal(result.code, 0, result.stderr);
  await until(async () => (await read(resolve(paused, 'supervisor-state.json'))).status === 'COMPLETE'); assert.equal(await hash(resolve(paused, 'absolute-budget.json')), sha(globalBudget));
  await until(async () => (await read(resolve(paused, 'original-deadline-guard.json'))).status === 'COMPLETE_BEFORE_ORIGINAL_DEADLINE');
  const originalGlobalDeadline = unseal(JSON.parse(globalBudget)).originalDeadlineEpochMs,
    guardReceipt = await read(resolve(paused, 'original-deadline-guard.json')),
    resumedSupervisor = await read(resolve(paused, 'supervisor-state.json'));
  assert.equal(guardReceipt.originalDeadlineEpochMs, originalGlobalDeadline);
  assert.equal(guardReceipt.completedWithinOriginalDeadline, true);
  assert(resumedSupervisor.updated_epoch_ms <= originalGlobalDeadline);
  checks.push('launcher-original-global-budget');
  const lost = await setup('lost-ack', { requireAbsoluteBudget: true }); supervised.add(lost); result = await execute([launcher, '--root', lost, '--test-drop-transport-ack'], 35000);
  assert.notEqual(result.code, 0); assert(await exists(resolve(lost, 'STOP'))); await until(async () => { const state = await read(resolve(lost, 'supervisor-state.json')); return ['STOPPED', 'COMPLETE'].includes(state.status) && state.worker_pid === null; });
  checks.push('lost-launch-ack-fails-closed');
  const costRun = resolve(root, 'cost-only'), costConfig = resolve(root, 'cost-only-config.json'); await atomic(costConfig, common);
  result = await execute([worker, 'prepare-cost', '--root', costRun, '--config', costConfig]); assert.equal(result.code, 0, result.stderr);
  result = await execute([worker, 'restore-cost', '--root', costRun]); assert.equal(result.code, 0, result.stderr);
  const cost = await read(resolve(costRun, 'restoration-cost.json')); assert.equal(cost.newCellBudgetsCreated, 0); assert.equal(cost.newCellsComputed, 0);
  assert.equal(cost.firstSampleId, selected.sampleId); assert.equal(await exists(resolve(costRun, 'units')), false);
  result = await execute(command(costRun)); assert.equal(result.code, 78); checks.push('cost-only-no-new-cell');
  const handshakeRun = resolve(root, 'cost-launcher'), handshakeConfig = resolve(root, 'cost-launcher-config.json'); await atomic(handshakeConfig, common);
  result = await execute([worker, 'prepare-cost', '--root', handshakeRun, '--config', handshakeConfig]); assert.equal(result.code, 0, result.stderr);
  result = await execute([launcher, '--root', handshakeRun, '--validate-only']); assert.equal(result.code, 0, result.stderr);
  result = await execute([resolve(ROOT, 'web/tools/multiplayer-heuristic-transport-v2.mjs'), '--root', handshakeRun, '--validate-only']); assert.equal(result.code, 0, result.stderr);
  assert.equal(await exists(resolve(handshakeRun, 'absolute-budget.json')), false);
  supervised.add(handshakeRun); result = await execute([launcher, '--root', handshakeRun], 35000); assert.equal(result.code, 0, result.stderr);
  await until(async () => (await read(resolve(handshakeRun, 'supervisor-state.json'))).status === 'COMPLETE');
  const handshakeCost = await read(resolve(handshakeRun, 'restoration-cost.json'));
  assert.equal(handshakeCost.newCellBudgetsCreated, 0); assert.equal(handshakeCost.newCellsComputed, 0);
  assert.equal(await exists(resolve(handshakeRun, 'units')), false); assert.equal(await exists(resolve(handshakeRun, 'union-manifest.json')), false);
  checks.push('cost-only-real-launcher-no-new-cell');
  assert.deepEqual([...checks].sort(), [...RECOVERY_CHECKS].sort());
  for (const [path, expectedHash] of Object.entries(oldHashes)) assert.equal(await hash(path), expectedHash);
  for (const [path, expectedHash] of Object.entries(sourceHashes)) assert.equal(await hash(path), expectedHash);
  const report = { schema: schema('recovery-verification'), status: 'PASS_UNQUALIFIED_HEURISTIC_LABEL_ENTRY_RECOVERY_V2', ...FLAGS,
    fixture: true, checks, elapsedMs: Date.now() - started, maximumWallMs: 240000, fixtureRoot: root,
    sourceHashes, sourceSnapshotRefs, invocationRefs, sourceHashesUnchanged: true, inheritedRefsPreserved: true, command: process.argv,
    originalGlobalBudgetEvidence: { originalGlobalDeadline, resumedSupervisorDeadline: resumedSupervisor.deadline_epoch_ms,
      guardReceiptRef: await ref(resolve(paused, 'original-deadline-guard.json')),
      boundary: 'Original budget is enforced by its immutable guard and worker; generic supervisor relative resume deadline is not claimed unchanged.' },
    unionManifestRef: await ref(resolve(clean, 'union-manifest.json')), limits: ['Synthetic size5 fixture only; constructed old exhausted execution is explicitly synthetic.', 'No real v2 label generation, actual large inheritance restoration cost, fitting, strength or promotion claim.'] };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify({ status: report.status, checks: checks.length, elapsedMs: report.elapsedMs, root }));
} catch (error) {
  const partial = { status: 'FAILED_V2_RECOVERY_FIXTURE', fixture: true, checks, sourceHashes, sourceSnapshotRefs, invocationRefs, elapsedMs: Date.now() - started, root, error: error.stack };
  await writeFile(output.replace(/\.json$/, '.partial.json'), JSON.stringify(partial, null, 2) + '\n', { flag: 'wx' }); throw error;
} finally {
  clearTimeout(watchdog); for (const run of supervised) { const state = await json(resolve(run, 'supervisor-state.json'), true).catch(() => null);
    if (state && !['COMPLETE', 'STOPPED', 'FATAL', 'RETRY_EXHAUSTED', 'BUDGET_EXHAUSTED'].includes(unseal(state).status)) await writeFile(resolve(run, 'STOP'), 'Recovery fixture closed\n').catch(() => {}); }
  for (const child of children) child.kill();
}
