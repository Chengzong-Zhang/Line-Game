// V2 keeps immutable v1/v3 successes and failures as their original artifacts.
// The parsed-input cache lasts one worker only; every new worker rereads hashes.
import assert from 'node:assert/strict';
import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sha, unseal } from './multiplayer-data-lib.mjs';
import { FLAGS, TIER, PREFIX, checkFlags, selectionInventory } from './multiplayer-heuristic-distillation-unqualified-lib-v1.mjs';

export { FLAGS, TIER, PREFIX, checkFlags };
export const hashValue = value => sha(JSON.stringify(value));
export const schema = kind => `${PREFIX}-${kind}-v2`;
export const computationIdentity = (teacher, sourceIdentity, point, response, horizon) =>
  hashValue({ teacher, sourceIdentity, point, response, horizon });
export const executionIdentity = (protocolIdentity, computationCellIdentity) => hashValue({ protocolIdentity, computationCellIdentity });
export const RECOVERY_CHECKS = Object.freeze(['inherited-complete-original-bytes', 'old-failures-remain-failed',
  'mixed-cell-origin-union', 'full-cell-before-segment-admission', 'cell-allowed-past-segment-midpoint',
  'action-checkpoint-hard-exit-recovery', 'immutable-result-recovery', 'same-v2-cell-absolute-deadline',
  'checkpoint-corruption-rejected', 'result-corruption-rejected', 'input-corruption-rejected',
  'failure-origin-complete-rejected', 'duplicate-worker-rejected', 'pause-stop-preserves-progress',
  'heldout-alias-rejected', 'completed-rerun-preserves-bytes', 'detached-supervisor-recovery',
  'launcher-actual-pid-ack', 'launcher-original-global-budget', 'lost-launch-ack-fails-closed', 'cost-only-no-new-cell',
  'concurrent-input-check-order-and-bound', 'concurrent-input-check-failure-settled', 'cached-alias-block-rechecked',
  'cooperative-stop-before-poll-is-terminal', 'stale-stop-snapshot-without-marker-rejected', 'cost-only-real-launcher-no-new-cell']);
export const implementationPaths = root => ['multiplayer-heuristic-distillation-unqualified-job-v2.mjs',
  'multiplayer-heuristic-distillation-unqualified-lib-v2.mjs', 'multiplayer-heuristic-distillation-unqualified-launch-v2.mjs',
  'multiplayer-heuristic-distillation-unqualified-lib-v1.mjs', 'multiplayer-fixed-teacher-v3.mjs',
  'multiplayer-heuristic-value-v2.mjs', 'multiplayer-data-lib.mjs', 'multiplayer-late-data-lib.mjs',
  'multiplayer-fixed-teacher-launch-v1.mjs', 'supervise-three-player-job.mjs',
  'multiplayer-data-deadline-guard.mjs', 'watch-multiplayer-teacher-proposal-v2.mjs',
  'multiplayer-verified-io-v2.mjs', 'supervise-multiplayer-heuristic-job-v2.mjs',
  'multiplayer-heuristic-transport-v2.mjs'].map(name => resolve(root, 'web/tools', name));

export function verifiedReader() {
  const cache = new Map(), pending = new Map(), files = {}, blockedPaths = new Set(), blockedPhysical = new Set();
  async function guard(path) {
    const canonical = await realpath(path), info = await stat(canonical);
    assert(!blockedPaths.has(canonical.toLowerCase()) && !blockedPhysical.has(`${info.dev}:${info.ino}`), 'Heldout reference or alias forbidden before read');
    return canonical;
  }
  return {
    files,
    async block(paths) { for (const path of paths) { const canonical = await realpath(path), info = await stat(canonical);
      blockedPaths.add(canonical.toLowerCase()); blockedPhysical.add(`${info.dev}:${info.ino}`); } },
    async bytes(pathOrRef) {
      const ref = typeof pathOrRef === 'string' ? { path: pathOrRef } : pathOrRef, path = resolve(ref.path);
      await guard(path);
      if (!cache.has(path)) {
        if (!pending.has(path)) pending.set(path, (async () => {
          const bytes = await readFile(path); cache.set(path, { bytes, hash: sha(bytes) });
        })());
        try { await pending.get(path); } finally { pending.delete(path); }
      }
      const item = cache.get(path); if (ref.sha256) assert.equal(item.hash, ref.sha256, `Input hash mismatch: ${path}`);
      files[path] = item.hash; return item.bytes;
    },
    async read(pathOrRef, sealed = true) {
      const path = resolve(typeof pathOrRef === 'string' ? pathOrRef : pathOrRef.path);
      const bytes = await this.bytes(pathOrRef), item = cache.get(path), kind = sealed ? 'sealed' : 'plain';
      if (!Object.hasOwn(item, kind)) { const raw = JSON.parse(bytes); item[kind] = sealed ? unseal(raw) : raw; }
      return item[kind];
    },
    async ref(path) { await this.bytes(path); path = resolve(path); return { path, sha256: files[path] }; },
    async optional(path) { try { return await this.read(path); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } },
    async checkUnchanged() { for (const [path, expected] of Object.entries(files)) {
      await guard(path); assert.equal(sha(await readFile(path)), expected, `Input changed after verification: ${path}`);
    } },
  };
}

export function validateBudget(row, protocolRef, expectedComputation, timeMs, v2 = false) {
  assert.equal(row.identity, protocolRef.identity); assert.equal(row.timeMs, timeMs);
  assert.equal(row.originalDeadlineEpochMs, row.createdEpochMs + row.timeMs); assert.equal(row.noResumeBudgetExtension, true);
  assert(Number.isFinite(row.createdEpochMs) && row.timeMs > 0);
  if (v2) {
    assert.equal(row.schema, schema('cell-absolute-budget'));
    assert.equal(row.computationCellIdentity, expectedComputation);
    assert.equal(row.executionCellIdentity, executionIdentity(protocolRef.identity, expectedComputation));
    assert.equal(row.cellIdentity, row.executionCellIdentity);
  } else assert.equal(row.cellIdentity, expectedComputation);
}

export function validateCell(row, protocolRef, proposal, candidate, horizon, response, budgetRef, v2 = false) {
  assert.equal(row.identity, protocolRef.identity); assert.equal(row.leafContractIdentity, proposal.leafContractIdentity);
  assert.equal(row.cellBudgetSha256, budgetRef.sha256); assert(['COMPLETE', 'BUDGET_EXHAUSTED'].includes(row.status));
  const expected = computationIdentity(proposal.teacherIdentity, proposal.sourceIdentity, candidate.point, response, horizon);
  if (v2) { assert.equal(row.schema, schema('cell-record')); assert.equal(row.computationCellIdentity, expected);
    assert.equal(row.executionCellIdentity, executionIdentity(protocolRef.identity, expected)); }
  const cell = row.status === 'COMPLETE' ? row.cell : row;
  assert.deepEqual(cell.point, candidate.point); assert.equal(cell.horizon, horizon); assert.equal(cell.response, response);
  assert(Number.isInteger(row.actions) && row.actions >= 0 && row.actions <= horizon + 1);
  if (row.status === 'COMPLETE') {
    assert.equal(cell.cellIdentity, expected); assert.equal(cell.teacherIdentity, proposal.teacherIdentity);
    assert.equal(cell.sourceIdentity, proposal.sourceIdentity); assert.equal(cell.leafContractIdentity, proposal.leafContractIdentity);
    assert.equal(cell.schema, 'lifeline-fixed-teacher-cell-v3'); assert.equal(cell.complete, true);
    assert.equal(cell.actions.length, row.actions); assert.equal(cell.continuedPlies, row.actions - 1);
    assert(cell.terminal || cell.continuedPlies === horizon); assert(Number.isFinite(cell.score) && cell.score >= 0 && cell.score <= 1);
  }
  return expected;
}

export async function buildInheritance(config, reader) {
  checkFlags(config); assert.equal(config.schema, schema('job')); assert.equal(typeof config.fixture, 'boolean');
  const parent = await reader.read(config.parentProtocolRef); checkFlags(parent);
  assert.equal(parent.schema, `${PREFIX}-protocol-v1`); assert.equal(hashValue(parent), config.parentProtocolRef.identity);
  assert.equal(Boolean(parent.config.fixture), config.fixture);
  const manifest = await reader.read(parent.inventory.sourceManifestRef);
  await reader.block(manifest.episodes.filter(row => row.split === 'heldout').map(row => resolve(parent.dataRoot, row.path)));
  // This independent fixed whitelist is evaluated once in preparation, not in
  // every segment. All resulting original byte refs are bound into the ledger.
  assert.deepEqual(await selectionInventory(parent.config), parent.inventory);
  for (const [path, expected] of Object.entries({ ...parent.files, ...parent.implementations })) await reader.bytes({ path, sha256: expected });
  const parentRoot = resolve(config.parentProtocolRef.path, '..');
  const stopSummary = await reader.read(config.parentStopSummaryRef, false);
  const coverageFailure = await reader.read(config.parentCoverageFailureRef, false);
  assert.equal(stopSummary.status, 'STOPPED_FIXED_BUCKET_FAILED_NOT_COMPLETE');
  assert.equal(coverageFailure.status, 'FAIL_FIXED_P4_VALIDATION_LATE_NONEMPTY_BUCKET');
  assert.equal(stopSummary.protocolIdentity, config.parentProtocolRef.identity);
  assert.equal(coverageFailure.protocolIdentity, config.parentProtocolRef.identity);
  const stopPath = resolve(parentRoot, 'STOP'); await reader.bytes(stopPath);
  const supervisorRef = await reader.ref(resolve(parentRoot, 'supervisor-state.json'));
  const supervisor = await reader.read(supervisorRef); assert.equal(supervisor.status, 'STOPPED'); assert.equal(supervisor.worker_pid, null);
  const originalBudgetRef = await reader.ref(resolve(parentRoot, 'absolute-budget.json')); await reader.read(originalBudgetRef);
  if (!config.fixture) { assert.equal(parent.inventory.selections.length, 109); assert.equal(parent.inventory.inherited.length, 16);
    assert.deepEqual(parent.config.horizons, [12, 24]); assert.deepEqual(parent.config.responses, ['medium', 'simple']);
    assert.equal(parent.config.cellTimeMs, 30000); assert.equal(parent.config.minimaxNodes, 1200); }
  const failures = [], entries = []; let reusedCells = 0, reusedLabels = 0;
  for (const sampleRef of parent.inventory.selections) {
    const episode = await reader.read({ path: sampleRef.path, sha256: sampleRef.episodeSha256 });
    const sample = episode.samples.find(s => s.sampleId === sampleRef.sampleId); assert(sample);
    assert.equal(hashValue(sample), sampleRef.sampleSha256);
    const original = parent.inventory.inherited.find(entry => entry.sampleRef.sampleId === sampleRef.sampleId);
    const protocolRef = original?.origin.protocolRef ?? config.parentProtocolRef;
    const sourceProtocol = await reader.read(protocolRef); assert.equal(hashValue(sourceProtocol), protocolRef.identity);
    const sourceRoot = resolve(protocolRef.path, '..'), directory = resolve(sourceRoot, 'units', sampleRef.sampleId);
    const savedProposal = await reader.optional(resolve(directory, 'proposal.json'));
    const entry = { sampleRef, proposalOrigin: null, cellOrigins: [], oldFailures: [], labelOrigin: null };
    if (!savedProposal) { assert(!original); entries.push(entry); continue; }
    assert.equal(savedProposal.identity, protocolRef.identity);
    assert.equal(savedProposal.schema, original ? 'lifeline-fixed-teacher-proposal-record-v3' : `${PREFIX}-proposal-record-v1`);
    const proposal = savedProposal.proposal;
    assert.equal(proposal.sourceIdentity, hashValue(sample.state));
    assert.equal(proposal.leafContractIdentity, parent.leafContractIdentity); assert.equal(proposal.proposalStrategyIdentity, parent.proposalStrategyIdentity);
    entry.proposalOrigin = { protocolRef, proposalRef: await reader.ref(resolve(directory, 'proposal.json')) };
    for (let ci = 0; ci < proposal.candidates.length; ci++) for (const horizon of parent.config.horizons) for (const response of parent.config.responses) {
      const stem = `candidate-${ci}-h${horizon}-${response}`, cellPath = resolve(directory, `${stem}.json`), budgetPath = resolve(directory, `${stem}.budget.json`), checkpointPath = resolve(directory, `${stem}.checkpoint.json`);
      const cell = await reader.optional(cellPath), budget = await reader.optional(budgetPath), checkpoint = await reader.optional(checkpointPath);
      const computationCellIdentity = computationIdentity(proposal.teacherIdentity, proposal.sourceIdentity, proposal.candidates[ci].point, response, horizon);
      assert(!cell && !checkpoint || budget, 'Old result/checkpoint without original budget');
      if (budget) validateBudget(budget, protocolRef, computationCellIdentity, sourceProtocol.config.cellTimeMs);
      if (checkpoint) { assert.equal(checkpoint.identity, protocolRef.identity); assert.equal(checkpoint.checkpoint.cellIdentity, computationCellIdentity);
        assert.equal(checkpoint.checkpoint.sourceIdentity, proposal.sourceIdentity); assert.equal(checkpoint.checkpoint.teacherIdentity, proposal.teacherIdentity); }
      if (cell) {
        assert.equal(cell.schema, original ? 'lifeline-fixed-teacher-cell-record-v3' : `${PREFIX}-cell-record-v1`);
        validateCell(cell, protocolRef, proposal, proposal.candidates[ci], horizon, response, await reader.ref(budgetPath));
      }
      if (cell?.status === 'COMPLETE') {
        entry.cellOrigins.push({ computationCellIdentity, protocolRef, cellRef: await reader.ref(cellPath), budgetRef: await reader.ref(budgetPath), supersededFailureRefs: [] }); reusedCells++;
      } else if (budget) {
        const failure = { protocolRef, status: cell ? 'BUDGET_EXHAUSTED' : 'INCOMPLETE', computationCellIdentity,
          cellRef: cell ? await reader.ref(cellPath) : null, budgetRef: await reader.ref(budgetPath), checkpointRef: checkpoint ? await reader.ref(checkpointPath) : null };
        failures.push(failure); entry.oldFailures.push(failure);
      }
    }
    const savedLabel = await reader.optional(resolve(directory, 'label.json'));
    if (savedLabel) {
      assert.equal(savedLabel.identity, protocolRef.identity); assert.equal(savedLabel.schema, original ? 'lifeline-fixed-teacher-label-record-v3' : `${PREFIX}-label-record-v1`);
      assert.equal(savedLabel.label.complete, true); assert.equal(savedLabel.label.sourceIdentity, proposal.sourceIdentity);
      assert.equal(savedLabel.label.teacherIdentity, proposal.teacherIdentity); assert.equal(savedLabel.calibrationOnly, false);
      assert.equal(entry.cellOrigins.length, proposal.candidates.length * parent.config.horizons.length * parent.config.responses.length);
      assert.equal(entry.oldFailures.length, 0); entry.labelOrigin = { protocolRef, labelRef: await reader.ref(resolve(directory, 'label.json')) }; reusedLabels++;
    }
    entries.push(entry);
  }
  const failureLedger = { schema: schema('failure-ledger'), ...FLAGS, evidenceTier: TIER, fixture: config.fixture,
    oldProtocolRef: config.parentProtocolRef, oldAbsoluteBudgetRef: originalBudgetRef, stoppedSupervisorRef: supervisorRef,
    stopMarkerRef: await reader.ref(stopPath), oldStopSummaryRef: config.parentStopSummaryRef,
    oldCoverageFailureRef: config.parentCoverageFailureRef, failures,
    boundary: 'Old failures remain failures. A new execution under a new protocol is not their successful resume or a budget refund.' };
  const inheritanceLedger = { schema: schema('inheritance-ledger'), ...FLAGS, evidenceTier: TIER, fixture: config.fixture,
    oldProtocolRef: config.parentProtocolRef, exhaustiveSelectionRef: parent.exhaustiveSelectionRef,
    sourceLateDatasetIdentity: parent.inventory.sourceLateDatasetIdentity, entries, reusedCells, reusedLabels,
    selectionCount: entries.length, inheritedEntries: parent.inventory.inherited.length, newEntries: parent.selections.length };
  return { parent, inheritanceLedger, failureLedger };
}

export class ControlStop extends Error { constructor(status) { super(status); this.status = status; } }
export function segmentController({ started, segmentMs, cellTimeMs, safetyMs, startMarginMs, now = () => performance.now(), checkExternal }) {
  assert(segmentMs > cellTimeMs + safetyMs + startMarginMs && safetyMs > 0 && startMarginMs > 0);
  const safeEnd = started + segmentMs - safetyMs;
  return {
    async beforeNewCell() { await checkExternal(); if (safeEnd - now() < cellTimeMs + startMarginMs) throw new ControlStop('YIELDED'); },
    async withinCell() { await checkExternal(); if (now() >= safeEnd) throw new ControlStop('YIELDED'); },
    safeEnd,
  };
}
