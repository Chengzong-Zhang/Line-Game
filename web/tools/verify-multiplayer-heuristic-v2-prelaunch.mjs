// Read-only evidence audit followed by a separate, immutable budget decision.
// It does not start a teacher, train a model, or rewrite a measured receipt.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const self = fileURLToPath(import.meta.url);
const root = resolve(dirname(self), '../..');
const dir = resolve(root, 'docs/verification/multiplayer-20261022');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const inputs = new Map();
async function read(path, expected) {
  path = resolve(path);
  const bytes = await readFile(path), sha256 = hash(bytes);
  if (expected) assert.equal(sha256, expected, path);
  inputs.set(path, sha256);
  return JSON.parse(bytes);
}
const ref = path => ({ path: resolve(path), sha256: inputs.get(resolve(path)) });
const flags = value => {
  assert.equal(value.teacherQualified, false);
  assert.equal(value.strengthVerified, false);
  assert.equal(value.productionPromoted, false);
  assert.equal(value.candidateOnly, true);
};
const reviewPath = resolve(dir, 'heuristic-v2-prelaunch-review-v1.json');
const review = await read(reviewPath, '63fd7c12b260660917afc5bbcac95501c3242bcb2b450a8fd55ec50710328fab');
const recovery = await read(review.recoveryRef.path, review.recoveryRef.sha256);
const cost = await read(review.actualRestorationRef.path, review.actualRestorationRef.sha256);
for (const value of [review, recovery, cost]) flags(value);
assert.equal(recovery.status, 'PASS_UNQUALIFIED_HEURISTIC_LABEL_ENTRY_RECOVERY_V2');
assert.equal(new Set(recovery.checks).size, 27);
for (const key of ['cooperative-stop-before-poll-is-terminal', 'stale-stop-snapshot-without-marker-rejected',
  'same-v2-cell-absolute-deadline', 'launcher-original-global-budget', 'heldout-alias-rejected',
  'cost-only-real-launcher-no-new-cell', 'duplicate-worker-rejected']) assert(recovery.checks.includes(key));
assert.equal(recovery.sourceHashesUnchanged, true);
assert.equal(recovery.inheritedRefsPreserved, true);
assert(recovery.elapsedMs < recovery.maximumWallMs);
for (const evidence of [recovery, cost]) {
  for (const [path, expected] of Object.entries(evidence.sourceHashes)) {
    const actual = hash(await readFile(path));
    assert.equal(actual, expected, path); inputs.set(path, actual);
  }
  for (const r of evidence.invocations ?? evidence.invocationRefs) await read(r.path, r.sha256);
}
for (const r of recovery.sourceSnapshotRefs) assert.equal(hash(await readFile(r.snapshotPath)), r.sha256);
assert.equal(cost.status, 'MEASURED_ACTUAL_V1_INHERITANCE_RESTORE_V2');
assert.equal(cost.measurementStart, 'ACTUAL_TYPED_LAUNCHER_SPAWN');
assert.equal(cost.maximumRestoreMs, 11248);
assert(cost.maximumRestoreMs < 15000);
assert.equal(cost.inheritedV1CompleteCells, 1363);
assert.equal(cost.inheritedTrialCompleteCells, 296);
assert.equal(cost.inheritedCompleteCells, 1659);
assert.equal(cost.inheritedLabels, 93);
assert.equal(cost.oldFailureCount, 5);
for (const key of ['newCellBudgetsCreated', 'newCellsComputed', 'newLabelsCreated']) assert.equal(cost[key], 0);
assert.equal(cost.unionProduced, false);
const handshakeRef = cost.invocations.find(r => r.path.endsWith('actual-typed-handshake-invocation.json'));
const invocation = await read(handshakeRef.path, handshakeRef.sha256);
assert.equal(invocation.code, 0); assert.equal(invocation.signal, null); assert.equal(invocation.stopRequested, false);
assert.equal(invocation.finishedEpochMs - invocation.invokedEpochMs, cost.actualLauncherAcknowledgementMs);
assert.deepEqual(JSON.parse(invocation.stdout), cost.actualTypedHandshake);
const supervisor = await read(cost.supervisorStateRef.path, cost.supervisorStateRef.sha256);
assert.equal(supervisor.status, 'COMPLETE'); assert.equal(supervisor.worker_pid, null);
assert.equal(supervisor.abnormal_exits, 0); assert.equal(supervisor.progress_units, 0);
const guardPath = resolve(cost.runRoot, 'original-deadline-guard.json');
const guard = await read(guardPath);
assert.equal(guard.status, 'COMPLETE_BEFORE_ORIGINAL_DEADLINE');
assert.equal(guard.originalDeadlineEpochMs, cost.actualTypedHandshake.originalDeadlineEpochMs);
assert.equal(guard.supervisorIdentity, supervisor.identity);
assert(guard.finishedEpochMs < guard.originalDeadlineEpochMs);
await read(review.parentProtocolRef.path, review.parentProtocolRef.sha256);
await read(review.inheritanceLedgerRef.path, review.inheritanceLedgerRef.sha256);
await read(review.oldFailureLedgerRef.path, review.oldFailureLedgerRef.sha256);
assert.equal(review.selectionCount, 109); assert.equal(review.pendingLabels, 16);
assert.equal(review.inheritedLabels, 93); assert.equal(review.inheritedCompleteCells, 1659);
assert.equal(review.missingKnownComputations.length, 21);
assert.equal(review.pendingProposalStates.length, 11);
assert.equal(review.maximumAdditionalCells, 21 + 11 * 8 * 2 * 2);
assert.equal(review.costModel.proposedTotalBudgetSeconds, 7200);
assert(review.costModel.projectedWith25PercentReserveMs < 7200_000);
assert(review.costModel.maximumRawCellBudgetSeconds > 7200);
assert.equal(review.heldoutBodiesRead, 0);
const draftPath = resolve(root, 'web/tools/configs/multiplayer-heuristic-distillation-unqualified-v2.draft.json');
const draft = await read(draftPath, 'b050b7418671adfe5471cde63c06551ecd1ff83225bb41d092c5098fe000b316');
assert.equal(draft.maxWallSeconds, 7200); assert.equal(draft.workerWallSeconds, 60);
assert.equal(draft.segmentSafetyMs, 2000); assert.equal(draft.cellStartMarginMs, 2000);
assert.deepEqual(draft.parentProtocolRef, review.parentProtocolRef);
for (const r of [draft.parentStopSummaryRef, draft.parentCoverageFailureRef]) await read(r.path, r.sha256);
// Recheck all inspected bytes before sealing the new decision.
for (const [path, expected] of inputs) assert.equal(hash(await readFile(path)), expected, path);
const outputPath = resolve(dir, 'heuristic-v2-budget-decision-r1.json');
const output = {
  schema: 'lifeline-heuristic-distillation-v2-budget-decision-v1',
  status: 'PASS_ACTUAL_V1_INHERITANCE_RESTORE_V2',
  teacherQualified: false, strengthVerified: false, productionPromoted: false, candidateOnly: true,
  reviewedAt: new Date().toISOString(), reviewer: '/root',
  approvedTotalBudgetSeconds: 7200, parentProtocolIdentity: cost.parentProtocolIdentity,
  inheritedV1CompleteCells: cost.inheritedV1CompleteCells, maximumRestoreMs: cost.maximumRestoreMs,
  measurementRef: review.actualRestorationRef, recoveryRef: review.recoveryRef,
  planningRef: ref(reviewPath), draftConfigRef: ref(draftPath), guardRef: ref(guardPath),
  sourceHashes: cost.sourceHashes,
  checkedInputCount: inputs.size, sourceSnapshotsVerified: recovery.sourceSnapshotRefs.length,
  inspectedInputHashes: Object.fromEntries(inputs),
  command: [process.execPath, self], verifierSha256: hash(await readFile(self)),
  control: 'Single new v2 run; original absolute 7200s budget is created once at launch. PAUSE/STOP markers and worker/guard enforce it; no old v1 resume or extension.',
  boundary: 'Local budget review within the user-authorized AI work. This is a distinct budget decision referencing unchanged measured evidence, not a new measurement, guarantee of completion, completed dataset, fitting, strength, or promotion. Training and UI timed windows must finish before launch.'
};
await writeFile(outputPath, JSON.stringify(output, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: output.status, path: outputPath, sha256: hash(await readFile(outputPath)), checkedInputs: inputs.size, approvedTotalBudgetSeconds: 7200 }));
