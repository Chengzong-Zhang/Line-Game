// Read-only audit: never executes the recovery producer or imports game/model code.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const [input, output] = process.argv.slice(2).map(path => resolve(path));
assert(input && output, 'receipt output');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = path => readFile(path);
const json = async path => JSON.parse(await bytes(path));
function unseal(value) {
  if (!Object.hasOwn(value, 'integrity')) return value;
  const { integrity, ...body } = value;
  assert.equal(sha(JSON.stringify(body)), integrity, 'sealed body mismatch');
  return body;
}
const ref = async path => ({ path, sha256: sha(await bytes(path)) });
const receipt = await json(input), root = receipt.fixtureRoot;
assert.equal(receipt.fixture, true);
assert.equal(new Set(receipt.checks).size, receipt.checks.length);
assert.equal(receipt.teacherQualified, false);
assert.equal(receipt.strengthVerified, false);
assert.equal(receipt.productionPromoted, false);
const sourceChecks = [];
for (const [path, expected] of Object.entries(receipt.sourceHashes)) {
  const actual = sha(await bytes(path)); sourceChecks.push({ path, expected, actual, matches: actual === expected });
}
const verifiedRefs = new Map();
async function verifyRef(value) {
  assert(value?.path && /^[a-f0-9]{64}$/.test(value.sha256));
  const actual = sha(await bytes(value.path)); assert.equal(actual, value.sha256, value.path);
  const previous = verifiedRefs.get(value.path); if (previous) assert.equal(previous, actual);
  verifiedRefs.set(value.path, actual);
}
await verifyRef(receipt.unionManifestRef);
const ledger = unseal(await json(resolve(root, 'clean/inheritance-ledger.json')));
const failures = unseal(await json(resolve(root, 'clean/old-failure-ledger.json')));
const union = unseal(await json(receipt.unionManifestRef.path));
for (const entry of ledger.entries) {
  for (const value of [entry.proposalOrigin?.proposalRef, entry.labelOrigin?.labelRef,
    ...entry.cellOrigins.flatMap(origin => [origin.cellRef, origin.budgetRef]),
    ...entry.oldFailures.flatMap(origin => [origin.cellRef, origin.budgetRef, origin.checkpointRef])].filter(Boolean)) await verifyRef(value);
}
for (const entry of union.entries) {
  for (const value of [entry.origin.proposalOrigin?.proposalRef, entry.origin.labelOrigin?.labelRef,
    ...entry.origin.cellOrigins.flatMap(origin => [origin.cellRef, origin.budgetRef])].filter(Boolean)) await verifyRef(value);
}
assert.deepEqual(failures.failures.map(row => row.status).sort(), ['BUDGET_EXHAUSTED', 'INCOMPLETE']);
assert(union.entries.some(entry => new Set(entry.origin.cellOrigins.map(origin => origin.protocolRef.identity)).size === 2));
const runs = [];
for (const name of ['clean', 'resumed', 'after-cell', 'corrupt-checkpoint', 'corrupt-result', 'corrupt-input', 'duplicate', 'controls', 'supervised', 'paused-launch', 'lost-ack']) {
  const directory = resolve(root, name), names = await readdir(directory), row = { name, evidence: {} };
  for (const filename of ['progress.json', 'verification.json', 'supervisor-state.json', 'proposal-budget-watch.json', 'original-deadline-guard.json', 'absolute-budget.json']) {
    if (!names.includes(filename)) continue;
    const path = resolve(directory, filename), value = unseal(await json(path));
    row.evidence[filename] = { ...await ref(path), status: value.status ?? null,
      attempts: value.attempts ?? null, workerPid: value.worker_pid ?? null,
      error: value.error ?? null, originalDeadlineEpochMs: value.originalDeadlineEpochMs ?? null };
  }
  if (names.includes('supervisor-events.jsonl')) {
    const path = resolve(directory, 'supervisor-events.jsonl');
    const events = String(await bytes(path)).trim().split(/\r?\n/).map(line => JSON.parse(line));
    row.events = { ...await ref(path), rows: events };
    const state = unseal(await json(resolve(directory, 'supervisor-state.json')));
    assert.equal(state.worker_pid, null);
    assert(['COMPLETE', 'STOPPED'].includes(state.status));
    if (name === 'supervised') assert.deepEqual(events.filter(e => e.type === 'WORKER_EXIT').map(e => e.code), [71, 0]);
    if (name === 'paused-launch') {
      for (const event of ['PAUSED', 'EXPLICIT_RESUME', 'COMPLETE']) assert(events.some(e => e.type === event));
      const budget = unseal(await json(resolve(directory, 'absolute-budget.json')));
      const guard = unseal(await json(resolve(directory, 'original-deadline-guard.json')));
      assert.equal(guard.originalDeadlineEpochMs, budget.originalDeadlineEpochMs);
      assert(guard.finishedEpochMs < budget.originalDeadlineEpochMs);
      row.deadlineBoundary = { originalBudgetEpochMs: budget.originalDeadlineEpochMs,
        resumedSupervisorEpochMs: state.deadline_epoch_ms,
        supervisorExtensionMs: state.deadline_epoch_ms - budget.originalDeadlineEpochMs,
        guardOriginalDeadlineEpochMs: guard.originalDeadlineEpochMs,
        note: 'Supervisor own deadline changed; original-budget file and independent guard retain original bound.' };
    }
    if (name === 'lost-ack') { assert(names.includes('STOP')); assert(events.some(e => e.type === 'STOPPED')); }
  }
  row.launchReceipts = [];
  for (const filename of names.filter(name => /^worker-\d+\.launch\.json$/.test(name))) {
    const path = resolve(directory, filename), value = await json(path);
    assert(Number.isInteger(value.worker_pid) && value.worker_pid > 0);
    row.launchReceipts.push({ ...await ref(path), workerPid: value.worker_pid, attempt: value.attempt });
  }
  runs.push(row);
}
const directChecks = ['inherited-complete-original-bytes', 'old-failures-remain-failed', 'mixed-cell-origin-union',
  'detached-supervisor-recovery', 'lost-launch-ack-fails-closed'];
const report = { schema: 'lifeline-heuristic-label-recovery-readonly-audit-v1',
  status: sourceChecks.every(row => row.matches) ? 'PASS_READONLY_RECEIPT_ARTIFACT_AUDIT' : 'PASS_HISTORICAL_RECEIPT_ARTIFACTS_CURRENT_SOURCE_CHANGED',
  receiptRef: await ref(input), fixtureRoot: root, declaredChecks: receipt.checks.length,
  sourceChecks, matchingCurrentSourceCount: sourceChecks.filter(row => row.matches).length,
  verifiedInheritedAndUnionRefs: [...verifiedRefs].map(([path, sha256]) => ({ path, sha256 })),
  failureStatuses: failures.failures.map(row => row.status), unionEntries: union.entries.length,
  checks: receipt.checks.map(name => ({ name, independentCoverage: directChecks.includes(name)
    ? 'Artifact hashes or persisted supervisor event records checked; see runs and references.'
    : 'Producer assertion claimed by receipt; residual files inspected where available. No independent replay or per-execute exit receipt in r2.' })),
  runs, command: process.argv,
  limits: ['No producer, game engine, model, training, fault injection or timing was run.',
    'Current source mismatch does not invalidate historical bytes; it prevents use of r2 as current launch qualification.',
    'The r2 report stores final checks only. Most direct execute() child results were not persisted as individual receipts; the old verifier source bytes were not retained here.',
    'Supervisor snapshots and events show recorded terminal states; current process liveness is a separate CIM observation.',
    'Clean fixture original failure was explicitly synthetic. No real large-board strength, training or sub-second response claim.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, sourceMatches: `${report.matchingCurrentSourceCount}/${sourceChecks.length}`,
  references: verifiedRefs.size, runs: runs.length, output: basename(output) }));
