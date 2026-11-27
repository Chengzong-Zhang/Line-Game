// Read-only integrity handoff. Does not invoke the producer, change progress,
// replay any cell, reconstruct targets, fit models, or read heldout bodies.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha, unseal } from './multiplayer-data-lib.mjs';
import { checkFlags, hashValue, verifiedReader, schema } from './multiplayer-heuristic-distillation-unqualified-lib-v2.mjs';
import { boundedMap } from './multiplayer-verified-io-v2.mjs';

const SELF = fileURLToPath(import.meta.url), ROOT = resolve(dirname(SELF), '../..');
assert(process.argv[2] && process.argv[3], 'Expected completed run and new output receipt');
const run = resolve(process.argv[2]), output = resolve(process.argv[3]), started = Date.now();
const bytes = async path => readFile(path), raw = async path => JSON.parse(await bytes(path));
const sealed = async path => unseal(await raw(path));
const ref = async path => ({ path: resolve(path), sha256: sha(await bytes(path)) });
const protocolPath = resolve(run, 'protocol.json'), proofPath = resolve(run, 'verification.json');
const protocol = await sealed(protocolPath), proof = await sealed(proofPath), identity = hashValue(protocol);
checkFlags(protocol); checkFlags(proof); assert.equal(protocol.preflightOnly, false); assert.equal(protocol.config.fixture, false);
assert.equal(protocol.schema, schema('protocol')); assert.equal(proof.schema, schema('verification'));
assert.equal(proof.status, 'COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_V2'); assert.equal(proof.complete, true);
assert.equal(proof.identity, identity); assert.equal(proof.verifierRole, 'producer-completion-integrity-only');
assert.equal(proof.independentAuditRequired, true); assert.equal(proof.heldoutBodiesRead, 0);

const reader = verifiedReader();
const sourceManifest = await reader.read(protocol.inventory.sourceManifestRef);
await reader.block(sourceManifest.episodes.filter(row => row.split === 'heldout').map(row => resolve(protocol.dataRoot, row.path)));
await boundedMap(Object.entries(proof.sourceHashes), async ([path, sha256]) => reader.bytes({ path, sha256 }));
await boundedMap(proof.artifactRefs, async artifact => reader.bytes({ path: resolve(run, artifact.path), sha256: artifact.sha256 }));
for (const [path, sha256] of Object.entries(protocol.implementations)) assert.equal(proof.sourceHashes[path], sha256);
assert.equal(proof.verifierSha256, protocol.implementations[resolve(ROOT, 'web/tools/multiplayer-heuristic-distillation-unqualified-job-v2.mjs')]);
const union = await reader.read(proof.manifestRef); checkFlags(union);
assert.equal(hashValue(union), proof.manifestIdentity); assert.equal(union.schema, schema('manifest'));
assert.equal(union.protocolRef.identity, identity);
assert.equal(resolve(union.protocolRef.path), protocolPath);
assert.equal(union.protocolRef.sha256, (await ref(protocolPath)).sha256);
assert.equal(union.entries.length, 109);
assert.equal(proof.selectionCount, 109); assert.equal(proof.entryCount, 109);
assert.equal(proof.eligibleLabels, union.entries.filter(row => row.fitEligible).length);
assert.equal(proof.reusedCells, 1659); assert.equal(proof.reusedLabels, 93);
const ownCells = union.entries.flatMap(entry => entry.origin.cellOrigins).filter(origin => origin.protocolRef.identity === identity);
const ownLabels = union.entries.filter(entry => entry.origin.labelOrigin?.protocolRef.identity === identity);
assert.equal(ownCells.length, proof.newCompletedCells + proof.newExhaustedCells); assert.equal(ownLabels.length, proof.newLabels);

const progressPath = resolve(run, 'progress.json'), statePath = resolve(run, 'supervisor-state.json');
const progress = await sealed(progressPath), supervisor = await sealed(statePath);
const budgetPath = resolve(run, 'absolute-budget.json'), budget = await sealed(budgetPath);
const guardPath = resolve(run, 'original-deadline-guard.json'), guard = await sealed(guardPath);
const watcherPath = resolve(run, 'proposal-budget-watch.json'), watcher = await sealed(watcherPath);
assert.equal(progress.status, 'COMPLETE'); assert.equal(progress.identity, identity);
assert.equal(supervisor.status, 'COMPLETE'); assert.equal(supervisor.worker_pid, null); assert.equal(supervisor.worker_identity, identity);
assert.equal(guard.status, 'COMPLETE_BEFORE_ORIGINAL_DEADLINE'); assert.equal(guard.completedWithinOriginalDeadline, true);
assert.equal(guard.originalDeadlineEpochMs, budget.originalDeadlineEpochMs);
assert.equal(watcher.status, 'FINISHED_WITHOUT_UNCOMMITTED_PROPOSAL_TIMEOUT'); assert.equal(watcher.finalSupervisorStatus, 'COMPLETE');
assert.equal(budget.originalDeadlineEpochMs - budget.createdEpochMs, 7200000); assert.equal(budget.noResumeBudgetExtension, true);
assert.equal(budget.protocolSha256, (await ref(protocolPath)).sha256);
assert.equal(budget.jobSha256, (await ref(resolve(run, 'supervised-job.json'))).sha256);
assert(supervisor.updated_epoch_ms <= budget.originalDeadlineEpochMs);
for (const key of ['reusedCells', 'reusedLabels', 'newCompletedCells', 'newExhaustedCells', 'newLabels']) assert.equal(progress[key], proof[key]);
const operationalRefs = await Promise.all([progressPath, statePath, budgetPath, guardPath, watcherPath].map(ref));
const report = { schema: 'lifeline-heuristic-v2-readonly-completion-handoff-v1', status: 'PASS_READONLY_PRODUCER_COMPLETION_INTEGRITY',
  teacherQualified: false, strengthVerified: false, productionPromoted: false, candidateOnly: true,
  checkedAt: new Date().toISOString(), runRoot: run, protocolIdentity: identity,
  protocolRef: await ref(protocolPath), proofRef: await ref(proofPath), manifestRef: proof.manifestRef,
  sourceHashesChecked: Object.keys(proof.sourceHashes).length, artifactRefsChecked: proof.artifactRefs.length,
  uniqueInputsChecked: Object.keys(reader.files).length, selectionCount: 109, eligibleLabels: proof.eligibleLabels,
  reusedCells: proof.reusedCells, reusedLabels: proof.reusedLabels, newCompletedCells: proof.newCompletedCells,
  newExhaustedCells: proof.newExhaustedCells, newLabels: proof.newLabels,
  supervisorAttempts: supervisor.attempts, abnormalExits: supervisor.abnormal_exits, noProgressExits: supervisor.no_progress_exits,
  originalDeadlineEpochMs: budget.originalDeadlineEpochMs, finishedEpochMs: supervisor.updated_epoch_ms,
  elapsedWithinOriginalBudgetMs: supervisor.updated_epoch_ms - budget.createdEpochMs, operationalRefs,
  heldoutBodiesRead: 0, producerInvoked: false, progressWritten: false, targetReconstructionPerformed: false,
  sourceRef: await ref(SELF), command: process.argv, elapsedMs: Date.now() - started,
  boundary: 'Read-only completion integrity handoff only. Independent assembly/target audit, fitting, numerical parity, playing strength and promotion remain separate.' };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, newCompletedCells: report.newCompletedCells, newLabels: report.newLabels,
  eligibleLabels: report.eligibleLabels, elapsedMs: report.elapsedMs, manifestRef: report.manifestRef, proofRef: report.proofRef }));
