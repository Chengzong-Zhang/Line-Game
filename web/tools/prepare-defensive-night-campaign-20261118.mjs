// Freeze a single serial data campaign; this program never launches workers.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceClosure } from './prepare-product-teacher-pilot-20261118.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const design = resolve(root, 'working/docs/verification/high-level-ai-20261117/NIGHT-CAMPAIGN-DESIGN-20261118.md');
const campaign = resolve(root, 'web/tools/defensive-data-campaign-v1.mjs');
const wrapper = resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs');
const supervisor = resolve(root, 'web/tools/supervise-three-player-job.mjs');
const guardian = resolve(root, 'web/tools/windows-job-guardian-20261117.ps1');
// Freeze-time decision; changing targets requires a new, separately reviewed run.
export const TARGETS = Object.freeze({ train: 32, validation: 8 });
const sha = x => createHash('sha256').update(x).digest('hex');
const digest = x => sha(JSON.stringify(x));
const bytes = x => Buffer.from(`${JSON.stringify(x)}\n`, 'utf8');
const check = (ok, message) => { if (!ok) throw new Error(message); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ordered = v => Array.isArray(v) ? v.map(ordered) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordered(v[k])])) : v;
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const unseal = value => { const { integrity, ...body } = value ?? {}; check(integrity === digest(body), 'Invalid preparation seal'); return body; };
// Match loadJob's ordered key construction, including repeated normalized keys.
export const supervisorIdentityPaths = (job, implicit) => [...implicit, ...job.identity_files.map(p => resolve(job.cwd, p))];
async function hashes(paths) {
  const out = {};
  for (const path of [...new Set(paths)].sort()) out[path] = sha(await readFile(path));
  return out;
}
async function exclusive(path, value) {
  const file = await open(path, 'wx'); try { await file.writeFile(value); await file.sync(); } finally { await file.close(); }
}
export function interleave(cohorts, metadata) {
  check(cohorts.length === 4 && metadata.length === 4, 'Exactly four cohorts required');
  const queues = { train: [], validation: [] }, seen = new Set(), seenIds = new Set();
  for (let i = 0; i < 4; i++) {
    const rows = cohorts[i], info = metadata[i];
    check(Array.isArray(rows) && rows.length === info.length, 'Cohort metadata mismatch');
    for (const [index, row] of rows.entries()) {
      const meta = info[index], canonical = digest(ordered(row.state));
      check(meta.id === row.id && meta.split === row.split && meta.cohort === i + 1
        && meta.state_sha256 === digest(row.state) && meta.canonical_state_sha256 === canonical
        && meta.actor === row.state?.currentPlayer && ['early', 'middle', 'late'].includes(meta.phase)
        && ['train', 'validation'].includes(row.split), 'State/source metadata mismatch');
      check(!seen.has(canonical) && !seenIds.has(row.id), 'Duplicate state or ID');
      seen.add(canonical); seenIds.add(row.id);
    }
    for (const split of ['train', 'validation']) queues[split].push(rows.map((row, index) => ({ row, meta: info[index], source_index: index }))
      .filter(item => item.row.split === split));
  }
  const counts = Object.fromEntries(Object.entries(queues).map(([split, bins]) => [split, bins.reduce((n, bin) => n + bin.length, 0)]));
  check(counts.train >= TARGETS.train && counts.validation >= TARGETS.validation, 'Candidate pool insufficient for split targets');
  const cursors = { train: 0, validation: 0 }, merged = [];
  function take(split) {
    const bins = queues[split];
    for (let offset = 0; offset < 4; offset++) {
      const i = (cursors[split] + offset) % 4;
      if (bins[i].length) { cursors[split] = (i + 1) % 4; merged.push(bins[i].shift()); return true; }
    }
    return false;
  }
  while (true) {
    let advanced = false;
    for (const split of ['train', 'train', 'train', 'train', 'validation']) advanced = take(split) || advanced;
    if (!advanced) break;
  }
  check(merged.length === counts.train + counts.validation, 'Lost candidate while interleaving');
  return { rows: merged.map(x => x.row), mapping: merged.map((x, index) => ({ index, id: x.row.id, split: x.row.split,
    source_cohort: x.meta.cohort, source_index: x.source_index, phase: x.meta.phase, actor: x.meta.actor,
    group: x.meta.group, state_sha256: x.meta.state_sha256, canonical_state_sha256: x.meta.canonical_state_sha256 })), counts };
}
async function prepare(corpusDir, outputDir, configPath) {
  check(process.platform === 'win32' && process.execArgv.length === 0 && !process.env.NODE_OPTIONS && !process.env.NODE_PATH,
    'Expected unmodified Windows Node runtime');
  check([corpusDir, outputDir, configPath].every(isAbsolute) && within(corpusDir, base) && within(outputDir, base),
    'Use absolute paths; corpus and new run root must be in the standard local workspace');
  const actualBase = await realpath(base), corpus = await realpath(corpusDir), parent = await realpath(dirname(outputDir));
  check(within(corpus, actualBase) && (norm(parent) === norm(actualBase) || within(parent, actualBase)), 'Path resolves outside workspace');
  const configBytes = await readFile(configPath), config = JSON.parse(configBytes);
  const start = config.start_epoch_ms, limits = config.limits;
  check(Number.isSafeInteger(start) && start > 0 && start <= Date.now() && Date.now() < start + 4 * 3600000,
    'Specify a campaign start epoch with data window remaining');
  check(limits && Number.isInteger(limits.maxNodes) && limits.maxNodes > 0 && Number.isFinite(limits.timeMs) && limits.timeMs > 0
    && Number.isInteger(limits.maxVerificationNodes) && limits.maxVerificationNodes > 0
    && Number.isFinite(limits.verificationTimeMs) && limits.verificationTimeMs > 0, 'Specify positive data/verification budgets');
  check(Number.isInteger(config.max_interrupted_retries) && config.max_interrupted_retries >= 0 && config.max_interrupted_retries <= 3,
    'Invalid interrupted-unit retry limit');
  const receiptPath = resolve(corpus, 'preparation.json'), receiptBytes = await readFile(receiptPath), receipt = unseal(JSON.parse(receiptBytes));
  check(receipt.schema === 'lifeline-standard-corpus-preparation-v1' && receipt.cohorts?.length === 4
    && same(receipt.validation_groups, ['a-4', 'b-4']), 'Wrong corpus preparation');
  check(isAbsolute(receipt.checkpoint_path ?? '') && isAbsolute(receipt.native_replay_path ?? '')
    && sha(await readFile(receipt.checkpoint_path)) === receipt.checkpoint_sha256
    && receipt.checkpoint_sha256 === '4515c01a39662ff84378fba1df526bd5d7ac51e2c4e66c792815a1275cce9e2e'
    && sha(await readFile(receipt.native_replay_path)) === receipt.native_replay_sha256
    && receipt.native_replay_sha256 === 'eab8ec89f2ab40a078230cd5061046fdeccb2ef666afc144bcdbec16d880154e',
  'Original arena evidence drift');
  const cohortPaths = [1, 2, 3, 4].map(i => resolve(corpus, `cohort-${i}.json`));
  const cohortBytes = await Promise.all(cohortPaths.map(p => readFile(p)));
  cohortBytes.forEach((data, i) => check(receipt.cohorts[i].file === `cohort-${i + 1}.json`
    && receipt.cohorts[i].sha256 === sha(data), 'Cohort source hash mismatch'));
  const sourcePaths = Object.keys(receipt.source_hashes ?? {});
  check(sourcePaths.length > 0 && same(await hashes(sourcePaths), receipt.source_hashes), 'Corpus source drift');
  const extracted = interleave(cohortBytes.map(x => JSON.parse(x)), receipt.cohorts.map(x => x.states));
  const closure = await sourceClosure(), allSources = [...new Set([...closure.files, self, design, ...sourcePaths,
    configPath, receiptPath, ...cohortPaths, receipt.checkpoint_path, receipt.native_replay_path])].sort();
  const frozenHashes = await hashes(allSources), inputBytes = bytes(extracted.rows);
  const run = resolve(outputDir), planPath = resolve(run, 'plan.json'), jobPath = resolve(run, 'job.json'), inputPath = resolve(run, 'input.json');
  const preparationPath = resolve(run, 'preparation.json'), launchPath = resolve(run, 'launch-identity.json');
  const readyPath = resolve(run, 'frozen-ready.json');
  const totalDeadline = start + 8 * 3600000, dataDeadline = start + 4 * 3600000;
  const plan = { schema: 'lifeline-defensive-campaign-plan-v1', scope: 'g11-duel-v3', input: inputPath,
    supervisor_job: jobPath, deadline_epoch_ms: dataDeadline, max_interrupted_retries: config.max_interrupted_retries,
    limits, targets: TARGETS };
  const identityFiles = [...new Set([wrapper, ...allSources, inputPath, planPath, readyPath])];
  const job = { schema: 'lifeline-supervised-job-v1', run_root: run, cwd: root,
    command: [process.execPath, campaign, '--plan', planPath, '--run-root', run], identity_files: identityFiles,
    max_wall_seconds: 14400, absolute_deadline_epoch_ms: dataDeadline, worker_wall_seconds: 14400,
    max_restarts: 2, max_no_progress_exits: 2, poll_ms: 1000, stop_grace_seconds: 5 };
  check(same(await hashes(allSources), frozenHashes), 'Source drift while preparing');
  await mkdir(run); // Exclusive directory, never replace existing evidence.
  check(within(await realpath(run), actualBase), 'Run root resolves outside workspace');
  await exclusive(inputPath, inputBytes);
  const planBytes = bytes(plan), jobBytes = bytes(job);
  await exclusive(planPath, planBytes); await exclusive(jobPath, jobBytes);
  check(same(await hashes(allSources), frozenHashes), 'Source drift during freeze');
  const body = { schema: 'lifeline-night-campaign-preparation-v1', root, start_epoch_ms: start,
    data_deadline_epoch_ms: dataDeadline, total_deadline_epoch_ms: totalDeadline,
    fit_target_deadline_epoch_ms: start + 6 * 3600000, counts: extracted.counts, mapping: extracted.mapping,
    source_hashes: frozenHashes, source_corpus_receipt_sha256: sha(receiptBytes), config_sha256: sha(configBytes),
    input_sha256: sha(inputBytes), plan_sha256: sha(planBytes), job_sha256: sha(jobBytes),
    scope: 'Prepared only. No teacher, training, evaluation or launch. Development-only game positions.' };
  const preparationBytes = bytes({ ...body, integrity: digest(body) });
  await exclusive(preparationPath, preparationBytes);
  // Ready is a required supervisor identity file, but is deliberately written
  // last. Compute its bytes up front without circularly binding launch identity.
  const readyBytes = bytes({ schema: 'lifeline-night-campaign-ready-v1', input_sha256: sha(inputBytes),
    plan_sha256: sha(planBytes), job_sha256: sha(jobBytes), preparation_sha256: sha(preparationBytes) });
  const powershell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const supervisorFiles = {};
  for (const p of supervisorIdentityPaths(job, [supervisor, guardian, powershell, process.execPath]))
    supervisorFiles[p] = norm(p) === norm(readyPath) ? sha(readyBytes) : sha(await readFile(p));
  const expectedIdentity = digest({ raw_job_sha256: sha(jobBytes), identity_files: supervisorFiles });
  const launch = { schema: 'lifeline-night-campaign-launch-identity-v1', expected_supervisor_identity: expectedIdentity,
    raw_job_sha256: sha(jobBytes), expected_identity_files: supervisorFiles,
    limitation: 'Compare actual supervisor-state identity with this separately stored expectation before relying on the run.' };
  await exclusive(launchPath, bytes({ ...launch, integrity: digest(launch) }));
  check(same(await hashes(allSources), frozenHashes) && sha(await readFile(inputPath)) === sha(inputBytes)
    && sha(await readFile(planPath)) === sha(planBytes) && sha(await readFile(jobPath)) === sha(jobBytes)
    && sha(await readFile(preparationPath)) === sha(preparationBytes), 'Frozen inputs changed before readiness');
  await exclusive(readyPath, readyBytes);
  console.log(JSON.stringify({ status: 'FROZEN_NOT_STARTED', run_root: run, counts: extracted.counts,
    data_deadline_epoch_ms: dataDeadline, total_deadline_epoch_ms: totalDeadline, expected_supervisor_identity: expectedIdentity }));
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  check(process.argv.length === 6 && process.argv[2] === '--prepare',
    'Usage: node prepare-defensive-night-campaign-20261118.mjs --prepare ABS_CORPUS ABS_NEW_RUN ABS_CONFIG_JSON');
  await prepare(process.argv[3], process.argv[4], process.argv[5]);
}
