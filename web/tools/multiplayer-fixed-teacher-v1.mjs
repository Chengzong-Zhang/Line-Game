// Offline fixed-candidate comparisons. This module is not an online AI and
// never assigns target probability to an unscored legal action.
import { createHash } from 'node:crypto';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key = point => point === null ? 'PASS' : point.join(',');
const order = (a, b) => a.point === null ? (b.point === null ? 0 : 1) : b.point === null ? -1
  : a.point[1] - b.point[1] || a.point[0] - b.point[0];
const check = (condition, message) => { if (!condition) throw new Error(message); };
const finiteSpec = spec => Array.isArray(spec?.weights) && spec.weights.length === 16
  && spec.weights.every(Number.isFinite) && Number.isFinite(spec.temperature ?? 1) && (spec.temperature ?? 1) > 0;
const scoreFeatures = (features, spec) => features.reduce((sum, x, i) => sum + x * spec.weights[i], 0) / (spec.temperature ?? 1);

export class FixedTeacherBudgetError extends Error {
  constructor() { super('Fixed teacher cell budget exhausted'); this.name = 'FixedTeacherBudgetError'; }
}

export function createFixedCandidateTeacher(runtime, {
  gnn, medium, simple, minimaxNodes = 1200, featureCandidates = runtime.fastPolicyCandidates,
  featureBackend = 'native-fast-policy', coverageWeight = 0.3, reachWeight = 0.05, valueTemperature = 0.12,
} = {}) {
  check(gnn?.evaluate && finiteSpec(medium) && finiteSpec(simple), 'Missing frozen teacher policies');
  check(Number.isInteger(minimaxNodes) && minimaxNodes > 0, 'Invalid minimax node budget');
  check([coverageWeight, reachWeight, valueTemperature].every(Number.isFinite)
    && coverageWeight >= 0 && reachWeight >= 0 && valueTemperature > 0, 'Invalid canonical leaf settings');
  const describe = spec => ({ id: spec.id ?? null, weights: spec.weights, temperature: spec.temperature ?? 1 });
  const identity = hash({ schema: 'lifeline-fixed-candidate-teacher-v1', gnn: gnn.spec, medium: describe(medium),
    simple: describe(simple), minimaxNodes, featureBackend, coverageWeight, reachWeight, valueTemperature });
  function rankFeatures(engine, spec) {
    return featureCandidates(engine, engine.currentPlayer).map(move => ({ point: [...move.point],
      score: scoreFeatures(move.features, spec) })).sort((a, b) => b.score - a.score || order(a, b));
  }

  function propose(source) {
    const started = performance.now(), engine = runtime.isolatedSearchEngine(source), actor = engine.currentPlayer;
    check(!engine.gameOver && engine.rulesVersion === 'territory-v2', 'Invalid teacher source');
    const sourceIdentity = hash(runtime.serializeEngineState(source)), privateIdentity = hash(runtime.serializeEngineState(engine));
    const features = featureCandidates(engine, actor), legal = features.map(move => engine._keyToIdx.get(key(move.point)));
    const linear = spec => features.map(move => ({ point: [...move.point], score: scoreFeatures(move.features, spec) }))
      .sort((a, b) => b.score - a.score || order(a, b))[0]?.point ?? null;
    const inference = gnn.evaluate(engine), gnnMove = [...inference.priors]
      .sort((a, b) => b.prior - a.prior || order(a, b))[0]?.point ?? null;
    const minimax = new runtime.MultiplayerMinimaxAI({ depth: Math.min(engine.playerCount + 1, 6),
      timeMs: Infinity, nodeBudget: minimaxNodes, pruning: true, allowPass: true });
    const minimaxMove = minimax.getTopMoves(engine, actor, 1)[0]?.point ?? null;
    const suggestions = [{ origin: 'gnn-v4-placement-argmax', point: gnnMove },
      { origin: 'medium-linear', point: linear(medium) }, { origin: 'simple300-linear', point: linear(simple) },
      { origin: `paranoid-minimax-${minimaxNodes}`, point: minimaxMove }];
    const candidates = [];
    for (const suggestion of suggestions) {
      const index = suggestion.point === null ? null : engine._keyToIdx.get(key(suggestion.point));
      check(suggestion.point === null || legal.includes(index), 'Teacher proposal is not a legal placement');
      const previous = candidates.find(candidate => key(candidate.point) === key(suggestion.point));
      if (previous) previous.origins.push(suggestion.origin);
      else candidates.push({ point: suggestion.point === null ? null : [...suggestion.point], actionIndex: index,
        origins: [suggestion.origin] });
    }
    check(hash(runtime.serializeEngineState(engine)) === privateIdentity, 'Candidate proposals changed rule state');
    return { schema: 'lifeline-fixed-candidate-proposals-v1', teacherIdentity: identity, sourceIdentity, actor,
      validPositions: engine.validPositions.map(point => [...point]), legal: [...legal].sort((a, b) => a - b),
      candidates, suggestions, elapsedMs: performance.now() - started, minimax: minimax.lastSearch,
      limits: 'At most four policy first choices; no claim of full-root minimax optimality.' };
  }

  async function evaluateCell(source, candidate, { response = 'medium', horizon = 12, timeMs = 30000,
    resume = null, onStep = null, beforeStep = null, now = () => performance.now() } = {}) {
    check(['medium', 'simple'].includes(response), 'Unknown response policy');
    check(Number.isInteger(horizon) && horizon >= 0 && horizon <= 256 && timeMs > 0, 'Invalid teacher cell budget');
    const started = now(), actor = source.currentPlayer;
    let deadline = started + timeMs;
    const sourceIdentity = hash(runtime.serializeEngineState(source));
    const cellIdentity = hash({ teacher: identity, sourceIdentity, point: candidate.point, response, horizon });
    const timed = () => { if (now() >= deadline) throw new FixedTeacherBudgetError(); };
    let engine = runtime.isolatedSearchEngine(source), actions = [], elapsedPrior = 0;
    if (resume) {
      check(resume.cellIdentity === cellIdentity && Array.isArray(resume.actions) && resume.actions.length <= horizon + 1,
        'Continuation checkpoint identity mismatch');
      // Replay the saved prefix with the canonical engine before trusting it.
      for (let i = 0; i < resume.actions.length; i++) {
        const action = resume.actions[i];
        check(!engine.gameOver && action.actor === engine.currentPlayer, 'Continuation actor mismatch');
        if (i === 0) check(key(action.point) === key(candidate.point), 'Continuation root mismatch');
        check((action.point === null ? engine.skipTurn() : engine.playMove(action.point)).success, 'Illegal saved continuation');
      }
      check(hash(runtime.serializeEngineState(engine)) === hash(resume.state), 'Continuation state does not match action replay');
      actions = structuredClone(resume.actions); elapsedPrior = resume.elapsedMs;
      check(Number.isFinite(elapsedPrior) && elapsedPrior >= 0, 'Invalid continuation elapsed time');
      deadline -= elapsedPrior;
    }
    const checkpoint = () => ({ schema: 'lifeline-fixed-teacher-cell-progress-v1', cellIdentity, teacherIdentity: identity,
      sourceIdentity, point: candidate.point, response, horizon, actions: structuredClone(actions),
      state: runtime.serializeEngineState(engine), elapsedMs: elapsedPrior + now() - started });
    const apply = async point => {
      const active = engine.currentPlayer;
      check((point === null ? engine.skipTurn() : engine.playMove(point)).success, 'Illegal fixed teacher action');
      actions.push({ actor: active, point: point === null ? null : [...point] });
      if (onStep) await onStep(checkpoint());
    };
    if (!actions.length) { await beforeStep?.(); timed(); await apply(candidate.point); }
    while (!engine.gameOver && actions.length < horizon + 1) {
      await beforeStep?.(); timed();
      const spec = engine.currentPlayer === actor ? medium : response === 'medium' ? medium : simple;
      const selected = rankFeatures(engine, spec)[0]?.point ?? null;
      timed(); await apply(selected);
    }
    // This private coordinate hook checks the canonical area calculation, not
    // an approximate area surrogate. It is always removed even on interruption.
    await beforeStep?.(); timed();
    const index = engine._keyToIdx, original = index.get, descriptor = Object.getOwnPropertyDescriptor(index, 'get');
    let lookups = 0;
    index.get = function(point) { if ((++lookups & 63) === 0) timed(); return original.call(this, point); };
    try { runtime.GameEngine.prototype._updateTerritories.call(engine); timed(); }
    finally { if (descriptor) Object.defineProperty(index, 'get', descriptor); else delete index.get; }
    const areas = Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));
    const alive = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));
    const maximum = Math.max(...alive.map(p => areas[p])), winners = alive.filter(p => areas[p] === maximum);
    const margin = (areas[actor] - Math.max(0, ...alive.filter(p => p !== actor).map(p => areas[p]))) / engine.validPositions.length;
    let score;
    if (engine.gameOver) score = winners.includes(actor) ? 1 / winners.length : 0;
    else {
      const metrics = runtime.multiplayerMetrics(engine);
      const strengths = alive.map(p => areas[p] + coverageWeight * metrics[p].coverage + reachWeight * metrics[p].reach);
      const max = Math.max(...strengths), exp = strengths.map(value => Math.exp((value - max) / (engine.validPositions.length * valueTemperature)));
      score = exp[alive.indexOf(actor)] / exp.reduce((sum, value) => sum + value, 0);
    }
    check(Number.isFinite(score) && score >= 0 && score <= 1 && Number.isFinite(margin), 'Nonfinite teacher leaf');
    timed();
    return { ...checkpoint(), schema: 'lifeline-fixed-teacher-cell-v1', complete: true, score, margin, areas,
      terminal: engine.gameOver, continuedPlies: actions.length - 1,
      terminalShares: engine.gameOver ? Object.fromEntries(engine.activePlayers.map(p => [p, winners.includes(p) ? 1 / winners.length : 0])) : null };
  }

  function assemble(proposal, cells, { horizons = [12], responses = ['medium', 'simple'], temperature = 0.12 } = {}) {
    check(proposal.teacherIdentity === identity && Number.isFinite(temperature) && temperature > 0, 'Label teacher mismatch');
    check(horizons.length && new Set(horizons).size === horizons.length && responses.length && new Set(responses).size === responses.length,
      'Comparison configuration must contain unique horizons and responses');
    const expected = proposal.candidates.length * horizons.length * responses.length;
    check(cells.length === expected, 'Incomplete fixed candidate comparison; no fallback label permitted');
    const ranked = proposal.candidates.map(candidate => {
      const scored = [];
      for (const horizon of horizons) for (const response of responses) {
        const matches = cells.filter(cell => key(cell.point) === key(candidate.point) && cell.horizon === horizon && cell.response === response);
        check(matches.length === 1, 'Missing or duplicate fixed candidate cell');
        const cell = matches[0];
        check(cell.complete === true && (cell.terminal || cell.continuedPlies === horizon), 'Unfinished comparison cell');
        check(cell.teacherIdentity === identity && cell.sourceIdentity === proposal.sourceIdentity, 'Mismatched comparison cell source or teacher');
        check(cell.cellIdentity === hash({ teacher: identity, sourceIdentity: proposal.sourceIdentity, point: candidate.point, response, horizon }),
          'Mismatched comparison cell identity');
        check(Number.isFinite(cell.score) && cell.score >= 0 && cell.score <= 1 && Number.isFinite(cell.margin), 'Invalid comparison score');
        scored.push(cell);
      }
      return { ...candidate, score: scored.reduce((sum, cell) => sum + cell.score, 0) / scored.length,
        margin: scored.reduce((sum, cell) => sum + cell.margin, 0) / scored.length };
    }).sort((a, b) => b.score - a.score || b.margin - a.margin || order(a, b));
    const placements = ranked.filter(move => move.point !== null), selectedPass = ranked[0]?.point === null;
    const eligible = !selectedPass && placements.length >= 2;
    const max = placements[0]?.score ?? 0, exp = placements.map(move => Math.exp((move.score - max) / temperature));
    const sum = exp.reduce((value, item) => value + item, 0);
    const comparisonIndices = placements.map(move => move.actionIndex).sort((a, b) => a - b);
    const comparisonMask = proposal.validPositions.map((_, i) => comparisonIndices.includes(i));
    check(comparisonIndices.every(i => proposal.legal.includes(i)), 'Compared action not in full legal mask');
    return { schema: 'lifeline-fixed-candidate-label-v1', teacherIdentity: identity, sourceIdentity: proposal.sourceIdentity,
      complete: true, eligible, ineligibleReason: selectedPass ? 'teacher-selected-pass' : placements.length < 2 ? 'fewer-than-two-placements' : null,
      selectedPass, selectedPoint: ranked[0]?.point ?? null, ranked, horizons, responses, temperature,
      legal: proposal.legal, comparisonIndices, comparisonMask,
      conditionalTarget: eligible ? placements.map((move, i) => ({ actionIndex: move.actionIndex, probability: exp[i] / sum })) : null,
      comparisonCoverage: comparisonIndices.length / Math.max(1, proposal.legal.length),
      lossContract: 'Conditional softmax/CE over comparisonIndices only. Uncompared legal actions are unlabelled, never negative targets.' };
  }
  return { identity, propose, evaluateCell, assemble };
}
