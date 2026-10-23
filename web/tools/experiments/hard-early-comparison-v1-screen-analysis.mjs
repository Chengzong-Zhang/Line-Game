// Preparation-only record validation and fixed gates. No game import or run.
import assert from 'node:assert/strict';

const integer = n => Number.isInteger(n) && n >= 0;
const sha256 = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const pointKey = p => p === null ? 'PASS' : JSON.stringify(p);
const median = values => {
  assert(values.length); const a = [...values].sort((x, y) => x - y);
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
};

/** Read actual observation/packet data. In particular, do not reconstruct the
 * reference publication from the latest completed anchor or usedFallback. */
export function inspectHardEarlyProgress(side, stats, moves, topN = 5) {
  assert(['baseline', 'candidate'].includes(side)); assert.equal(topN, 5);
  assert(Array.isArray(moves) && moves.length > 0 && moves.length <= topN);
  const horizons = side === 'candidate' ? [0, 12, 24] : [12, 24];
  const phases = stats.anytimePhases ?? [], counts = { C0: 0, C12: 0, C24: 0 };
  assert(phases.length <= horizons.length);
  for (const [index, phase] of phases.entries()) {
    assert.equal(phase.rolloutPlies, horizons[index]); assert.equal(phase.responsePolicies, 1);
    if (index) assert.equal(phases[index - 1].completed, true, 'No deeper entry before full prior sweep');
    assert(integer(phase.roots) && phase.roots > 0); assert.equal(phase.roots, stats.legalRoots);
    assert(integer(phase.evaluatedRoots) && phase.evaluatedRoots <= phase.roots);
    const anchor = phase.entryIncumbentScore !== null && phase.entryIncumbentScore !== undefined;
    assert.equal(anchor, phase.evaluatedRoots > 0);
    if (anchor) assert(Number.isFinite(phase.entryIncumbentScore));
    assert.equal(typeof phase.completed, 'boolean');
    if (phase.completed) assert.equal(phase.evaluatedRoots, phase.roots);
    const comparisons = Math.max(0, phase.evaluatedRoots - 1);
    counts['C' + phase.rolloutPlies] += comparisons;
    if (side === 'candidate') assert.equal(phase.completedComparisons, comparisons);
  }
  const total = counts.C0 + counts.C12 + counts.C24;
  assert.equal(stats.completedRootComparisons ?? 0, total);
  assert.deepEqual((stats.completedPhases ?? []).map(p => [p.rolloutPlies, p.responsePolicies, p.roots]),
    phases.filter(p => p.completed).map(p => [p.rolloutPlies, p.responsePolicies, p.roots]));
  let packet, kind, stage, partialPhasePublished;
  if (side === 'candidate') {
    assert.deepEqual(stats.comparisonCounts, counts);
    packet = stats.publishedPacket; stage = stats.publishedStage; kind = stats.publicationKind;
    assert(packet === null || (packet && typeof packet === 'object'));
    if (packet) {
      assert.deepEqual(stage, packet.stage); assert.equal(kind, packet.publicationKind);
      assert.equal(packet.immediateTerminalWin, packet.ranked[0].immediateTerminalWin === true);
      assert.deepEqual(packet.selectedAction, { type: packet.ranked[0].type, point: packet.ranked[0].point });
      assert.deepEqual(stats.selectedAction, packet.selectedAction);
      assert.deepEqual(packet.coveredRoots.map(pointKey).sort(), packet.ranked.map(m => pointKey(m.point)).sort());
      assert.equal(new Set(packet.coveredRoots.map(pointKey)).size, packet.evaluatedRoots);
      assert.deepEqual(stats.publishedCoverage, { evaluatedRoots: packet.evaluatedRoots,
        rootCount: packet.rootCount, completedComparisons: packet.completedComparisons, fullRootCoverage: packet.fullRootCoverage });
      assert(['proof-only', 'single-root', 'completed-comparison'].includes(kind));
      if (kind === 'proof-only') { assert.equal(packet.immediateTerminalWin, true); assert.equal(packet.completedComparisons, 0); }
      if (kind === 'single-root') { assert.equal(packet.rootCount, 1); assert.equal(packet.completedComparisons, 0); }
      if (kind === 'completed-comparison') assert(packet.completedComparisons > 0);
    } else {
      assert.equal(stage, null); assert.equal(kind, 'fallback-only');
      assert.equal(stats.publishedCoverage.evaluatedRoots, 0);
      assert.equal(stats.publishedCoverage.completedComparisons, 0);
    }
    const active = phases.at(-1);
    const expectedWorking = active ? { horizon: active.rolloutPlies, responsePrefix: active.responsePolicies } : null;
    assert.deepEqual(stats.workingStage, expectedWorking);
    partialPhasePublished = Boolean(stats.timedOut && active && !active.completed && active.publications > 0);
    assert.equal(stats.partialPhasePublished, partialPhasePublished);
    if (total === 0) {
      assert.equal(stats.firstComparisonMs, null); assert.equal(stats.firstComparisonStage, null);
    } else {
      assert(Number.isFinite(stats.firstComparisonMs) && stats.firstComparisonMs >= 0);
      const first = phases.find(p => p.evaluatedRoots >= 2);
      assert.deepEqual(stats.firstComparisonStage, { horizon: first.rolloutPlies, responsePrefix: first.responsePolicies });
    }
  } else {
    // Runtime can finish its fallback before constructing a Rollout object.
    const beforeSearch = stats.referencePublicationObserver === undefined;
    if (beforeSearch) {
      assert.equal(stats.legalRoots, null); assert.equal(phases.length, 0);
      assert.equal(total, 0); assert.equal(stats.selectedEvaluation, 'fallback-only');
      assert.equal(stats.timedOut, true); assert(Number.isFinite(stats.fallbackMs));
      packet = null;
    } else {
      assert.equal(stats.referencePublicationObserver, 'actual-reference-assignment-v1');
      packet = stats.referencePublication;
      assert(packet === null || packet?.observation === 'actual-reference-assignment-v1');
    }
    stage = packet?.stage ?? null;
    kind = !packet ? 'fallback-only' : packet.completedComparisons > 0 ? 'completed-comparison' : 'reference-anchor-only';
    // Legacy partialPhasePublished is point-change based. Preserve it only as
    // raw data; this separately named observation describes actual publication.
    const active = phases.at(-1);
    partialPhasePublished = Boolean(packet && active && !active.completed
      && packet.stage.horizon === active.rolloutPlies && packet.stage.responsePrefix === active.responsePolicies);
  }
  assert.equal(stats.selectedEvaluation === 'fallback-only', packet === null);
  if (packet) {
    assert(Array.isArray(packet.ranked) && packet.ranked.length > 0);
    assert.equal(packet.evaluatedRoots, packet.ranked.length);
    assert.equal(new Set(packet.ranked.map(move => pointKey(move.point))).size, packet.ranked.length);
    assert.equal(packet.completedComparisons, Math.max(0, packet.evaluatedRoots - 1));
    assert.equal(packet.rootCount, stats.legalRoots);
    assert.equal(packet.fullRootCoverage, packet.evaluatedRoots === packet.rootCount);
    const phase = phases.find(p => p.rolloutPlies === stage.horizon && p.responsePolicies === stage.responsePrefix);
    assert(phase && phase.evaluatedRoots >= packet.evaluatedRoots);
    if (side === 'baseline') assert.equal(packet.phaseCompleted, phase.completed);
    assert.deepEqual(moves, packet.ranked.slice(0, topN), 'Every output belongs to one actual publication');
    for (const m of packet.ranked) {
      assert(Number.isFinite(m.score) && m.score >= 0 && m.score <= 1);
      assert(Number.isFinite(m.margin)); assert.equal(m.visits, stage.responsePrefix);
      if (m.immediateTerminalWin === true) { assert.equal(m.score, 1); assert(m.margin > 0); }
    }
  }
  const fallback = stats.fallbackSearch; assert(fallback && typeof fallback.baselineComplete === 'boolean');
  assert.equal(fallback.algorithm, 'interruptible-original-linear',
    'This record analyzer admits only the fixed size15 linear-fallback screen, not small-board V4 requests');
  return { counts, completedRootComparisons: total, zeroComparisons: total === 0,
    anchors: phases.filter(p => p.evaluatedRoots > 0).length,
    completedPhases: phases.filter(p => p.completed).map(p => ({ horizon: p.rolloutPlies, responsePrefix: p.responsePolicies })),
    activeStage: phases.length ? { horizon: phases.at(-1).rolloutPlies, responsePrefix: phases.at(-1).responsePolicies } : null,
    publishedStage: stage, publicationKind: kind, publishedEvaluatedRoots: packet?.evaluatedRoots ?? 0,
    publishedComparisons: packet?.completedComparisons ?? 0,
    finalPacketHasComparison: Boolean(packet && packet.completedComparisons > 0),
    publishedFullRootCoverage: packet?.fullRootCoverage ?? false,
    publishedImmediateWinProof: packet?.ranked[0].immediateTerminalWin === true,
    fallbackOnly: packet === null, observedPartialPhasePublication: partialPhasePublished,
    firstComparisonMs: side === 'candidate' ? stats.firstComparisonMs : null,
    firstComparisonStage: side === 'candidate' ? stats.firstComparisonStage : null,
    firstComparisonObserved: side === 'candidate', baselineComplete: fallback.baselineComplete,
    referenceInstrumented: side === 'baseline',
    referenceObservationReached: side === 'baseline' && stats.referencePublicationObserver === 'actual-reference-assignment-v1',
    legalRoots: stats.legalRoots, internalTimedOut: stats.timedOut === true };
}

function summarize(rows) {
  assert(rows.length);
  return { requests: rows.length,
    counts: Object.fromEntries(['C0', 'C12', 'C24'].map(key => [key, rows.reduce((sum, row) => sum + row.progress.counts[key], 0)])),
    zeroComparisons: rows.filter(row => row.progress.zeroComparisons).length,
    finalPacketsWithComparison: rows.filter(row => row.progress.finalPacketHasComparison).length,
    fallbackOnly: rows.filter(row => row.progress.fallbackOnly).length,
    proofPackets: rows.filter(row => row.progress.publishedImmediateWinProof).length,
    completedPhases: Object.fromEntries([0, 12, 24].map(h => [h, rows.reduce((n, row) => n
      + row.progress.completedPhases.filter(p => p.horizon === h).length, 0)])),
    medianMs: median(rows.map(row => row.elapsedMs)), maximumMs: Math.max(...rows.map(row => row.elapsedMs)) };
}
function group(rows) {
  const baseline = summarize(rows.filter(r => r.side === 'baseline'));
  const candidate = summarize(rows.filter(r => r.side === 'candidate'));
  return { baseline, candidate,
    deepCountsNonRegression: candidate.counts.C12 >= baseline.counts.C12 && candidate.counts.C24 >= baseline.counts.C24,
    zeroNonRegression: candidate.zeroComparisons <= baseline.zeroComparisons,
    responseEnvelope: baseline.maximumMs <= 1000 && candidate.maximumMs <= 1000
      && candidate.medianMs <= 1.05 * Math.max(650, baseline.medianMs),
    ratios: Object.fromEntries(['C0', 'C12', 'C24'].map(k => [k,
      baseline.counts[k] > 0 ? candidate.counts[k] / baseline.counts[k] : null])) };
}

/** Analyze all fixed raw requests, without action/score-based sample filters.
 * The future runner owns exact source binding, native legality validation,
 * incremental persistence, suite closure and child/parent exit receipts. */
export function analyzeHardEarlyRequests(requests) {
  assert.equal(requests.length, 32);
  const sequence = [3, 4, 5, 6].flatMap(players => [96, 128].flatMap(turn =>
    [['baseline', 'candidate'], ['candidate', 'baseline']].flatMap((order, round) =>
      order.map((side, orderIndex) => ({ players, turn, id: `p${players}t${turn}`, side, order, orderIndex, round })))));
  const rows = requests.map((row, index) => {
    assert.equal(row.status, 'COMPLETE'); assert.equal(row.requestIndex, index); assert.equal(row.pairIndex, index >> 1);
    for (const field of ['players', 'turn', 'id', 'side', 'order', 'orderIndex', 'round'])
      assert.deepEqual(row[field], sequence[index][field], 'Fixed request schedule: ' + field);
    assert(Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0);
    assert.equal(row.sourceUnchanged, true); assert.equal(row.sourceReferencesAndDescriptorsUnchanged, true);
    assert(sha256(row.sourceBeforeSha256) && sha256(row.sourceAfterSha256), 'Missing source state digest');
    assert(sha256(row.input?.stateSha256), 'Missing bound input state digest');
    assert.equal(row.sourceBeforeSha256, row.sourceAfterSha256);
    assert.equal(row.validation?.legal, true);
    const progress = inspectHardEarlyProgress(row.side, row.stats, row.moves);
    if (progress.baselineComplete) {
      assert(Array.isArray(row.fullRanking));
      assert.equal(row.fullRanking.length, row.stats.fallbackSearch.baselineCandidatesCompleted);
      if (progress.fallbackOnly && row.fullRanking.length)
        assert.deepEqual(row.moves, row.fullRanking.slice(0, 5), 'Fallback-only output must retain the complete fallback ranking');
    } else assert.equal(row.fullRanking, null);
    return { ...row, progress };
  });
  const pairs = [];
  for (let index = 0; index < 32; index += 2) {
    const members = rows.slice(index, index + 2), baseline = members.find(r => r.side === 'baseline');
    const candidate = members.find(r => r.side === 'candidate');
    assert.equal(baseline.input.stateSha256, candidate.input.stateSha256);
    const fallbackCompared = baseline.progress.baselineComplete && candidate.progress.baselineComplete;
    if (fallbackCompared) assert.deepEqual(baseline.fullRanking, candidate.fullRanking, 'Complete fallback ranking parity');
    pairs.push({ pairIndex: index >> 1, id: baseline.id, order: baseline.order,
      baselineRequestIndex: baseline.requestIndex, candidateRequestIndex: candidate.requestIndex,
      fallbackCompared, baselineMs: baseline.elapsedMs, candidateMs: candidate.elapsedMs,
      baseline: baseline.progress, candidate: candidate.progress });
  }
  const overall = group(rows);
  const byPlayer = Object.fromEntries([3, 4, 5, 6].map(p => [p, group(rows.filter(r => r.players === p))]));
  const cells = Object.fromEntries([3, 4, 5, 6].flatMap(p => [96, 128].map(t => [
    `p${p}t${t}`, group(rows.filter(r => r.players === p && r.turn === t))])));
  const byOrder = Object.fromEntries(['baseline', 'candidate'].map(first => [first + 'First', group(rows.filter(r => r.order[0] === first))]));
  const gates = {
    candidatePublication: [4, 5, 6].every(p => byPlayer[p].candidate.finalPacketsWithComparison >= 2),
    zeroComparisons: overall.candidate.zeroComparisons < overall.baseline.zeroComparisons
      && Object.values(byPlayer).every(g => g.zeroNonRegression),
    deepCounts: overall.deepCountsNonRegression && Object.values(byPlayer).every(g => g.deepCountsNonRegression),
    latency: overall.responseEnvelope && Object.values(byPlayer).every(g => g.responseEnvelope),
  };
  return { status: 'REQUEST_RECORD_ANALYSIS_ONLY', finiteWorkGatesPassed: Object.values(gates).every(Boolean),
    gates, overall, byPlayer, cells, byOrder, pairs,
    referenceObservation: { id: 'actual-reference-assignment-v1', referenceInstrumented: true,
      overheadIncludedInReferenceRequestTime: true, deadlineWorkAmountMayChange: true,
      scope: 'The reference is instrumented at every completed anchor/challenger publication and at final record construction. This is not an uninstrumented-product speed comparison.' },
    requestProgress: rows.map(r => ({ requestIndex: r.requestIndex, id: r.id, side: r.side, elapsedMs: r.elapsedMs, progress: r.progress })),
    stillRequires: ['Every independent correctness and tactical unit passed without skipped cases.',
      'Exact frozen source/config identities and source-before/after checks.',
      '45-second child and 48/49.5/50-second parent closure, including the report write.',
      'Preserved native child exit code, held process identity/reaping and no outer timeout/STOP/error.'],
    strengthVerified: false, productAdmitted: false, standaloneExecutionAdmission: false };
}
