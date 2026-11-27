import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, sha } from './multiplayer-data-lib.mjs';
const run = resolve(process.argv[2]), canonicalPath = resolve(process.argv[3]), output = resolve(process.argv[4]);
const manifestPath = resolve(run, 'manifest.json'), manifest = unseal(await json(manifestPath));
const canonical = await json(canonicalPath), state = unseal(await json(resolve(run, 'supervisor-state.json')));
const budget = unseal(await json(resolve(run, 'absolute-budget.json'))), guard = unseal(await json(resolve(run, 'original-deadline-guard.json')));
assert.equal(manifest.status, 'COMPLETE'); assert.equal(state.status, 'COMPLETE');
assert.equal(manifest.config.evidenceTier, 'DEVELOPMENT-DATA');
assert.equal(canonical.status, 'PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS');
assert.equal(canonical.manifestSha256, sha(await readFile(manifestPath))); assert.equal(canonical.identity, manifest.identity);
assert.equal(canonical.actions, manifest.actions); assert.equal(canonical.acceptedSamples, manifest.samples);
assert(guard.completedWithinOriginalDeadline); assert(state.updated_epoch_ms < budget.originalDeadlineEpochMs);
const distribution = {}, sampleSlots = {}, trajectories = [];
for (const ref of manifest.episodes) {
  const raw = await readFile(resolve(run, ref.path)); assert.equal(sha(raw), ref.sha256); const episode = unseal(JSON.parse(raw));
  const key = `${episode.playerCount}-${episode.split}`;
  const row = distribution[key] ??= { playerCount: episode.playerCount, split: episode.split, trajectories: 0, actions: 0, samples: 0, terminal: 0, truncated: 0 };
  row.trajectories++; row.actions += episode.actions.length; row.samples += episode.samples.length;
  row.terminal += +episode.terminal; row.truncated += +episode.truncated;
  for (const slot of episode.sampleSlots) { const label = `${slot.ply}:${slot.status}`; sampleSlots[label] = (sampleSlots[label] ?? 0) + 1; }
  trajectories.push({ ...ref, seed: episode.seed, acceptedPlies: episode.samples.map(sample => sample.ply) });
}
assert.equal(trajectories.length, 24); assert.equal(new Set(trajectories.map(row => row.seed)).size, 24);
const report = { status: 'PASS_FIXED_LATE_DATA_COLLECTION_AND_CANONICAL_AUDIT',
  identity: manifest.identity, manifestSha256: sha(await readFile(manifestPath)), canonicalSha256: sha(await readFile(canonicalPath)),
  config: manifest.config, sourceHashes: manifest.sourceHashes, maximumActions: 6144, maximumSampleSlots: 144,
  trajectories: trajectories.length, actions: manifest.actions, acceptedSamples: manifest.samples,
  naturalTerminal: canonical.terminal, truncated: canonical.truncated, sampleSlots, distribution: Object.values(distribution),
  episodes: trajectories, excludedSampleSlots: canonical.excludedSampleSlots, exclusionReasons: canonical.counts,
  wholeTrajectorySplits: true, uniqueSeeds: true, independentUnitsUpperBound: 24,
  canonicalLegalSetChecks: canonical.canonicalLegalSetChecks, observationInputsDisjointAcrossAllAcceptedSamples: true,
  originalDeadlineEpochMs: budget.originalDeadlineEpochMs, completedWithinOriginalDeadline: true,
  totalWallMsIncludingPauses: state.updated_epoch_ms - budget.createdEpochMs,
  supervisorAttempts: state.attempts, abnormalExits: state.abnormal_exits,
  remainingOriginalBudgetMs: budget.originalDeadlineEpochMs - state.updated_epoch_ms,
  boundaries: ['Unlabeled development states only; no fitted model, comparison labels, invented terminal rewards or playing-strength result.',
    'At most 24 trajectory units; sampled positions within a trajectory are not independent games.',
    'Canonical audit checks actions, full legal masks, actual 11-channel model input, relations, history/RNG/prefix and exclusions.',
    'Canonical audit does not independently recompute behavior argmax or CandidateFeatures16.',
    'Heldout states are reserved; no tuning, teacher-cost calibration or fitting from them.'], command: process.argv };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, trajectories: report.trajectories, actions: report.actions,
  samples: report.acceptedSamples, terminal: report.naturalTerminal, truncated: report.truncated,
  distribution: report.distribution, sampleSlots, totalWallMsIncludingPauses: report.totalWallMsIncludingPauses }));
