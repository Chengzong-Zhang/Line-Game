// Source-only preparation. Never invoked during preparation.
// Observes the reference's actual publication assignments; no score, root,
// ordering, continuation, deadline, or publication decision is changed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const BASELINE_OBSERVER_INPUT_SHA256 = '436096c1aa2147f589808330bd992e91c5d5eb9815b1c96e70a792fee539853a';
const sha = source => createHash('sha256').update(source, 'utf8').digest('hex');

export function prepareHardEarlyBaselineObserver(rolloutSource) {
  assert.equal(typeof rolloutSource, 'string');
  assert.equal(sha(rolloutSource), BASELINE_OBSERVER_INPUT_SHA256);
  let source = rolloutSource;
  const edits = [];
  function replace(before, after, id) {
    const newline = source.includes('\r\n') ? '\r\n' : '\n';
    before = before.replace(/\r?\n/g, newline); after = after.replace(/\r?\n/g, newline);
    const parts = source.split(before);
    assert.equal(parts.length, 2, 'Reference observation anchor must be unique: ' + id);
    edits.push({ id, beforeSha256: sha(before), afterSha256: sha(after) });
    source = parts.join(after);
  }
  replace('    let fallback = [], published = [], completeLinearRanking = null;',
    '    let fallback = [], published = [], completeLinearRanking = null;\n    let referencePublicationPhase = null;',
    'reference-publication-pointer');
  replace('          published = rank(evaluated, entryKey).ranked;',
    '          published = rank(evaluated, entryKey).ranked;\n          referencePublicationPhase = phase;',
    'observe-actual-anchor-assignment');
  replace('            published = ranked; phase.selectedPoint = ranked[0].point; phase.selectedScore = ranked[0].score;',
    '            published = ranked; referencePublicationPhase = phase;\n            phase.selectedPoint = ranked[0].point; phase.selectedScore = ranked[0].score;',
    'observe-actual-comparison-assignment');
  replace('    stats.decisionSource = stats.usedFallback ? "fallback" : this.publishCompletedComparisons ? "completed-comparison" : "complete-phase";',
    `    // One observation record after normal completion/private DEADLINE.
    // It holds the ACTUAL published array, never the latest completed anchor.
    // No per-root array/point copy or extra clock read is added by the observer.
    stats.referencePublication = referencePublicationPhase === null ? null : {
      observation: "actual-reference-assignment-v1",
      stage: { horizon: referencePublicationPhase.rolloutPlies,
        responsePrefix: referencePublicationPhase.responsePolicies },
      ranked: published, rootCount: stats.legalRoots,
      evaluatedRoots: published.length, completedComparisons: Math.max(0, published.length - 1),
      fullRootCoverage: published.length === stats.legalRoots,
      phaseCompleted: referencePublicationPhase.completed,
    };
    stats.referencePublicationObserver = "actual-reference-assignment-v1";
    stats.decisionSource = stats.usedFallback ? "fallback" : this.publishCompletedComparisons ? "completed-comparison" : "complete-phase";`,
    'emit-final-observation');
  return { source, instrumentation: { id: 'hard-early-comparison-v1-baseline-observer',
    inputSha256: sha(rolloutSource), outputSha256: sha(source), edits,
    applicableOnlyTo: { publishCompletedComparisons: true, rolloutPlies: [12, 24] },
    scoringOrderingAndPublicationRulesChanged: false,
    observationOverheadIncludedInReferenceRequestTime: true,
    deadlineWorkAmountMayChangeDueToObservationOverhead: true,
    gamesExecuted: 0, generatedSyntaxVerified: false,
    limits: ['Preparation only; transformation and generated code have not run.',
      'Two source locations assign the phase pointer repeatedly: after each completed anchor or challenger publication; one final observation object is also added.',
      'The measured reference includes that overhead, which can change completed work under the fixed deadline; no uninstrumented-product speed claim follows.',
      'The future frozen protocol must disclose and bind this instrumentation; it is not an import-only reference.',
      'No old experiment source identity or expected value is changed by this new helper.'] } };
}
