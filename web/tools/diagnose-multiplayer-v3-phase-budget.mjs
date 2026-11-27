// Read-only analysis of recorded decisions; no new search, tuning or game replay.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sha, unseal } from './multiplayer-data-lib.mjs';

const run = resolve(process.argv[2] ?? 'local_artifacts/multiplayer-20261022/runtime-pilot-v3');
const output = resolve(process.argv[3] ?? 'docs/verification/multiplayer-20261022/runtime-pilot-v3-phase-budget.json');
const bytes = await readFile(resolve(run, 'manifest.json'));
const manifest = unseal(JSON.parse(bytes));
assert.equal(manifest.status, 'COMPLETE');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function timing(values) {
  if (!values.length) return { count: 0 };
  const sorted = [...values].sort((a, b) => a - b), at = p => sorted[Math.floor(p * (sorted.length - 1))];
  return { count: values.length, min: sorted[0], p50: at(.5), p95: at(.95), max: sorted.at(-1), mean: values.reduce((a, b) => a + b, 0) / values.length };
}
function summarize(rows) {
  const counts = Object.fromEntries([12, 24, 36].map(horizon => [horizon, rows.filter(a => a.search?.completedPhases?.some(p => p.rolloutPlies === horizon)).length]));
  const changes = rows.filter(a => {
    const phases = a.search?.completedPhases ?? [], p24 = phases.findLast(p => p.rolloutPlies === 24), p36 = phases.findLast(p => p.rolloutPlies === 36);
    return p24 && p36 && !same(p24.selectedPoint, p36.selectedPoint);
  });
  return { decisions: rows.length, completedPhases: counts,
    phaseRates: Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, rows.length ? value / rows.length : null])),
    noCompletedPhase: rows.filter(a => !a.search?.completedPhases?.length).length,
    fallback: rows.filter(a => a.search?.usedFallback).length,
    timedOut: rows.filter(a => a.search?.timedOut).length,
    changed36From24: changes.length,
    elapsedMs: timing(rows.map(a => a.elapsedMs)),
    inferenceMs: timing(rows.filter(a => Number.isFinite(a.search?.inferenceMs)).map(a => a.search.inferenceMs)),
    inferenceBudgetFraction: timing(rows.filter(a => Number.isFinite(a.search?.inferenceMs)).map(a => a.search.inferenceMs / 650)),
    fallbackMs: timing(rows.filter(a => Number.isFinite(a.search?.fallbackMs)).map(a => a.search.fallbackMs)),
    rootPreparationMs: timing(rows.filter(a => Number.isFinite(a.search?.rootPreparationMs)).map(a => a.search.rootPreparationMs)),
    rootCandidates: timing(rows.filter(a => Number.isFinite(a.search?.legalRoots)).map(a => a.search.legalRoots)),
    terminalLeaves: rows.reduce((sum, a) => sum + (a.search?.terminalLeaves ?? 0), 0) };
}
const games = [], all = [];
for (const record of manifest.games.filter(g => g.challenger === 'ultimate' && g.opponent === 'hard')) {
  const raw = await readFile(resolve(run, record.path)); assert.equal(sha(raw), record.sha256);
  const game = unseal(JSON.parse(raw));
  const rows = game.actions.map(action => ({ ...action, gameId: game.id, playerCount: game.players }));
  all.push(...rows);
  games.push({ id: game.id, sha256: record.sha256, playerCount: game.players, seat: game.seat,
    challengerShare: game.challengerScore, outcome: game.outcome,
    tiers: Object.fromEntries(['ultimate', 'hard'].map(tier => [tier, summarize(rows.filter(a => a.tier === tier))])),
    ultimateDecisions: rows.filter(a => a.tier === 'ultimate').map(a => ({ ordinal: a.ordinal, player: a.player, point: a.point,
      elapsedMs: a.elapsedMs, inferenceMs: a.search?.inferenceMs, fallbackMs: a.search?.fallbackMs,
      rootPreparationMs: a.search?.rootPreparationMs, legalRoots: a.search?.legalRoots,
      usedFallback: a.search?.usedFallback, timedOut: a.search?.timedOut,
      completedPhases: a.search?.completedPhases ?? [] })) });
}
const report = { status: 'PASS_RECORDED_PHASE_BUDGET_DIAGNOSIS', evidenceTier: 'DIAGNOSTIC_ONLY',
  manifestSha256: sha(bytes), identity: manifest.identity,
  byPlayerCount: [3, 4, 5, 6].map(playerCount => ({ playerCount,
    challengerPoints: games.filter(g => g.playerCount === playerCount).reduce((sum, g) => sum + g.challengerShare, 0),
    tiers: Object.fromEntries(['ultimate', 'hard'].map(tier => [tier, summarize(all.filter(a => a.playerCount === playerCount && a.tier === tier))])) })),
  overall: Object.fromEntries(['ultimate', 'hard'].map(tier => [tier, summarize(all.filter(a => a.tier === tier))])),
  games, command: ['node', 'web/tools/diagnose-multiplayer-v3-phase-budget.mjs', ...process.argv.slice(2)],
  boundaries: ['Recorded actions only, with no counterfactual causal conclusion.',
    'Ultimate and hard act at different seats and states; their phase-rate differences are descriptive, not matched-state effects.',
    'Root preparation includes fallback, so these timing components must not be added together.',
    'Ultimate subtracts inference from its 650 ms search allowance; elapsed overhead is measured separately.',
    'GNN priors only order roots and break tied rollout scores; rollout continuations and leaf utility are shared with Hard.',
    'All response rollouts model the existing medium linear policy, not the actual hard search opponent.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ output, overall: report.overall, byPlayerCount: report.byPlayerCount }));
