// Preparation-only source transformer. No filesystem access, game imports,
// generated modules, or top-level transformation/execution.
import { createHash } from 'node:crypto';

export const HARD_EARLY_COMPARISON_V1 = Object.freeze({
  id: 'hard-early-comparison-v1',
  runtimeSha256: '252452374945f9dcbb963a8201b83b163dbb8f8218542704aa20541c93f03c43',
  rolloutSha256: '436096c1aa2147f589808330bd992e91c5d5eb9815b1c96e70a792fee539853a',
  horizons: Object.freeze([0, 12, 24]),
  algorithmChange: true,
  strengthPreservationClaim: false,
});

const sha256 = source => createHash('sha256').update(source, 'utf8').digest('hex');
const lines = (source, value) => value.replace(/\r?\n/g, source.includes('\r\n') ? '\r\n' : '\n');

function replaceExactly(source, before, after, expectedCount = 1) {
  before = lines(source, before);
  after = lines(source, after);
  const parts = source.split(before);
  if (parts.length !== expectedCount + 1)
    throw new Error('Candidate source anchor count mismatch: ' + before.slice(0, 100));
  return parts.join(after);
}

function replaceSection(source, first, last, replacement) {
  first = lines(source, first);
  last = lines(source, last);
  if (source.split(first).length !== 2 || source.split(last).length !== 2)
    throw new Error('Candidate section boundaries are not unique');
  const start = source.indexOf(first), end = source.indexOf(last);
  if (end < start) throw new Error('Candidate section boundaries are reversed');
  return source.slice(0, start) + lines(source, replacement) + source.slice(end + last.length);
}

// The tail replaces the old two publication modes with the isolated anytime
// contract. Completed work and published evidence are intentionally distinct.
const PUBLICATION_TAIL = `      const copyPoint = point => point === null ? null : [...point];
      const publish = (phase, ranked, publicationKind, reason) => {
        if (!ranked.length) throw new Error("Empty candidate publication");
        const proven = ranked[0].immediateTerminalWin === true;
        // Proof belongs only to this input/getTopMoves call. Even a complete
        // later ordinary phase cannot replace a published immediate root win.
        if (publishedPacket?.immediateTerminalWin && !proven) {
          phase.proofRetentionBlocks++;
          return false;
        }
        const packetRanking = ranked.map(move => ({ ...move, point: copyPoint(move.point) }));
        const packet = {
          stage: { horizon: phase.rolloutPlies, responsePrefix: phase.responsePolicies },
          publicationKind, reason, ranked: packetRanking,
          selectedAction: { type: packetRanking[0].type, point: copyPoint(packetRanking[0].point) },
          coveredRoots: packetRanking.map(move => copyPoint(move.point)),
          evaluatedRoots: packetRanking.length, completedComparisons: Math.max(0, packetRanking.length - 1),
          rootCount: roots.length, fullRootCoverage: packetRanking.length === roots.length,
          immediateTerminalWin: proven,
        };
        publishedPacket = packet;
        stats.publishedPacket = packet;
        stats.publishedStage = packet.stage;
        stats.publicationKind = publicationKind;
        stats.packetReason = reason;
        stats.selectedAction = packet.selectedAction;
        stats.publishedCoverage = { evaluatedRoots: packet.evaluatedRoots, rootCount: packet.rootCount,
          completedComparisons: packet.completedComparisons, fullRootCoverage: packet.fullRootCoverage };
        stats.usedFallback = key(packet.ranked[0].point) === fallbackKey;
        phase.publications++;
        return true;
      };
      const recordPhase = (phase, ranked, incumbent) => {
        // Record the completed WORKING phase, even if an older proof packet
        // prevented this phase's ordinary ranking from being published.
        stats.completedPhases.push({ rolloutPlies: phase.rolloutPlies, responsePolicies: phase.responsePolicies,
          roots: roots.length, selectedPoint: copyPoint(ranked[0].point), score: ranked[0].score,
          incumbentPoint: copyPoint(incumbent.point), incumbentScore: incumbent.score,
          fallbackScore: ranked.find(move => key(move.point) === fallbackKey)?.score ?? null,
          publications: phase.publications, publishedStage: stats.publishedStage });
      };
      // A horizon's full root sweep and every response prefix must finish
      // before entering the next horizon. At h=0, evaluateResponse applies the
      // root (including native auto-skips) and leaf, with no policy continuation.
      for (const plies of this.horizons) {
        const results = new Map(roots.map(move => [key(move.point), []]));
        for (let responseIndex = 0; responseIndex < this.responses.length; responseIndex++) {
          const count = responseIndex + 1;
          const entryKey = publishedPacket ? key(publishedPacket.ranked[0].point) : fallbackKey;
          const entryRoot = roots.find(move => key(move.point) === entryKey);
          if (!entryRoot) throw new Error("Phase incumbent missing from legal roots");
          const phase = { rolloutPlies: plies, responsePolicies: count,
            roots: roots.length, evaluatedRoots: 0, completed: false,
            entryIncumbentPoint: copyPoint(entryRoot.point), entryIncumbentScore: null,
            selectedPoint: copyPoint(entryRoot.point), selectedScore: null, acceptedImprovements: 0,
            completedComparisons: 0, publications: 0, proofRetentionBlocks: 0 };
          if (this.traceComparisons) phase.comparisons = [];
          stats.anytimePhases.push(phase);
          stats.workingStage = { horizon: plies, responsePrefix: count };
          const evaluate = move => {
            const cached = results.get(key(move.point));
            if (!cached) throw new Error("Unknown candidate root identity");
            for (let variant = cached.length; variant < count; variant++)
              cached.push(evaluateResponse(move, plies, variant));
            const total = { value: 0, margin: 0 };
            for (let variant = 0; variant < count; variant++) {
              total.value += cached[variant].value; total.margin += cached[variant].margin;
              if (cached[variant].immediateTerminalWin) total.immediateTerminalWins = (total.immediateTerminalWins ?? 0) + 1;
            }
            check();
            const result = scoredMove(move, total, count);
            if (!Number.isFinite(result.score) || !Number.isFinite(result.margin)
              || !Number.isFinite(result.prior)) throw new Error("Invalid completed candidate score");
            return result;
          };
          const entry = evaluate(entryRoot), evaluated = [entry];
          let workingRanking = rank(evaluated, entryKey).ranked;
          phase.entryIncumbentScore = entry.score; phase.evaluatedRoots = 1;
          phase.selectedScore = entry.score;
          // Ordinary anchor-only work retains the existing packet or fallback.
          // Both exceptions are zero-comparison evidence, never search gain.
          if (entry.immediateTerminalWin === true)
            publish(phase, workingRanking, "proof-only", "complete-immediate-root-win-proof");
          else if (roots.length === 1)
            publish(phase, workingRanking, "single-root", "complete-single-root");
          for (const move of roots) {
            if (key(move.point) === entryKey) continue;
            const candidate = evaluate(move);
            evaluated.push(candidate); phase.evaluatedRoots++; phase.completedComparisons++;
            stats.completedRootComparisons++;
            stats.comparisonCounts["C" + plies]++;
            if (stats.firstComparisonMs === null) {
              stats.rolloutFirstComparisonMs = performance.now() - started;
              stats.firstComparisonMs = stats.rolloutFirstComparisonMs;
              stats.firstComparisonStage = { horizon: plies, responsePrefix: count };
            }
            const ranked = rank(evaluated, entryKey).ranked;
            const changed = key(ranked[0].point) !== key(workingRanking[0].point);
            if (this.traceComparisons) phase.comparisons.push({ point: copyPoint(candidate.point),
              score: candidate.score, margin: candidate.margin, prior: candidate.prior, baseScore: candidate.baseScore,
              entryScore: entry.score, selectedPoint: copyPoint(ranked[0].point), selectedScore: ranked[0].score, changed });
            if (changed) { phase.acceptedImprovements++; stats.acceptedPartialImprovements++; }
            workingRanking = ranked;
            phase.selectedPoint = copyPoint(ranked[0].point); phase.selectedScore = ranked[0].score;
            // A same-point comparison is still a complete new packet. Every
            // score and TopN entry comes from this exact horizon/prefix only.
            publish(phase, ranked, "completed-comparison", "complete-anchor-and-challenger");
          }
          phase.completed = true;
          recordPhase(phase, workingRanking, entry);
        }
      }
    } catch (error) {
      // Errors and corrupt/illegal results must propagate; only our private
      // budget sentinel can return previously completed evidence.
      if (error !== DEADLINE) throw error;
      stats.timedOut = true;
      const phase = stats.anytimePhases.at(-1);
      stats.partialRootDiscarded = Boolean(phase && !phase.completed);
      stats.partialPhasePublished = Boolean(phase && !phase.completed && phase.publications > 0);
      stats.partialPhaseDiscarded = !stats.partialPhasePublished;
    } finally { stats.elapsedMs = performance.now() - started; }
    stats.decisionSource = publishedPacket ? publishedPacket.publicationKind : "fallback";
    stats.selectedEvaluation = publishedPacket ? "complete-response-prefix" : "fallback-only";
    if (!publishedPacket) {
      stats.selectedAction = fallback.length
        ? { type: fallback[0].point === null ? "pass" : "move",
          point: fallback[0].point === null ? null : [...fallback[0].point] } : null;
    }
    return (publishedPacket ? publishedPacket.ranked : fallback).slice(0, topN);`;

/**
 * Return isolated candidate source text from exact UTF-8 baseline text.
 * Calling this function does not load/evaluate either returned game module.
 * The caller must separately bind all dependencies and verify generated code.
 * Non-anytime mode is intentionally unsupported by this single candidate.
 */
export function buildHardEarlyComparisonV1Sources({ runtimeSource, rolloutSource } = {}) {
  if (typeof runtimeSource !== 'string' || typeof rolloutSource !== 'string')
    throw new TypeError('Both baseline sources must be strings');
  const runtimeHash = sha256(runtimeSource), rolloutHash = sha256(rolloutSource);
  if (runtimeHash !== HARD_EARLY_COMPARISON_V1.runtimeSha256
    || rolloutHash !== HARD_EARLY_COMPARISON_V1.rolloutSha256)
    throw new Error('Hard early-comparison baseline source identity mismatch');

  let runtime = replaceExactly(runtimeSource, 'rolloutPlies: Object.freeze([12,24])',
    'rolloutPlies: Object.freeze([0,12,24])');
  runtime = replaceExactly(runtime, 'timeMs: this.timeMs, rolloutPlies: [12,24], publishCompletedComparisons: true',
    'timeMs: this.timeMs, rolloutPlies: [0,12,24], publishCompletedComparisons: true');
  runtime = replaceExactly(runtime, 'algorithm: "isolated-hard-heuristic-shared-deadline-v2"',
    'algorithm: "isolated-hard-early-comparison-v1"', 2);
  runtime = replaceExactly(runtime,
    'absoluteDeadline: deadline, fallbackChanged: false, partial: false, baselineComplete: false };',
    `absoluteDeadline: deadline, fallbackChanged: false, partial: false, baselineComplete: false,
        workingStage: null, publishedStage: null, publishedPacket: null, publicationKind: "fallback-only",
        packetReason: "no-completed-publication", selectedAction: null,
        publishedCoverage: { evaluatedRoots: 0, rootCount: null, completedComparisons: 0, fullRootCoverage: false },
        comparisonCounts: { C0: 0, C12: 0, C24: 0 }, firstComparisonMs: null, firstComparisonStage: null,
        rolloutStartedAt: null, rolloutFirstComparisonMs: null,
        anytimePhases: [], partialRootDiscarded: false, partialPhasePublished: false };`);
  runtime = replaceExactly(runtime,
    'this.lastSearch = { ...search.lastSearch, absoluteDeadline: deadline, fallbackMs,',
    `this.lastSearch = { ...search.lastSearch, absoluteDeadline: deadline, fallbackMs,
          firstComparisonMs: search.lastSearch.rolloutFirstComparisonMs === null ? null
            : search.lastSearch.rolloutStartedAt - started + search.lastSearch.rolloutFirstComparisonMs,`);
  runtime = replaceExactly(runtime,
    'selectedEvaluation: "fallback-only", decisionSource: fallback.lastSearch.decisionSource };',
    `selectedEvaluation: "fallback-only", decisionSource: fallback.lastSearch.decisionSource,
            selectedAction: moves.length ? { type: moves[0].point === null ? "pass" : "move",
              point: moves[0].point === null ? null : [...moves[0].point] } : null };`);
  runtime = replaceExactly(runtime,
    'implementationId: "multiplayer-hard-heuristic-deadline-v2", sourceManifestSha256: "8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc"',
    'implementationId: "multiplayer-hard-early-comparison-v1", sourceManifestSha256: null, sourceManifestStatus: "external-manifest-required"');
  runtime = replaceExactly(runtime, 'publicationMode: "completed-comparisons", absoluteDeadlineMs: 650,',
    'publicationMode: "same-stage-completed-comparisons", rolloutPlies: [0,12,24], algorithmChange: true, absoluteDeadlineMs: 650,');

  let rollout = replaceExactly(rolloutSource,
    '    this.base = scorer(basePolicy);',
    `    if (publishCompletedComparisons !== true) throw new Error("Early-comparison candidate requires anytime publication");
    this.base = scorer(basePolicy);`);
  rollout = replaceExactly(rollout,
    '    this.horizons = Array.isArray(rolloutPlies) ? [...rolloutPlies] : [rolloutPlies];',
    `    this.horizons = Array.isArray(rolloutPlies) ? [...rolloutPlies] : [rolloutPlies];
    if (this.horizons.length !== 3 || this.horizons.some((value, index) => value !== [0,12,24][index]))
      throw new Error("Early-comparison candidate requires horizons [0,12,24]");`);
  rollout = replaceExactly(rollout, 'algorithm: "selfish-policy-rollout-heuristic-v2-natural-terminal-area"',
    'algorithm: "selfish-policy-rollout-early-comparison-v1"');
  rollout = replaceExactly(rollout,
    'publicationMode: this.publishCompletedComparisons ? "completed-comparisons" : "complete-phase",',
    'publicationMode: "same-stage-completed-comparisons",');
  rollout = replaceExactly(rollout,
    '      partialRootDiscarded: false, partialPhasePublished: false };',
    `      partialRootDiscarded: false, partialPhasePublished: false,
      workingStage: null, publishedStage: null, publishedPacket: null, publicationKind: "fallback-only",
      packetReason: "no-completed-publication", selectedAction: null,
      publishedCoverage: { evaluatedRoots: 0, rootCount: null, completedComparisons: 0, fullRootCoverage: false },
      comparisonCounts: { C0: 0, C12: 0, C24: 0 }, firstComparisonMs: null, firstComparisonStage: null,
      rolloutStartedAt: started, rolloutFirstComparisonMs: null };`);
  rollout = replaceExactly(rollout, '    let fallback = [], published = [], completeLinearRanking = null;',
    '    let fallback = [], publishedPacket = null, completeLinearRanking = null;');
  rollout = replaceExactly(rollout, '      stats.legalRoots = roots.length;',
    `      stats.legalRoots = roots.length;
      stats.publishedCoverage.rootCount = roots.length;`);
  rollout = replaceExactly(rollout,
    `      // Both publication modes share the same canonical continuation/scorer.
      // The default path preserves its original checks and complete-sweep order.`,
    `      // Keep the baseline continuation, native auto-skips, and leaf scorer.
      // This isolated candidate only supports the anytime publication path.`);
  rollout = replaceExactly(rollout, '        const result = leaf();',
    `        const result = leaf();
        if (!Number.isFinite(result.value) || result.value < 0 || result.value > 1
          || !Number.isFinite(result.margin) || typeof result.terminal !== "boolean")
          throw new Error("Invalid rollout leaf score");`);
  rollout = replaceExactly(rollout,
    '      const areas = Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));',
    `      const areas = Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));
      for (const area of Object.values(areas)) {
        if (!Number.isInteger(area) || area < 0 || area > engine.validPositions.length)
          throw new Error("Invalid native terminal area");
      }`);
  rollout = replaceSection(rollout, '      const recordPhase = (plies, count, incumbent) => {',
    '    return (published.length ? published : fallback).slice(0, topN);', PUBLICATION_TAIL);

  return {
    runtimeSource: runtime,
    rolloutSource: rollout,
    transformation: {
      id: HARD_EARLY_COMPARISON_V1.id,
      inputSha256: { runtime: runtimeHash, rollout: rolloutHash },
      outputSha256: { runtime: sha256(runtime), rollout: sha256(rollout) },
      horizons: [...HARD_EARLY_COMPARISON_V1.horizons],
      algorithmChange: true, strengthPreservationClaim: false,
      gameModulesExecuted: false,
    },
  };
}
