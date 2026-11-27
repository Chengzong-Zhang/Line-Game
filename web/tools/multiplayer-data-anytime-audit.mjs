// Independent audit of recorded anytime metadata; canonical game replay is separate.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sha, unseal } from './multiplayer-data-lib.mjs';

const run = resolve(process.argv[2] ?? 'local_artifacts/multiplayer-20261022/runtime-pilot-v4');
const output = resolve(process.argv[3] ?? 'docs/verification/multiplayer-20261022/runtime-pilot-v4-anytime.json');
const rawManifest = await readFile(resolve(run, 'manifest.json')), manifest = unseal(JSON.parse(rawManifest));
assert.equal(manifest.status, 'COMPLETE');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const finite = value => assert(Number.isFinite(value));
const rows = [];
for (const ref of manifest.games) {
  const bytes = await readFile(resolve(run, ref.path)); assert.equal(sha(bytes), ref.sha256);
  const game = unseal(JSON.parse(bytes));
  for (const action of game.actions.filter(a => a.tier === 'ultimate')) {
    const search = action.search, phases = search?.anytimePhases;
    assert(Array.isArray(phases), `${game.id}/${action.ordinal}: missing anytime telemetry`);
    assert(['gnn-placement-argmax', 'no-legal-placement-pass'].includes(search.fallbackKind));
    assert.equal(search.usedFallback, same(action.point, search.gnnFallbackPoint));
    assert.equal(search.decisionSource, search.usedFallback ? 'fallback' : 'completed-comparison');
    if (search.fallbackKind === 'no-legal-placement-pass') assert.equal(search.gnnFallbackPoint, null);
    else assert(Array.isArray(search.gnnFallbackPoint));
    let comparisons = 0, accepted = 0, lastSelected = null, incomplete = 0;
    for (let index = 0; index < phases.length; index++) {
      const phase = phases[index];
      if (index === 0) assert(same(phase.entryIncumbentPoint, search.gnnFallbackPoint));
      else assert(same(phase.entryIncumbentPoint, phases[index - 1].selectedPoint));
      assert([12, 24, 36].includes(phase.rolloutPlies));
      assert(Number.isInteger(phase.responsePolicies) && phase.responsePolicies > 0);
      assert(Number.isInteger(phase.roots) && phase.roots > 0);
      assert(Number.isInteger(phase.evaluatedRoots) && phase.evaluatedRoots >= 0 && phase.evaluatedRoots <= phase.roots);
      assert.equal(phase.completed, phase.evaluatedRoots === phase.roots);
      assert(Number.isInteger(phase.acceptedImprovements) && phase.acceptedImprovements >= 0);
      assert(phase.acceptedImprovements <= Math.max(0, phase.evaluatedRoots - 1));
      if (!phase.completed) { incomplete++; assert.equal(index, phases.length - 1); }
      if (phase.evaluatedRoots === 0) {
        assert.equal(phase.entryIncumbentScore, null); assert.equal(phase.selectedScore, null);
        assert.equal(phase.acceptedImprovements, 0);
      } else {
        finite(phase.entryIncumbentScore); finite(phase.selectedScore);
        assert(phase.selectedScore + 1e-12 >= phase.entryIncumbentScore);
        if (same(phase.selectedPoint, phase.entryIncumbentPoint)) {
          assert.equal(phase.selectedScore, phase.entryIncumbentScore);
          assert.equal(phase.acceptedImprovements, 0);
        } else {
          assert(phase.selectedScore - phase.entryIncumbentScore + 1e-12 >= .02);
          assert(phase.acceptedImprovements > 0);
        }
        lastSelected = phase.selectedPoint;
      }
      comparisons += Math.max(0, phase.evaluatedRoots - 1); accepted += phase.acceptedImprovements;
      const completed = search.completedPhases.filter(p => p.rolloutPlies === phase.rolloutPlies && p.responsePolicies === phase.responsePolicies);
      assert.equal(completed.length, phase.completed ? 1 : 0);
      if (phase.completed) {
        const full = completed[0]; assert.equal(full.roots, phase.roots);
        assert(same(full.incumbentPoint, phase.entryIncumbentPoint)); assert.equal(full.incumbentScore, phase.entryIncumbentScore);
        assert(same(full.selectedPoint, phase.selectedPoint)); assert.equal(full.score, phase.selectedScore);
      }
      if (phase.comparisons) {
        assert.equal(phase.comparisons.length, Math.max(0, phase.evaluatedRoots - 1));
        let score = phase.entryIncumbentScore;
        for (const pair of phase.comparisons) {
          assert.equal(pair.entryScore, phase.entryIncumbentScore); finite(pair.score); finite(pair.selectedScore);
          assert(pair.selectedScore + 1e-12 >= score); score = pair.selectedScore;
          if (!same(pair.selectedPoint, phase.entryIncumbentPoint)) assert(pair.selectedScore - pair.entryScore + 1e-12 >= .02);
        }
      }
    }
    assert.equal(search.completedPhases.length, phases.filter(p => p.completed).length);
    assert(incomplete <= 1);
    assert.equal(search.completedRootComparisons, comparisons);
    assert.equal(search.acceptedPartialImprovements, accepted);
    const last = phases.at(-1), expectedPartial = Boolean(search.timedOut && last && !last.completed && last.acceptedImprovements > 0);
    assert.equal(search.partialPhasePublished, expectedPartial);
    if (incomplete) assert(search.timedOut);
    if (phases.some(p => p.evaluatedRoots > 0)) assert(same(action.point, lastSelected));
    else assert(search.usedFallback);
    assert.equal(search.selectedEvaluation, phases.some(p => p.evaluatedRoots > 0) ? 'complete-response-prefix' : 'fallback-only');
    rows.push({ game: game.id, playerCount: game.players, opponent: game.opponent, seat: game.seat,
      ordinal: action.ordinal, completePhases: search.completedPhases.length, comparisons, accepted,
      partialPhasePublished: search.partialPhasePublished, usedFallback: search.usedFallback,
      fallbackKind: search.fallbackKind, decisionSource: search.decisionSource, selectedEvaluation: search.selectedEvaluation,
      timedOut: search.timedOut, inferenceMs: search.inferenceMs, elapsedMs: action.elapsedMs });
  }
}
function summarize(items) {
  return { decisions: items.length, decisionsWithComparisons: items.filter(a => a.comparisons > 0).length,
    completedComparisons: items.reduce((sum, a) => sum + a.comparisons, 0),
    decisionsWithAnyCompletePhase: items.filter(a => a.completePhases > 0).length,
    acceptedChanges: items.reduce((sum, a) => sum + a.accepted, 0),
    partialImprovementsPublished: items.filter(a => a.partialPhasePublished).length,
    partialImprovementsWithNoFullPhase: items.filter(a => a.partialPhasePublished && !a.completePhases).length,
    pureGnnFallbackOnly: items.filter(a => a.fallbackKind === 'gnn-placement-argmax' && a.selectedEvaluation === 'fallback-only').length,
    gnnFallbackWithCompleteEvaluation: items.filter(a => a.fallbackKind === 'gnn-placement-argmax' && a.usedFallback && a.selectedEvaluation === 'complete-response-prefix').length,
    decisionImprovedFromGnnFallback: items.filter(a => a.decisionSource === 'completed-comparison').length,
    noLegalPlacementPass: items.filter(a => a.fallbackKind === 'no-legal-placement-pass').length,
    usedFallback: items.filter(a => a.usedFallback).length, timedOut: items.filter(a => a.timedOut).length };
}
const report = { status: 'PASS_RECORDED_ANYTIME_PUBLICATION_INVARIANTS', evidenceTier: 'PILOT-ONLY',
  manifestSha256: sha(rawManifest), identity: manifest.identity, ...summarize(rows),
  byPlayerCount: [3, 4, 5, 6].map(playerCount => ({ playerCount, ...summarize(rows.filter(a => a.playerCount === playerCount)) })),
  byOpponent: [...new Set(rows.map(a => a.opponent))].map(opponent => ({ opponent, ...summarize(rows.filter(a => a.opponent === opponent)) })),
  command: ['node', 'web/tools/multiplayer-data-anytime-audit.mjs', ...process.argv.slice(2)],
  boundaries: ['Recorded metadata consistency and threshold checks, not an independent recomputation of every leaf.',
    'Canonical game replay and frozen-source publication tests are separate required evidence.',
    'Trace-free production metadata supports final-entry threshold checks; per-comparison monotonicity is covered by the independent source tests.',
    'Accepted changes include tie-break action changes after the entry threshold is met; they are not all strict score increases.',
    'Completed comparisons in an incomplete root enumeration do not imply a complete phase or stronger play.'] };
assert(rows.length > 0, 'No Ultimate decisions recorded');
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report));
