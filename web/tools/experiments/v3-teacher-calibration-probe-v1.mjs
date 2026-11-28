// One bounded cost observation, never the proposed sixteen-unit calibration.
// Importing this module does not create a game, fetch a model or launch a job.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir, rename } from 'node:fs/promises';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { json, sha, seal, unseal, atomic, immutable, lease } from '../multiplayer-data-lib.mjs';

const SELF = fileURLToPath(import.meta.url);
export const ROOT = resolve(dirname(SELF), '../../..');
export const CORE = 'web/tools/experiments/v3-teacher-calibration-core-v1.mjs';
export const CONFIG = 'web/tools/experiments/v3-teacher-calibration-probe-v1.config.json';
export const FLAGS = Object.freeze({ calibrationComplete: false, teacherQualified: false,
  strengthVerified: false, productionPromoted: false, costObservationOnly: true });
export const IMPLEMENTATIONS = [
  'web/tools/experiments/v3-teacher-calibration-probe-v1.mjs',
  'web/tools/experiments/v3-teacher-calibration-probe-launch-v1.mjs',
  'web/tools/experiments/verify-v3-teacher-calibration-probe-recovery-v1.mjs',
  'web/tools/experiments/verify-v3-teacher-calibration-core-recovery-v1.mjs',
  'web/tools/experiments/run-v3-teacher-calibration-core-recovery-v1.ps1',
  'web/tools/experiments/run-v3-teacher-calibration-cost-v1.ps1',
  'docs/verification/multiplayer-20261022/v3-teacher-calibration-cost-decision-v1.md',
  CONFIG, CORE, 'web/tools/multiplayer-heuristic-value-v2.mjs',
  'web/tools/multiplayer-data-lib.mjs', 'web/tools/supervise-three-player-job.mjs',
  'web/tools/multiplayer-fixed-teacher-launch-v1.mjs', 'web/tools/multiplayer-data-deadline-guard.mjs',
];
export const digest = value => sha(JSON.stringify(value));
export const hashFile = async path => sha(await readFile(path));
const option = (key, fallback) => process.argv.includes(key) ? process.argv[process.argv.indexOf(key) + 1] : fallback;
export function inside(root, name) {
  const path = resolve(root, name), child = relative(root, path);
  assert(child && !child.startsWith('..') && !isAbsolute(child), 'Artifact path escapes its root');
  return path;
}
export async function implementationHashes() {
  return Object.fromEntries(await Promise.all(IMPLEMENTATIONS.map(async name => {
    const path = resolve(ROOT, name); return [path, await hashFile(path)];
  })));
}
export async function runtimeSourceHashes() {
  const queue = [CORE, ...['GameEngine', 'AIEngine', 'AIStateProtocol', 'MultiplayerSearch', 'MultiplayerRuntime']
    .map(name => `web/web前端/${name}.js`)];
  const files = {}, imports = /(?:\bfrom\s*|\bimport\s*\()\s*['"](\.[^'"]+)['"]/g;
  while (queue.length) {
    const path = inside(ROOT, queue.pop()); if (Object.hasOwn(files, path)) continue;
    const bytes = await readFile(path); files[path] = sha(bytes);
    for (const match of bytes.toString('utf8').matchAll(imports)) {
      const target = resolve(dirname(path), match[1].split('?')[0]);
      if (/\.(?:js|mjs)$/.test(target)) queue.push(relative(ROOT, target));
    }
  }
  for (const name of ['multiplayer-v1/manifest.json', 'three-player-search-v4-round12.json',
    'three-player-policy-v1.json', 'hex-player-policy-v1.json']) {
    const path = resolve(ROOT, 'web/web前端/assets/research-ai', name); files[path] = await hashFile(path);
  }
  return files;
}
export async function verifyInputs(run, protocol) {
  assert.equal(protocol.schema, 'lifeline-v3-calibration-cost-protocol-v1');
  assert.deepEqual(protocol.flags, FLAGS);
  for (const [path, hash] of Object.entries({ ...protocol.files, ...protocol.implementations, ...protocol.runtimeSourceHashes }))
    assert.equal(await hashFile(path), hash, `Frozen V3 probe input drift: ${path}`);
  for (const [name, hash] of Object.entries(protocol.frozen))
    assert.equal(await hashFile(inside(resolve(run, 'frozen'), name)), hash, `Frozen V3 snapshot drift: ${name}`);
}
export async function loadFrozenCore(run, protocol) {
  const frozen = resolve(run, 'frozen');
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input); url.search = '';
    assert.equal(url.protocol, 'file:', 'Only frozen local policy assets are allowed');
    const path = fileURLToPath(url), name = relative(frozen, path);
    assert(!relative(resolve(frozen, 'web/web前端/assets/research-ai'), path).startsWith('..'));
    assert(Object.hasOwn(protocol.frozen, name), `Unbound policy asset ${name}`);
    const bytes = await readFile(path); assert.equal(sha(bytes), protocol.frozen[name]);
    return new Response(bytes, { status: 200 });
  };
  try {
    const runtime = {};
    for (const name of ['GameEngine', 'AIEngine', 'AIStateProtocol', 'MultiplayerSearch', 'MultiplayerRuntime'])
      Object.assign(runtime, await import(pathToFileURL(resolve(frozen, `web/web前端/${name}.js`)).href));
    const manifest = await json(resolve(frozen, 'web/web前端/assets/research-ai/multiplayer-v1/manifest.json'));
    const simpleSpec = manifest.models.find(row => row.id === 'multiplayer-easy-v1');
    assert.equal(simpleSpec?.training?.updates, 300, 'simple300 response identity must remain explicit');
    const module = await import(pathToFileURL(resolve(frozen, CORE)).href);
    const core = await module.createV3CalibrationCore({ runtime, mediumProvider: runtime.createMediumRuntime,
      simpleSpec, bindingIdentity: protocol.bindingIdentity });
    return { core, runtime, simpleSpec, close: () => { globalThis.fetch = previousFetch; } };
  } catch (error) { globalThis.fetch = previousFetch; throw error; }
}
export async function prepare(run, configPath, { recoveryPath = null, coreRecoveryPath = null } = {}) {
  run = resolve(run); configPath = resolve(configPath);
  const config = await json(configPath), fixture = config.recoveryFixture === true;
  assert.equal(config.schema, 'lifeline-v3-calibration-cost-config-v1');
  if (!fixture) assert.deepEqual(config, await json(resolve(ROOT, CONFIG)), 'Real scope cannot be changed implicitly');
  else {
    assert.equal(config.scope, 'synthetic-supervision-only');
    assert(config.maxWallSeconds > 10 && config.maxWallSeconds <= 60);
    assert(config.stopNewStepsAfterSeconds > 0 && config.stopNewStepsAfterSeconds <= config.maxWallSeconds - 8);
    assert(Number.isInteger(config.fixtureSteps) && config.fixtureSteps > 0 && config.fixtureSteps <= 100);
    assert(Number.isInteger(config.fixtureDelayMs) && config.fixtureDelayMs >= 0 && config.fixtureDelayMs <= 250);
  }
  const implementations = await implementationHashes(), sources = await runtimeSourceHashes();
  const files = { [configPath]: await hashFile(configPath) };
  if (!fixture) {
    assert(recoveryPath && coreRecoveryPath, 'Separate current synthetic supervision and real-core recovery receipts required');
    const recovery = unseal(await json(recoveryPath)), realCore = unseal(await json(coreRecoveryPath));
    assert.equal(recovery.schema, 'lifeline-v3-calibration-probe-recovery-v1');
    assert.equal(recovery.status, 'PASS_SYNTHETIC_V3_PROBE_SUPERVISION');
    assert.equal(recovery.fixture, true); assert.equal(recovery.sourceHashesUnchanged, true);
    assert.equal(recovery.nodeVersion, process.version);
    assert.equal(recovery.residualCount, 0); assert(recovery.elapsedMs < 60000);
    for (const check of ['durable-orphan-record-recovered-once', 'pause-resume-preserves-original-budget-bytes',
      'frozen-source-drift-fatal-without-rehash', 'synchronous-worker-reaped-before-original-deadline',
      'same-outer-normal-completion-fixture', 'same-outer-forced-reap-fixture',
      'duplicate-active-outer-never-dispatches-stops-or-reaps', 'existing-run-outer-rejection-preserves-stop-bytes',
      'all-fixture-supervisor-host-worker-guard-processes-exited']) assert(recovery.checks.includes(check), `Missing synthetic recovery check ${check}`);
    assert.deepEqual(recovery.implementationHashes, implementations); assert.deepEqual(recovery.runtimeSourceHashes, sources);
    assert.equal(realCore.schema, 'lifeline-v3-calibration-core-recovery-verification-v1');
    assert.equal(realCore.status, 'PASS_REAL_V3_CORE_SHORT_RECOVERY');
    assert.equal(realCore.fixture, false); assert.equal(realCore.sourceHashesUnchanged, true);
    assert.deepEqual(realCore.playerCounts, [3, 4, 5, 6]);
    assert.deepEqual(realCore.runtimeSourceHashes, sources);
    assert.equal(realCore.verifierSha256, implementations[resolve(ROOT, 'web/tools/experiments/verify-v3-teacher-calibration-core-recovery-v1.mjs')]);
    assert.equal(realCore.nodeVersion, process.version);
    for (const name of ['web/tools/experiments/v3-teacher-calibration-probe-v1.mjs', 'web/tools/multiplayer-data-lib.mjs']) {
      const path = resolve(ROOT, name);
      assert.equal(realCore.implementationHashes?.[path], implementations[path], `Real-core recovery loader/helper drift: ${name}`);
    }
    files[resolve(recoveryPath)] = await hashFile(recoveryPath);
    files[resolve(coreRecoveryPath)] = await hashFile(coreRecoveryPath);
  }
  await mkdir(run, { recursive: false });
  const frozen = {};
  for (const [source, expected] of Object.entries(sources)) {
    const name = relative(ROOT, source), bytes = await readFile(source);
    assert.equal(sha(bytes), expected, 'Source changed during snapshot preparation');
    const destination = inside(resolve(run, 'frozen'), name); await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes, { flag: 'wx' }); frozen[name] = expected;
  }
  const packageBytes = Buffer.from('{"type":"module"}\n');
  await writeFile(resolve(run, 'frozen/package.json'), packageBytes, { flag: 'wx' }); frozen['package.json'] = sha(packageBytes);
  // The reusable recipe identity excludes a cost envelope and fixture settings.
  // A later explicitly admitted job must reference these bytes, not rewrite them.
  const bindingIdentity = digest({ schema: 'lifeline-v3-calibration-binding-v1', sources,
    rootPolicy: 'current-full-medium', rootDecisionsPerPlayer: 4, rulesVersion: 'territory-v3',
    gridSize: 5, proposalVisits: 1200, responses: ['medium-linear', 'simple300-linear'] });
  const protocol = { schema: 'lifeline-v3-calibration-cost-protocol-v1', config,
    implementations, runtimeSourceHashes: sources, files, frozen, bindingIdentity, flags: FLAGS,
    plannedContinuationUnits: fixture ? 0 : 1, plannedFullDiagnosticUnits: 16,
    boundary: 'This run may save one reusable root/proposal/prefix only; no sixteen-unit or terminal calibration conclusion.' };
  await immutable(resolve(run, 'protocol.json'), seal(protocol));
  await writeFile(resolve(run, 'supervised-job.json'), `${JSON.stringify({ schema: 'lifeline-supervised-job-v1',
    command: [process.execPath, SELF, 'run', '--root', run], cwd: ROOT, run_root: run,
    identity_files: [resolve(run, 'protocol.json'), ...Object.keys(files), ...Object.keys(implementations),
      ...Object.keys(sources), ...Object.keys(frozen).map(name => resolve(run, 'frozen', name))],
    max_wall_seconds: config.maxWallSeconds, worker_wall_seconds: config.maxWallSeconds,
    stop_grace_seconds: 3, poll_ms: 100, max_restarts: 2, max_no_progress_exits: 2 })}\n`, { flag: 'wx' });
  return { status: fixture ? 'PREPARED_SYNTHETIC_SUPERVISION_FIXTURE' : 'PREPARED_V3_COST_PROBE_NOT_RUN',
    root: run, identity: digest(protocol), bindingIdentity, flags: FLAGS };
}
async function quarantine(run) {
  // The worker lease excludes another worker, not its live supervisor/guard.
  // Never move their atomic temporaries while they may still rename them.
  for (const [directory, pattern] of [
    [run, /^(?:checkpoint|progress|observation)\.json\.\d+\.tmp$/],
    [resolve(run, 'steps'), /^\d{5}\.json\.\d+\.tmp$/],
  ]) for (const item of await readdir(directory, { withFileTypes: true }).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error))) {
    if (!item.isFile() || !pattern.test(item.name)) continue;
    const path = resolve(directory, item.name);
    const target = inside(run, `interrupted-writes/${Date.now()}-${relative(run, path).replaceAll(/[\\/]/g, '_')}`);
    await mkdir(dirname(target), { recursive: true }); await rename(path, target);
  }
}
function initialCheckpoint(identity, fixture) {
  return { schema: 'lifeline-v3-calibration-cost-checkpoint-v1', identity, fixture, sequence: 0,
    root: null, proposal: null, unit: null, fixtureCount: 0, doneReason: null };
}
function checkpointBody(raw, identity, fixture, core = null) {
  const cp = unseal(raw); assert.equal(cp.schema, 'lifeline-v3-calibration-cost-checkpoint-v1');
  assert.equal(cp.identity, identity); assert.equal(cp.fixture, fixture);
  assert(Number.isSafeInteger(cp.sequence) && cp.sequence >= 0);
  if (fixture) { assert(cp.root === null && cp.proposal === null && cp.unit === null); assert(Number.isSafeInteger(cp.fixtureCount)); }
  else if (core) for (const key of ['root', 'proposal', 'unit']) if (cp[key]) core.validateCheckpoint(cp[key]);
  return cp;
}
function operation(cp, config) {
  if (cp.doneReason) return null;
  if (config.recoveryFixture) return cp.fixtureCount < config.fixtureSteps ? 'synthetic-step' : null;
  if (!cp.root) return 'create-root';
  const root = unseal(cp.root);
  if (root.phase === 'GENERATING') return 'step-root';
  if (root.phase === 'MISSING_TERMINAL_ROOT') return null;
  assert.equal(root.phase, 'ROOT_READY');
  if (!cp.proposal) return 'create-proposal';
  const proposal = unseal(cp.proposal);
  if (['MEDIUM_PENDING', 'MINIMAX_PENDING'].includes(proposal.phase)) return 'step-proposal';
  if (['NO_CONTRAST', 'NO_COMPLETED_RANKING'].includes(proposal.phase)) return null;
  assert.equal(proposal.phase, 'READY');
  if (!cp.unit) return 'create-unit';
  const unit = unseal(cp.unit);
  if (unit.phase !== 'CONTINUING' || unit.continuedPlies >= config.maxResponsePlies) return null;
  return 'step-unit';
}
function completionReason(cp, config) {
  if (cp.doneReason) return cp.doneReason;
  if (config.recoveryFixture) return 'SYNTHETIC_STEPS_SAVED';
  if (cp.root && unseal(cp.root).phase === 'MISSING_TERMINAL_ROOT') return 'MISSING_TERMINAL_ROOT';
  if (cp.proposal && unseal(cp.proposal).phase !== 'READY') return unseal(cp.proposal).phase;
  if (cp.unit && unseal(cp.unit).phase === 'NATURAL_TERMINAL') return 'ONE_NATIVE_TERMINAL_OBSERVED';
  return 'ONE_24_PLY_PREFIX_SAVED';
}
async function advance(cp, op, core, config) {
  const next = structuredClone(cp); next.sequence++;
  if (op === 'synthetic-step') {
    if (config.fixtureDelayMs) await new Promise(done => setTimeout(done, config.fixtureDelayMs));
    next.fixtureCount++; return next;
  }
  if (op === 'create-root') next.root = await core.createRoot(config.playerCount);
  else if (op === 'step-root') next.root = await core.stepRoot(cp.root);
  else if (op === 'create-proposal') next.proposal = core.createProposal(cp.root);
  else if (op === 'step-proposal') next.proposal = await core.stepProposal(cp.proposal);
  else if (op === 'create-unit') next.unit = core.createUnit(cp.root, cp.proposal, config.candidate, config.response);
  else if (op === 'step-unit') next.unit = await core.stepUnit(cp.unit);
  else assert.fail(`Unknown operation ${op}`);
  return next;
}
class ControlStop extends Error { constructor(status) { super(status); this.status = status; } }
export async function worker(run) {
  const release = await lease(run); let identity, cp, loaded = null;
  const progress = (status, message = null) => atomic(resolve(run, 'progress.json'),
    { status, identity, progress_units: cp?.sequence ?? 0, message, flags: FLAGS });
  try {
    const protocol = unseal(await json(resolve(run, 'protocol.json'))), config = protocol.config;
    identity = digest(protocol); await verifyInputs(run, protocol);
    assert(process.env.LIFELINE_SUPERVISOR_ATTEMPT, 'Independent supervision is required');
    const budget = unseal(await json(resolve(run, 'absolute-budget.json')));
    assert.equal(budget.noResumeBudgetExtension, true);
    assert.equal(budget.jobSha256, await hashFile(resolve(run, 'supervised-job.json')));
    assert.equal(budget.protocolSha256, await hashFile(resolve(run, 'protocol.json')));
    assert.equal(budget.originalDeadlineEpochMs - budget.createdEpochMs, config.maxWallSeconds * 1000);
    const softDeadline = budget.createdEpochMs + config.stopNewStepsAfterSeconds * 1000;
    const exists = async name => Boolean(await readFile(resolve(run, name)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)));
    const control = async () => {
      if (Date.now() >= budget.originalDeadlineEpochMs) throw new ControlStop('STOPPED');
      if (await exists('STOP')) throw new ControlStop('STOPPED');
      if (await exists('PAUSE')) throw new ControlStop('PAUSED');
    };
    await quarantine(run);
    const fixture = config.recoveryFixture === true;
    // Rebuild the durable journal before writing progress, so restart cannot regress it.
    let durable = initialCheckpoint(identity, fixture), ordinal = 0;
    const refs = [];
    const stepNames = (await readdir(resolve(run, 'steps')).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error)))
      .filter(name => name.endsWith('.json')).sort();
    assert.deepEqual(stepNames, stepNames.map((_, index) => `${String(index).padStart(5, '0')}.json`), 'Durable journal has a gap or unexpected record');
    for (;;) {
      const name = `steps/${String(ordinal).padStart(5, '0')}.json`, path = resolve(run, name);
      const raw = await json(path, true); if (!raw) break;
      const record = unseal(raw);
      assert.equal(record.schema, 'lifeline-v3-calibration-cost-step-v1');
      assert.equal(record.identity, identity); assert.equal(record.ordinal, ordinal);
      assert.equal(record.previousCheckpointSha256, digest(seal(durable)));
      assert.equal(record.operation, operation(durable, config));
      const restored = checkpointBody(record.checkpoint, identity, fixture);
      assert.equal(restored.sequence, durable.sequence + 1);
      assert(Number.isFinite(record.elapsedMs) && record.elapsedMs >= 0);
      if (fixture) assert.equal(restored.fixtureCount, durable.fixtureCount + 1);
      durable = restored; refs.push({ path: name, sha256: await hashFile(path) }); ordinal++;
    }
    const rawCp = await json(resolve(run, 'checkpoint.json'), true);
    if (rawCp) {
      const saved = checkpointBody(rawCp, identity, fixture);
      assert(saved.sequence <= durable.sequence && saved.sequence >= Math.max(0, durable.sequence - 1), 'Checkpoint/journal sequence mismatch');
      if (saved.sequence === durable.sequence) assert.deepEqual(saved, durable);
      else assert.equal(digest(rawCp), unseal(await json(resolve(run, refs.at(-1).path))).previousCheckpointSha256);
    } else assert(durable.sequence <= 1, 'Journal exists without its prior checkpoint');
    cp = durable;
    await atomic(resolve(run, 'checkpoint.json'), seal(cp));
    await progress('RUNNING');
    await control();
    if (!fixture) {
      loaded = await loadFrozenCore(run, protocol);
      for (const key of ['root', 'proposal', 'unit']) if (cp[key]) loaded.core.validateCheckpoint(cp[key]);
    }
    const proofPath = resolve(run, 'observation.json');
    const oldProof = await json(proofPath, true);
    if (oldProof) {
      const proof = unseal(oldProof); assert.equal(proof.identity, identity);
      assert.equal(proof.checkpointSha256, digest(seal(cp))); assert.deepEqual(proof.stepRefs, refs);
      assert.deepEqual(proof.flags, FLAGS); await progress('COMPLETE'); return 0;
    }
    while (operation(cp, config)) {
      await control();
      if (Date.now() >= softDeadline) { cp.doneReason = 'SOFT_DEADLINE_PREFIX_SAVED'; break; }
      const op = operation(cp, config), startEpochMs = Date.now(), start = performance.now();
      if (fixture && config.fixtureBlockAt === cp.fixtureCount) {
        // Fixture-only synchronous unresponsive worker; the independent host must reap it.
        while (true) { /* bounded externally by the original deadline */ }
      }
      const next = await advance(cp, op, loaded?.core, config), elapsedMs = performance.now() - start;
      checkpointBody(seal(next), identity, fixture, loaded?.core);
      const record = seal({ schema: 'lifeline-v3-calibration-cost-step-v1', identity,
        ordinal: refs.length, operation: op, previousCheckpointSha256: digest(seal(cp)),
        checkpoint: seal(next), startEpochMs, finishedEpochMs: Date.now(), elapsedMs });
      const name = `steps/${String(refs.length).padStart(5, '0')}.json`;
      await immutable(resolve(run, name), record);
      // The record is durable first. If killed here, recovery adopts it once and never reruns the decision.
      if (fixture && config.fixtureCrashAfterRecord === next.sequence && !await exists('fixture-crashed-once')) {
        await writeFile(resolve(run, 'fixture-crashed-once'), 'durable orphan record\n', { flag: 'wx' }); process.exit(86);
      }
      cp = next; await atomic(resolve(run, 'checkpoint.json'), seal(cp));
      refs.push({ path: name, sha256: await hashFile(resolve(run, name)) }); await progress('RUNNING');
    }
    // Preserve core checkpoint bytes; an execution stop never censors or relabels the reusable trajectory.
    const reason = completionReason(cp, config);
    if (cp.doneReason) { cp.doneReason = null; }
    const unit = cp.unit ? unseal(cp.unit) : null;
    const proof = seal({ schema: 'lifeline-v3-calibration-cost-observation-v1', identity,
      fixture, flags: FLAGS, bindingIdentity: protocol.bindingIdentity,
      reason, checkpointSha256: digest(seal(cp)), stepRefs: refs, progressUnits: cp.sequence,
      rootPhase: cp.root ? unseal(cp.root).phase : null,
      proposalPhase: cp.proposal ? unseal(cp.proposal).phase : null,
      responsePlies: unit?.continuedPlies ?? 0, naturalTerminal: unit?.phase === 'NATURAL_TERMINAL',
      nativeOutcome: unit?.phase === 'NATURAL_TERMINAL' ? unit.outcome : null,
      originalDeadlineEpochMs: budget.originalDeadlineEpochMs,
      boundary: 'One cost prefix, at most one native outcome. No sixteen-unit calibration, no fitting, no promotion.' });
    await immutable(proofPath, proof); await progress('COMPLETE'); return 0;
  } catch (error) {
    if (error instanceof ControlStop) { if (identity) await progress(error.status); return 75; }
    if (identity) await progress('FATAL', error.message); throw error;
  } finally { loaded?.close(); await release(); }
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) {
  try {
    const command = process.argv[2]; assert(option('--root'), 'Explicit --root required');
    const run = resolve(option('--root'));
    if (command === 'prepare') {
      assert(option('--config'), 'Explicit reviewed config required');
      console.log(JSON.stringify(await prepare(run, option('--config'), {
        recoveryPath: option('--recovery-verification'), coreRecoveryPath: option('--core-recovery-verification') })));
    } else if (command === 'run') process.exitCode = await worker(run);
    else assert.fail('Expected prepare or run');
  } catch (error) { console.error(error.stack); process.exitCode = 78; }
}
