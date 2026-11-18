// Prepare a new serial campaign; copy only complete, source-bound producer evidence.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFENSIVE_TRAINING_CONTRACT } from '../web前端/DefensiveTrainingTeacher.js';
import { SOURCES } from './defensive-training-data-v1.mjs';
import { readDefensiveManifest, readDefensiveSample } from './train-defensive-policy-v1.mjs';
import { sourceClosure } from './prepare-product-teacher-pilot-20261118.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const campaign = resolve(root, 'web/tools/defensive-data-campaign-v1.mjs');
const wrapper = resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs');
const supervisor = resolve(root, 'web/tools/supervise-three-player-job.mjs');
const guardian = resolve(root, 'web/tools/windows-job-guardian-20261117.ps1');
const protocol = resolve(root, 'working/docs/verification/high-level-ai-20261117/CONTINUATION-STANDARD-G11-PROTOCOL-v1-20261118.md');
const limits = Object.freeze({ maxNodes: 1000000, timeMs: 30000, maxVerificationNodes: 1000000, verificationTimeMs: 45000 });
const sha = b => createHash('sha256').update(b).digest('hex'), digest = x => sha(JSON.stringify(x));
const bytes = x => Buffer.from(`${JSON.stringify(x)}\n`), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const check = (ok, message) => { if (!ok) throw new Error(message); };
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const unseal = v => { const { integrity, ...body } = v ?? {}; check(integrity === digest(body), 'Evidence seal mismatch'); return body; };
const filesFor = id => ['input.json', 'manifest.json', 'checkpoint.json', 'progress.json', `samples/${id}.json`];
async function hashes(paths) { const out = {}; for (const p of [...new Set(paths)].sort()) out[p] = sha(await readFile(p)); return out; }
async function exclusive(path, data) { const f = await open(path, 'wx'); try { await f.writeFile(data); await f.sync(); } finally { await f.close(); } }

// Shared by production import and the small interruption fixture. No teacher call.
export async function inspectReusableShard(shard, row, budget, expected = null, originalBudget = budget) {
  check(budget && Number.isInteger(budget.maxNodes) && Number.isFinite(budget.timeMs)
    && Number.isInteger(budget.maxVerificationNodes) && Number.isFinite(budget.verificationTimeMs), 'Invalid budget');
  check(same(budget, originalBudget), 'Producer and verification budget changed');
  const paths = filesFor(row.id).map(name => resolve(shard, name)), raw = await Promise.all(paths.map(p => readFile(p)));
  check(raw[0].equals(bytes([row])), 'Exact producer input bytes or key order changed');
  const sourceHashes = {};
  for (const path of SOURCES) sourceHashes[path] = sha(await readFile(resolve(root, path)));
  const identity = digest({ source_hashes: sourceHashes, input_sha256: sha(raw[0]),
    settings: { maxNodes: budget.maxNodes, timeMs: budget.timeMs }, contract: DEFENSIVE_TRAINING_CONTRACT });
  const loaded = await readDefensiveManifest(shard), manifest = loaded.manifest, cp = unseal(JSON.parse(raw[2])), progress = JSON.parse(raw[3]);
  const sample = await readDefensiveSample(shard, manifest, manifest.samples[0]);
  check(manifest.identity === identity && same(manifest.source_hashes, sourceHashes) && manifest.input_sha256 === sha(raw[0])
    && manifest.samples.length === 1 && manifest.samples[0].id === row.id && manifest.samples[0].split === row.split
    && manifest.samples[0].sha256 === sha(raw[4]) && cp.identity === identity && cp.units === 1 && cp.completed?.length === 1
    && cp.completed[0].id === row.id && cp.completed[0].split === row.split && cp.completed[0].path === `samples/${row.id}.json`
    && cp.completed[0].sha256 === sha(raw[4]) && progress.identity === identity && progress.status === 'COMPLETE'
    && progress.progress_units === 1 && progress.completed_samples === 1 && progress.total_samples === 1
    && sample.identity === identity && sample.sourceStateHash === digest(row.state) && same(sample.sourceState, row.state),
  'Producer complete evidence mismatch');
  const result = { identity, file_hashes: Object.fromEntries(paths.map((p, i) => [filesFor(row.id)[i], sha(raw[i])])) };
  if (expected) check(expected.shard_identity === identity && expected.shard_input_sha256 === sha(raw[0])
    && expected.sample_sha256 === sha(raw[4]) && expected.qualification?.method === 'frozen_producer_completed_source_bound_check'
    && expected.qualification.producer_progress === 'COMPLETE'
    && expected.qualification.manifest_sha256 === sha(raw[1]) && expected.qualification.checkpoint_sha256 === sha(raw[2])
    && expected.qualification.progress_sha256 === sha(raw[3]), 'Parent outcome/producer proof mismatch');
  return { ...result, paths, raw };
}
export async function copyReusableShard(source, target, row, budget, expected = null, originalBudget = budget) {
  const inspected = await inspectReusableShard(source, row, budget, expected, originalBudget);
  await mkdir(target); await mkdir(resolve(target, 'samples'));
  for (const [i, name] of filesFor(row.id).entries()) await exclusive(resolve(target, name), inspected.raw[i]);
  const copied = await inspectReusableShard(target, row, budget, expected, originalBudget);
  check(same(copied.file_hashes, inspected.file_hashes), 'Copied bytes changed');
  return { identity: copied.identity, file_hashes: copied.file_hashes };
}
function orderEligible(items) {
  const trainGroups = ['b-0', 'b-1', 'b-2', 'b-3', 'a-0', 'a-1', 'a-2', 'a-3'], validationGroups = ['b-4', 'a-4'];
  check(items.every(x => x.row.split === (trainGroups.includes(x.meta.group) ? 'train'
    : validationGroups.includes(x.meta.group) ? 'validation' : null)), 'Group and split mismatch');
  const bins = {};
  for (const group of [...trainGroups, ...validationGroups]) {
    const member = items.filter(x => x.meta.group === group), strata = ['early', 'middle', 'late'].flatMap(phase =>
      ['BLACK', 'WHITE'].map(actor => member.filter(x => x.meta.phase === phase && x.meta.actor === actor)
        .sort((a, b) => a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0)));
    bins[group] = [];
    while (strata.some(s => s.length)) for (const s of strata) if (s.length) bins[group].push(s.shift());
  }
  check(Object.values(bins).reduce((n, b) => n + b.length, 0) === items.length, 'Unexpected group or phase/actor');
  const cursor = { train: 0, validation: 0 }, out = [];
  function take(split) {
    const groups = split === 'train' ? trainGroups : validationGroups;
    for (let k = 0; k < groups.length; k++) {
      const i = (cursor[split] + k) % groups.length, bin = bins[groups[i]];
      if (bin.length) { cursor[split] = (i + 1) % groups.length; out.push(bin.shift()); return true; }
    }
    return false;
  }
  while (true) { let took = false; for (const split of ['train', 'train', 'train', 'train', 'validation']) took = take(split) || took; if (!took) break; }
  return out;
}
async function prepare(parentArg, runArg, deadlineArg) {
  check(process.platform === 'win32' && !process.execArgv.length && !process.env.NODE_OPTIONS && !process.env.NODE_PATH,
    'Expected unmodified Windows Node runtime');
  check(isAbsolute(parentArg ?? '') && isAbsolute(runArg ?? '') && within(parentArg, base) && within(runArg, base), 'Use absolute local paths');
  const realBase = await realpath(base), parent = await realpath(parentArg), realParent = await realpath(dirname(runArg));
  check(within(parent, realBase) && (norm(realParent) === norm(realBase) || within(realParent, realBase)), 'Path escapes workspace');
  const get = n => resolve(parent, n), tracked = new Set(), read = async p => { tracked.add(p); return readFile(p); };
  const json = async p => JSON.parse(await read(p));
  const oldPrep = unseal(await json(get('preparation.json'))), oldLaunch = unseal(await json(get('launch-identity.json')));
  const oldReady = await json(get('frozen-ready.json')), oldJobRaw = await read(get('job.json')), oldJob = JSON.parse(oldJobRaw);
  const oldPlanRaw = await read(get('plan.json')), oldPlan = JSON.parse(oldPlanRaw), oldInputRaw = await read(get('input.json'));
  const input = JSON.parse(oldInputRaw), cp = unseal(await json(get('campaign-checkpoint.json')));
  const progress = await json(get('progress.json')), supervisorState = unseal(await json(get('supervisor-state.json')));
  check(oldPrep.schema === 'lifeline-night-campaign-preparation-v1' && oldReady.preparation_sha256 === sha(await read(get('preparation.json')))
    && oldReady.input_sha256 === sha(oldInputRaw) && oldReady.plan_sha256 === sha(oldPlanRaw) && oldReady.job_sha256 === sha(oldJobRaw)
    && oldLaunch.raw_job_sha256 === sha(oldJobRaw) && supervisorState.status === 'COMPLETE'
    && supervisorState.identity === oldLaunch.expected_supervisor_identity && supervisorState.worker_identity === cp.identity
    && progress.status === 'COMPLETE' && progress.identity === cp.identity && progress.campaign_outcome === 'TARGET_MET_DATASET_READY_NOT_TRAINED'
    && same(progress.qualified_samples, { train: 32, validation: 8 }) && same(oldPlan.targets, { train: 32, validation: 8 })
    && same(oldPlan.limits, limits) && Array.isArray(input) && input.length === 389 && oldPrep.mapping?.length === input.length,
  'Parent completion/configuration mismatch');
  const powershellPath = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), parentIdentity = {};
  for (const p of [supervisor, guardian, powershellPath, process.execPath, ...oldJob.identity_files.map(p => resolve(oldJob.cwd, p))])
    parentIdentity[p] = sha(await read(p));
  check(same(parentIdentity, oldLaunch.expected_identity_files)
    && digest({ raw_job_sha256: sha(oldJobRaw), identity_files: parentIdentity }) === supervisorState.identity,
  'Parent supervisor/source identity drift');
  const sourceHashes = {};
  for (const p of SOURCES) sourceHashes[p] = sha(await read(resolve(root, p)));
  const oldManifestRaw = await read(get('dataset/manifest.json')), oldManifest = JSON.parse(oldManifestRaw);
  check(cp.dataset?.manifest_sha256 === sha(oldManifestRaw) && cp.dataset.count === 40
    && oldManifest.identity === cp.dataset.identity && same(oldManifest.source_hashes, sourceHashes)
    && same(oldManifest.contract, DEFENSIVE_TRAINING_CONTRACT) && oldManifest.samples?.length === 40,
  'Parent dataset/source mismatch');
  const oldSources = Object.keys(oldPrep.source_hashes ?? {});
  check(oldSources.length && same(await hashes(oldSources), oldPrep.source_hashes), 'Parent frozen source drift');
  for (const p of oldSources) tracked.add(p);
  const outcomes = cp.outcomes, selected = [], eligible = [], prior = new Set();
  check(Array.isArray(outcomes) && outcomes.length <= input.length, 'Invalid parent outcome list');
  for (let i = 0; i < input.length; i++) {
    const row = input[i], meta = oldPrep.mapping[i], outcome = outcomes[i];
    check(meta?.index === i && meta.id === row.id && meta.split === row.split && meta.actor === row.state.currentPlayer
      && meta.state_sha256 === digest(row.state) && meta.canonical_state_sha256 === digest(canonical(row.state))
      && !prior.has(meta.canonical_state_sha256), 'Parent input/mapping/duplicate mismatch');
    prior.add(meta.canonical_state_sha256);
    if (outcome) {
      check(outcome.index === i && outcome.id === row.id && outcome.split === row.split
        && outcome.source_sha256 === meta.state_sha256 && outcome.campaign_identity === cp.identity, 'Parent outcome mismatch');
      const receiptRaw = await read(get(`receipts/${String(i).padStart(6, '0')}.json`)), receipt = unseal(JSON.parse(receiptRaw));
      const { receipt_sha256, ...record } = outcome;
      check(sha(receiptRaw) === receipt_sha256 && same(receipt, record), 'Parent outcome receipt mismatch');
      if (outcome.kind === 'QUALIFIED') selected.push({ row, meta, outcome, old_index: i });
      else if (outcome.kind === 'SKIPPED_QUOTA') eligible.push({ row, meta, old_index: i, reason: 'prior_quota_skip' });
      else check(['NO_LABEL', 'VERIFY_BUDGET_UNKNOWN'].includes(outcome.kind), 'Unknown parent outcome');
    } else eligible.push({ row, meta, old_index: i, reason: 'unprocessed' });
  }
  check(selected.length === 40 && selected.filter(x => x.row.split === 'train').length === 32
    && selected.filter(x => x.row.split === 'validation').length === 8 && eligible.length === 324
    && eligible.filter(x => x.row.split === 'train').length === 279
    && eligible.filter(x => x.row.split === 'validation').length === 45, 'Unexpected parent candidate scope');
  check(oldManifest.campaign_provenance?.campaign_identity === cp.identity
    && oldManifest.campaign_provenance.lineage?.length === 40 && selected.every((item, i) => {
      const record = oldManifest.samples[i], line = oldManifest.campaign_provenance.lineage[i];
      return record?.id === item.row.id && record.split === item.row.split && line?.id === item.row.id
        && line.source_sha256 === item.outcome.source_sha256 && line.original_sample_sha256 === item.outcome.sample_sha256
        && line.shard_input_sha256 === item.outcome.shard_input_sha256 && line.shard_identity === item.outcome.shard_identity
        && line.output_sample_sha256 === record.sha256 && same(line.qualification, item.outcome.qualification);
    }), 'Parent dataset lineage mismatch');
  const ordered = orderEligible(eligible), rows = [...selected, ...ordered].map(x => x.row);
  check(rows.length === 364 && new Set(rows.map(r => digest(canonical(r.state)))).size === 364, 'Continuation input duplicates');
  const deadline = Number(deadlineArg), now = Date.now(), start = oldPrep.start_epoch_ms;
  check(Number.isSafeInteger(deadline) && Number.isSafeInteger(start) && start === 1794952388343
    && deadline > now && deadline === 1794966600000, 'Expected frozen 09:50 continuation deadline');
  const seconds = Math.floor((deadline - now) / 1000); check(seconds > 0, 'No data time remains');
  const run = resolve(runArg), shards = resolve(run, 'shards'), copies = [], parentMap = [];
  const closure = await sourceClosure(), sourcePaths = [...new Set([...closure.files, self, protocol, ...tracked])].sort();
  const sourceBefore = await hashes(sourcePaths);
  // Validate every parent shard before creating output. Exact bytes prevent reserialization drift.
  for (const item of selected) {
    const src = get(`shards/${String(item.old_index).padStart(6, '0')}`);
    const checked = await inspectReusableShard(src, item.row, limits, item.outcome);
    copies.push({ src, checked, ...item });
  }
  check(same(await hashes(sourcePaths), sourceBefore), 'Parent evidence changed during inspection');
  await mkdir(run); check(within(await realpath(run), realBase), 'Output escapes workspace'); await mkdir(shards);
  for (const [index, item] of copies.entries()) {
    const target = resolve(shards, String(index).padStart(6, '0'));
    const result = await copyReusableShard(item.src, target, item.row, limits, item.outcome);
    check(same(result.file_hashes, item.checked.file_hashes), 'Source changed during copy');
    parentMap.push({ index, old_index: item.old_index, id: item.row.id, split: item.row.split,
      parent_receipt_sha256: item.outcome.receipt_sha256, shard_identity: result.identity, file_hashes: result.file_hashes });
  }
  const map = { schema: 'lifeline-continuation-parent-import-v1', parent, parent_checkpoint_sha256: sha(await readFile(get('campaign-checkpoint.json'))),
    parent_manifest_sha256: sha(oldManifestRaw), adopted: parentMap,
    new_candidates: ordered.map((x, i) => ({ index: i + 40, old_index: x.old_index, id: x.row.id, split: x.row.split,
      group: x.meta.group, phase: x.meta.phase, actor: x.meta.actor, reason: x.reason })),
    semantics: 'First 40 are prior qualified producer evidence, not new searches; 324 candidates exclude previously attempted outcomes.' };
  const inputPath = resolve(run, 'input.json'), planPath = resolve(run, 'plan.json'), jobPath = resolve(run, 'job.json');
  const mapPath = resolve(run, 'parent-import.json'), readyPath = resolve(run, 'frozen-ready.json');
  const inputBytes = bytes(rows), mapBytes = bytes({ ...map, integrity: digest(map) });
  await exclusive(inputPath, inputBytes); await exclusive(mapPath, mapBytes);
  const plan = { schema: 'lifeline-defensive-campaign-plan-v1', scope: 'g11-duel-v3', input: inputPath,
    supervisor_job: jobPath, deadline_epoch_ms: deadline, max_interrupted_retries: 2, limits, targets: { train: 96, validation: 24 } };
  const copyPaths = parentMap.flatMap(x => filesFor(x.id).map(name => resolve(shards, String(x.index).padStart(6, '0'), name)));
  const identityFiles = [...new Set([wrapper, ...sourcePaths, inputPath, planPath, mapPath, ...copyPaths, readyPath])];
  const job = { schema: 'lifeline-supervised-job-v1', run_root: run, cwd: root,
    command: [process.execPath, campaign, '--plan', planPath, '--run-root', run], identity_files: identityFiles,
    max_wall_seconds: seconds, absolute_deadline_epoch_ms: deadline, worker_wall_seconds: seconds,
    max_restarts: 2, max_no_progress_exits: 2, poll_ms: 1000, stop_grace_seconds: 5 };
  const planBytes = bytes(plan), jobBytes = bytes(job); await exclusive(planPath, planBytes); await exclusive(jobPath, jobBytes);
  const body = { schema: 'lifeline-defensive-continuation-preparation-v1', parent, root, start_epoch_ms: start,
    deadline_epoch_ms: deadline, total_deadline_epoch_ms: start + 8 * 3600000,
    suggested_deadline_epoch_ms: Math.min(now + 90 * 60000, Date.parse('2026-11-18T09:30:00+08:00')),
    source_hashes: sourceBefore, input_sha256: sha(inputBytes), parent_import_sha256: sha(mapBytes),
    plan_sha256: sha(planBytes), job_sha256: sha(jobBytes), adopted: 40, eligible_new: 324,
    targets: { train: 96, validation: 24 }, limitations: 'Not started; cached adoption is not a new teacher search.' };
  const prepBytes = bytes({ ...body, integrity: digest(body) }); await exclusive(resolve(run, 'preparation.json'), prepBytes);
  const ready = bytes({ schema: 'lifeline-defensive-continuation-ready-v1', input_sha256: sha(inputBytes),
    parent_import_sha256: sha(mapBytes), plan_sha256: sha(planBytes), job_sha256: sha(jobBytes), preparation_sha256: sha(prepBytes) });
  const powershell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), identity = {};
  for (const p of [supervisor, guardian, powershell, process.execPath, ...job.identity_files.map(p => resolve(job.cwd, p))])
    identity[p] = norm(p) === norm(readyPath) ? sha(ready) : sha(await readFile(p));
  const expectedIdentity = digest({ raw_job_sha256: sha(jobBytes), identity_files: identity });
  const launch = { schema: 'lifeline-defensive-continuation-launch-v1', expected_supervisor_identity: expectedIdentity,
    raw_job_sha256: sha(jobBytes), expected_identity_files: identity, limitation: 'Independently compare actual supervisor identity.' };
  await exclusive(resolve(run, 'launch-identity.json'), bytes({ ...launch, integrity: digest(launch) }));
  check(same(await hashes(sourcePaths), sourceBefore) && sha(await readFile(inputPath)) === sha(inputBytes)
    && sha(await readFile(mapPath)) === sha(mapBytes) && sha(await readFile(planPath)) === sha(planBytes)
    && sha(await readFile(jobPath)) === sha(jobBytes) && sha(await readFile(resolve(run, 'preparation.json'))) === sha(prepBytes)
    && Date.now() < deadline, 'Freeze drift or deadline');
  for (const item of parentMap) {
    const copied = await inspectReusableShard(resolve(shards, String(item.index).padStart(6, '0')), rows[item.index], limits);
    check(same(copied.file_hashes, item.file_hashes), 'Copied shard drift before readiness');
  }
  await exclusive(readyPath, ready);
  console.log(JSON.stringify({ status: 'FROZEN_NOT_STARTED', run_root: run, deadline_epoch_ms: deadline,
    suggested_deadline_epoch_ms: body.suggested_deadline_epoch_ms, adopted: 40, eligible_new: 324, expected_supervisor_identity: expectedIdentity }));
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  check(process.argv.length === 6 && process.argv[2] === '--prepare',
    'Usage: node prepare-defensive-continuation-20261118.mjs --prepare ABS_PARENT ABS_NEW_RUN DEADLINE_EPOCH_MS');
  await prepare(process.argv[3], process.argv[4], process.argv[5]);
}
