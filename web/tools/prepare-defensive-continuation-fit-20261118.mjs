// Freeze an isolated fit job from a completed qualified campaign; never launch it.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDefensiveManifest, readDefensiveSample, checkDefensiveSplits } from './train-defensive-policy-v1.mjs';
import { sourceClosure } from './prepare-product-teacher-pilot-20261118.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const trainer = resolve(root, 'web/tools/train-defensive-policy-v1.mjs');
const wrapper = resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs');
const supervisor = resolve(root, 'web/tools/supervise-three-player-job.mjs');
const guardian = resolve(root, 'web/tools/windows-job-guardian-20261117.ps1');
const design = resolve(root, 'working/docs/verification/high-level-ai-20261117/NIGHT-STANDARD-G11-PROTOCOL-v1-20261118.md');
const continuationProtocol = resolve(root, 'working/docs/verification/high-level-ai-20261117/CONTINUATION-STANDARD-G11-PROTOCOL-v1-20261118.md');
const python = resolve('C:/Users/zcz/anaconda3/envs/rl310/python.exe');
const sha = x => createHash('sha256').update(x).digest('hex');
const digest = x => sha(JSON.stringify(x));
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const bytes = x => Buffer.from(`${JSON.stringify(x)}\n`, 'utf8');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const check = (ok, message) => { if (!ok) throw new Error(message); };
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const unseal = value => { const { integrity, ...body } = value ?? {}; check(integrity === digest(body), 'Invalid evidence seal'); return body; };
const readJson = async p => JSON.parse(await readFile(p));
async function hashes(paths) {
  const out = {};
  for (const p of [...new Set(paths)].sort()) out[p] = sha(await readFile(p));
  return out;
}
async function exclusive(path, data) {
  const f = await open(path, 'wx'); try { await f.writeFile(data); await f.sync(); } finally { await f.close(); }
}
async function qualifiedEvidence(campaignRoot) {
  const get = name => resolve(campaignRoot, name), tracked = new Set();
  const read = async path => { tracked.add(path); return readFile(path); };
  const json = async path => JSON.parse(await read(path));
  const preparation = unseal(await json(get('preparation.json')));
  const launch = unseal(await json(get('launch-identity.json'))), ready = await json(get('frozen-ready.json'));
  const jobRaw = await read(get('job.json')), planRaw = await read(get('plan.json')), inputRaw = await read(get('input.json'));
  const job = JSON.parse(jobRaw), plan = JSON.parse(planRaw), input = JSON.parse(inputRaw);
  const supervisorState = unseal(await json(get('supervisor-state.json')));
  const checkpoint = unseal(await json(get('campaign-checkpoint.json'))), progress = await json(get('progress.json'));
  const prepHash = sha(await read(get('preparation.json')));
  const importRaw = await read(get('parent-import.json')), imported = unseal(JSON.parse(importRaw));
  check(preparation.schema === 'lifeline-defensive-continuation-preparation-v1'
    && ready.schema === 'lifeline-defensive-continuation-ready-v1' && ready.preparation_sha256 === prepHash
    && ready.parent_import_sha256 === sha(importRaw) && preparation.parent_import_sha256 === sha(importRaw)
    && ready.input_sha256 === sha(inputRaw) && ready.plan_sha256 === sha(planRaw) && ready.job_sha256 === sha(jobRaw)
    && preparation.input_sha256 === ready.input_sha256 && preparation.plan_sha256 === ready.plan_sha256
    && preparation.job_sha256 === ready.job_sha256 && launch.raw_job_sha256 === ready.job_sha256
    && supervisorState.identity === launch.expected_supervisor_identity && supervisorState.status === 'COMPLETE',
  'Campaign freeze or supervisor completion mismatch');
  check(job.schema === 'lifeline-supervised-job-v1' && norm(job.run_root) === norm(campaignRoot)
    && norm(job.cwd) === norm(root) && norm(plan.input) === norm(get('input.json'))
    && norm(plan.supervisor_job) === norm(get('job.json')) && plan.schema === 'lifeline-defensive-campaign-plan-v1'
    && same(plan.targets, { train: 96, validation: 24 }) && plan.deadline_epoch_ms === preparation.deadline_epoch_ms
    && job.absolute_deadline_epoch_ms === plan.deadline_epoch_ms && Array.isArray(input), 'Campaign config mismatch');
  const powershell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const currentIdentityFiles = {};
  for (const p of [supervisor, guardian, powershell, process.execPath, ...job.identity_files.map(p => resolve(job.cwd, p))])
    currentIdentityFiles[p] = sha(await read(p));
  check(same(currentIdentityFiles, launch.expected_identity_files)
    && digest({ raw_job_sha256: sha(jobRaw), identity_files: currentIdentityFiles }) === launch.expected_supervisor_identity,
  'Completed campaign supervisor identity files drifted');
  check(preparation.start_epoch_ms === 1794952388343
    && preparation.deadline_epoch_ms === 1794966600000
    && preparation.total_deadline_epoch_ms === preparation.start_epoch_ms + 8 * 3600000,
  'Campaign window mismatch');
  check(preparation.source_hashes?.[continuationProtocol] === sha(await read(continuationProtocol)), 'Continuation protocol not bound to data campaign');
  check(checkpoint.schema === 'lifeline-defensive-campaign-checkpoint-v1' && checkpoint.active === null
    && Array.isArray(checkpoint.outcomes) && progress.status === 'COMPLETE'
    && progress.identity === checkpoint.identity && supervisorState.worker_identity === checkpoint.identity
    && progress.progress_units === checkpoint.outcomes.length && progress.campaign_outcome === 'TARGET_MET_DATASET_READY_NOT_TRAINED'
    && same(progress.qualified_samples, { train: 96, validation: 24 }), 'Campaign is not complete at both quotas');
  const data = get('dataset'), manifestPath = resolve(data, 'manifest.json'), loaded = await readDefensiveManifest(data);
  await read(manifestPath);
  const manifest = loaded.manifest, qualified = checkpoint.outcomes.filter(o => o.kind === 'QUALIFIED');
  check(manifest.samples.length === 120 && qualified.length === 120 && checkpoint.dataset?.count === 120
    && checkpoint.dataset.identity === manifest.identity && checkpoint.dataset.manifest_sha256 === loaded.manifestHash
    && manifest.input_sha256 === sha(inputRaw) && manifest.campaign_provenance?.campaign_identity === checkpoint.identity
    && manifest.campaign_provenance?.schema === 'lifeline-defensive-campaign-dataset-v1'
    && manifest.campaign_provenance.lineage?.length === 120, 'Final dataset provenance mismatch');
  check(qualified.filter(o => o.split === 'train').length === 96 && qualified.filter(o => o.split === 'validation').length === 24,
    'Qualified outcomes do not match 96/24');
  check(imported.schema === 'lifeline-continuation-parent-import-v1' && imported.adopted?.length === 40
    && imported.new_candidates?.length === 324 && norm(imported.parent) === norm(preparation.parent), 'Parent import scope mismatch');
  const parent = resolve(imported.parent), parentCpRaw = await read(resolve(parent, 'campaign-checkpoint.json'));
  const parentCp = unseal(JSON.parse(parentCpRaw));
  check(norm(parent) === norm(resolve(root, 'working/tmp/high-level-ai-20261117/night-standard-g11-20261118-v2'))
    && imported.parent_manifest_sha256 === '6588b50ad43ecec1a9530d542f6251785a0a8d552d8ee2fddf936eca4408340f'
    && sha(parentCpRaw) === imported.parent_checkpoint_sha256
    && sha(await read(resolve(parent, 'dataset/manifest.json'))) === imported.parent_manifest_sha256, 'Original campaign evidence drift');
  for (let i = 0; i < 40; i++) {
    const adopted = imported.adopted[i], row = checkpoint.outcomes[i], old = parentCp.outcomes[adopted?.old_index];
    check(adopted?.index === i && row?.kind === 'QUALIFIED' && row.id === adopted.id && row.split === adopted.split
      && row.attempt_history?.[0]?.outcome === 'RECOVERED_SAMPLE' && old?.kind === 'QUALIFIED'
      && old.id === adopted.id && old.split === adopted.split && old.receipt_sha256 === adopted.parent_receipt_sha256
      && row.shard_identity === adopted.shard_identity && old.shard_identity === adopted.shard_identity,
    'Adopted outcome or parent mapping mismatch');
    const parentReceipt = await read(resolve(parent, 'receipts', `${String(adopted.old_index).padStart(6, '0')}.json`));
    const { receipt_sha256, ...oldRecord } = old;
    check(sha(parentReceipt) === receipt_sha256 && same(unseal(JSON.parse(parentReceipt)), oldRecord), 'Original receipt mismatch');
    const expectedNames = ['input.json', 'manifest.json', 'checkpoint.json', 'progress.json', `samples/${adopted.id}.json`];
    check(same(Object.keys(adopted.file_hashes), expectedNames), 'Incomplete adopted producer proof');
    for (const [name, expected] of Object.entries(adopted.file_hashes)) {
      check(sha(await read(resolve(parent, 'shards', String(adopted.old_index).padStart(6, '0'), name))) === expected
        && sha(await read(get(`shards/${String(i).padStart(6, '0')}/${name}`))) === expected, 'Adopted shard drift');
    }
  }
  const samples = [], provenance = [];
  for (let k = 0; k < 120; k++) {
    const row = qualified[k], record = manifest.samples[k], line = manifest.campaign_provenance.lineage[k];
    check(Number.isSafeInteger(row.index) && row.index >= 0 && row.index < input.length
      && row.id === input[row.index].id && row.split === input[row.index].split
      && row.source_sha256 === digest(input[row.index].state) && row.campaign_identity === checkpoint.identity
      && record.id === row.id && record.split === row.split && line.id === row.id
      && line.source_sha256 === row.source_sha256 && line.shard_identity === row.shard_identity
      && line.shard_input_sha256 === row.shard_input_sha256 && line.original_sample_sha256 === row.sample_sha256
      && line.output_sample_sha256 === record.sha256 && same(line.qualification, row.qualification), 'Lineage or input mismatch');
    const index = String(row.index).padStart(6, '0'), shard = get(`shards/${index}`);
    const receiptRaw = await read(get(`receipts/${index}.json`)), receipt = unseal(JSON.parse(receiptRaw));
    const { receipt_sha256, ...recorded } = row;
    check(sha(receiptRaw) === receipt_sha256 && same(receipt, recorded), 'Qualified receipt mismatch');
    const shardInputRaw = await read(resolve(shard, 'input.json'));
    const originalRaw = await read(resolve(shard, `samples/${row.id}.json`));
    check(sha(shardInputRaw) === row.shard_input_sha256 && same(JSON.parse(shardInputRaw), [input[row.index]])
      && sha(originalRaw) === row.sample_sha256, 'Producer input/sample mismatch');
    const original = unseal(JSON.parse(originalRaw));
    check(original.id === row.id && original.split === row.split && original.identity === row.shard_identity
      && original.sourceStateHash === row.source_sha256 && same(original.sourceState, input[row.index].state), 'Original producer source mismatch');
    if (row.qualification?.method === 'frozen_producer_completed_source_bound_check') {
      const proof = {};
      for (const [key, file] of [['manifest_sha256', 'manifest.json'], ['checkpoint_sha256', 'checkpoint.json'], ['progress_sha256', 'progress.json']]) {
        const raw = await read(resolve(shard, file));
        check(sha(raw) === row.qualification[key], 'Producer completion proof mismatch');
        proof[file] = JSON.parse(raw);
      }
      const producerCheckpoint = unseal(proof['checkpoint.json']), producerManifest = proof['manifest.json'], producerProgress = proof['progress.json'];
      check(row.qualification.producer_progress === 'COMPLETE' && producerProgress.status === 'COMPLETE'
        && producerProgress.identity === row.shard_identity && producerProgress.progress_units === 1
        && producerCheckpoint.identity === row.shard_identity && producerCheckpoint.units === 1
        && producerCheckpoint.completed?.length === 1 && producerCheckpoint.completed[0].sha256 === row.sample_sha256
        && producerManifest.identity === row.shard_identity && producerManifest.input_sha256 === row.shard_input_sha256
        && producerManifest.samples?.length === 1 && producerManifest.samples[0].sha256 === row.sample_sha256,
      'Producer manifest/checkpoint/progress mismatch');
    } else check(row.qualification?.method === 'source_bound_replay_for_unindexed_sample', 'Unknown qualification method');
    const value = await readDefensiveSample(data, manifest, record);
    check(sha(await read(resolve(data, record.path))) === record.sha256, 'Dataset sample changed during inspection');
    check(same(value, { ...original, identity: manifest.identity }), 'Dataset repackaging changed source or label');
    samples.push(value);
    provenance.push({ id: row.id, split: row.split, index: row.index, source_sha256: row.source_sha256,
      original_sample_sha256: row.sample_sha256, receipt_sha256, dataset_sample_sha256: record.sha256 });
  }
  checkDefensiveSplits(samples);
  check(new Set(provenance.map(x => x.id)).size === 120
    && new Set(samples.map(x => digest(canonical(x.sourceState)))).size === 120, 'Duplicate qualified IDs or complete states');
  const sourcePaths = Object.keys(preparation.source_hashes ?? {});
  check(sourcePaths.length && same(await hashes(sourcePaths), preparation.source_hashes), 'Frozen campaign source drift');
  for (const p of sourcePaths) tracked.add(p);
  return { preparation, manifestHash: loaded.manifestHash, provenance, data, tracked: [...tracked] };
}
async function prepare(campaignArg, outputArg) {
  check(process.platform === 'win32' && process.execArgv.length === 0 && !process.env.NODE_OPTIONS && !process.env.NODE_PATH,
    'Expected unmodified Windows Node runtime');
  check(isAbsolute(campaignArg ?? '') && isAbsolute(outputArg ?? '') && within(campaignArg, base) && within(outputArg, base),
    'Use absolute campaign and new fit paths inside standard workspace');
  const actualBase = await realpath(base), campaignRoot = await realpath(campaignArg), parent = await realpath(dirname(outputArg));
  check(within(campaignRoot, actualBase) && (norm(parent) === norm(actualBase) || within(parent, actualBase)), 'Path escapes workspace');
  const evidence = await qualifiedEvidence(campaignRoot), deadline = evidence.preparation.start_epoch_ms + 6 * 3600000;
  const seconds = Math.min(7200, Math.floor((deadline - Date.now()) / 1000));
  check(seconds > 0 && evidence.preparation.start_epoch_ms <= Date.now()
    && deadline <= evidence.preparation.total_deadline_epoch_ms, 'No fit window remains');
  const closure = await sourceClosure();
  const sources = [...new Set([...closure.files, self, design, continuationProtocol, python, ...evidence.tracked,
    resolve(root, 'web/tools/defensive-neural-inference-v1.mjs')])].sort();
  const before = await hashes(sources), run = resolve(outputArg), readyPath = resolve(run, 'frozen-ready.json');
  const jobPath = resolve(run, 'job.json'), prepPath = resolve(run, 'preparation.json');
  const identityFiles = [...new Set([wrapper, ...sources, readyPath])];
  const command = [process.execPath, trainer, '--data-root', evidence.data, '--run-root', run,
    '--architecture', 'relation-policy-g11-v1', '--device', 'cuda', '--python', python,
    '--updates', '1000', '--batch-size', '16', '--seed', '20261118', '--learning-rate', '0.001',
    '--max-new-units', '1120', '--max-seconds', String(seconds), '--max-verification-nodes-per-label', '1000000',
    '--verification-time-ms-per-label', '45000', '--resume'];
  const job = { schema: 'lifeline-supervised-job-v1', run_root: run, cwd: root, command, identity_files: identityFiles,
    max_wall_seconds: Math.min(seconds, 7200), absolute_deadline_epoch_ms: deadline,
    worker_wall_seconds: Math.min(seconds, 7200), max_restarts: 2, max_no_progress_exits: 2,
    poll_ms: 1000, stop_grace_seconds: 5 };
  check(same(await hashes(sources), before), 'Evidence changed during preparation');
  await mkdir(run); check(within(await realpath(run), actualBase), 'Fit path escapes workspace');
  const jobBytes = bytes(job); await exclusive(jobPath, jobBytes);
  const body = { schema: 'lifeline-continuation-fit-preparation-v1', campaign_root: campaignRoot, data_root: evidence.data,
    campaign_start_epoch_ms: evidence.preparation.start_epoch_ms, fit_deadline_epoch_ms: deadline,
    total_deadline_epoch_ms: evidence.preparation.total_deadline_epoch_ms, dataset_manifest_sha256: evidence.manifestHash,
    samples: evidence.provenance, source_hashes: before, job_sha256: sha(jobBytes),
    scope: 'Frozen, not started; development-only candidate, not strength or product admission.' };
  const prepBytes = bytes({ ...body, integrity: digest(body) }); await exclusive(prepPath, prepBytes);
  const readyBytes = bytes({ schema: 'lifeline-continuation-fit-ready-v1', job_sha256: sha(jobBytes), preparation_sha256: sha(prepBytes),
    dataset_manifest_sha256: evidence.manifestHash });
  const powershell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const identity = {};
  for (const p of [supervisor, guardian, powershell, process.execPath, ...job.identity_files.map(p => resolve(job.cwd, p))])
    identity[p] = norm(p) === norm(readyPath) ? sha(readyBytes) : sha(await readFile(p));
  const expected = digest({ raw_job_sha256: sha(jobBytes), identity_files: identity });
  const launch = { schema: 'lifeline-continuation-fit-launch-identity-v1', expected_supervisor_identity: expected,
    raw_job_sha256: sha(jobBytes), expected_identity_files: identity,
    limitation: 'Independently compare actual supervisor-state identity; no automatic expected-identity gate.' };
  await exclusive(resolve(run, 'launch-identity.json'), bytes({ ...launch, integrity: digest(launch) }));
  check(same(await hashes(sources), before) && sha(await readFile(jobPath)) === sha(jobBytes)
    && sha(await readFile(prepPath)) === sha(prepBytes) && Date.now() < deadline, 'Evidence changed or fit deadline reached');
  await exclusive(readyPath, readyBytes);
  console.log(JSON.stringify({ status: 'FROZEN_NOT_STARTED', run_root: run, deadline_epoch_ms: deadline,
    expected_supervisor_identity: expected, dataset_manifest_sha256: evidence.manifestHash }));
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  check(process.argv.length === 5 && process.argv[2] === '--prepare',
    'Usage: node prepare-defensive-continuation-fit-20261118.mjs --prepare ABS_COMPLETED_CAMPAIGN ABS_NEW_FIT_ROOT');
  await prepare(process.argv[3], process.argv[4]);
}
