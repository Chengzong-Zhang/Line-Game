import assert from 'node:assert/strict';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, sha } from './multiplayer-data-lib.mjs';
const run = resolve(process.argv[2]), output = resolve(process.argv[3]);
const manifest = unseal(await json(resolve(run, 'manifest.json'))), state = unseal(await json(resolve(run, 'supervisor-state.json')));
const guard = unseal(await json(resolve(run, 'original-deadline-guard.json'))), budget = unseal(await json(resolve(run, 'absolute-budget.json')));
assert.equal(manifest.config.evidenceTier, 'CALIBRATION-ONLY'); assert.equal(state.status, 'COMPLETE');
assert.equal(guard.status, 'COMPLETE_BEFORE_ORIGINAL_DEADLINE'); assert(guard.completedWithinOriginalDeadline);
const start = (await json(resolve(run, 'worker-1.launch.json'))).started_epoch_ms;
const end = state.updated_epoch_ms, elapsedMs = end - start, totalBudgetElapsedMs = end - budget.createdEpochMs;
let priorEnd = start; const episodes = [], behaviorCounts = {};
for (const ref of manifest.episodes) {
  const path = resolve(run, ref.path), raw = await readFile(path); assert.equal(sha(raw), ref.sha256);
  const episode = unseal(JSON.parse(raw)), episodeEnd = (await stat(path)).mtimeMs;
  for (const action of episode.actions) behaviorCounts[action.policy.kind] = (behaviorCounts[action.policy.kind] ?? 0) + 1;
  episodes.push({ id: ref.id, playerCount: ref.playerCount, actions: ref.actions, samples: ref.samples,
    terminal: ref.terminal, truncated: ref.truncated, samplePlies: episode.samples.map(sample => sample.ply),
    sampleSlots: episode.sampleSlots.map(slot => ({ ply: slot.ply, status: slot.status, reason: slot.reason })),
    approximateElapsedMs: episodeEnd - priorEnd, sha256: ref.sha256 }); priorEnd = episodeEnd;
}
const report = { status: 'COMPLETE_BOUNDED_SIZE15_THROUGHPUT_CALIBRATION',
  sourceRun: run, manifestSha256: sha(await readFile(resolve(run, 'manifest.json'))), sourceHashes: manifest.sourceHashes,
  config: manifest.config, actions: manifest.actions, samples: manifest.samples, trajectories: episodes.length,
  terminal: episodes.filter(row => row.terminal).length, truncated: episodes.filter(row => row.truncated).length,
  maximumActions: 448, maximumSampleSlots: 12, workerElapsedMs: elapsedMs, totalBudgetElapsedMs,
  actionsPerSecond: manifest.actions / (elapsedMs / 1000),
  linearEstimate6144ActionsMinutes: elapsedMs / manifest.actions * 6144 / 60000,
  behaviorCounts, episodes, supervisorAttempts: state.attempts, abnormalExits: state.abnormal_exits,
  originalDeadlineEpochMs: budget.originalDeadlineEpochMs, completedWithinOriginalDeadline: true,
  remainingOriginalBudgetMs: budget.originalDeadlineEpochMs - end,
  boundary: 'Throughput only, no playing strength or training labels. Canonical replay is separately reported. The 6144-action extrapolation is a planning estimate; actions 113-256 may be more costly and were not measured here.',
  command: process.argv };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify(report));
