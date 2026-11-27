// Version 3: retain the four original first choices and add each source's
// second placement ranking. Leaf evaluation is unchanged from version 2.
// Offline fixed-candidate comparisons. This module is not an online AI and
// never assigns target probability to an unscored legal action.
import { createHash } from 'node:crypto';
import { evaluateNonterminalTeacher } from './multiplayer-heuristic-value-v2.mjs';
export { evaluateNonterminalTeacher } from './multiplayer-heuristic-value-v2.mjs';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key = point => point === null ? 'PASS' : point.join(',');
const order = (a, b) => a.point === null ? (b.point === null ? 0 : 1) : b.point === null ? -1
  : a.point[1] - b.point[1] || a.point[0] - b.point[0];
const check = (condition, message) => { if (!condition) throw new Error(message); };
const finiteSpec = spec => Array.isArray(spec?.weights) && spec.weights.length === 16
  && spec.weights.every(Number.isFinite) && Number.isFinite(spec.temperature ?? 1) && (spec.temperature ?? 1) > 0;
const scoreFeatures = (features, spec) => features.reduce((sum, x, i) => sum + x * spec.weights[i], 0) / (spec.temperature ?? 1);

export const LEAF_EVALUATION_CONTRACT = Object.freeze({
  schema: 'lifeline-fixed-teacher-leaf-evaluation-v2',
  nonterminal: 'heuristic-nonterminal: softmax of weighted node/occupied-cell/reachable-cell counts; never native territory or calibrated win probability',
  defaultWeights: '15/43 nodes + 8/43 coverage + 20/43 reach, scaled from the existing multiplayer minimax evaluation',
  terminal: 'native-terminal-share: exact territory-v2 areas and equal shares among tied surviving winners',
  margin: 'nonterminal weighted-strength gap / board points; terminal native-area gap / board points',
  tieBreak: 'descending mean cell score, descending mean explicitly typed cell margin, then ascending y/x with PASS last',
  assembly: 'Recompute nonterminal values from checkpoint graph counts; verify terminal shares, winners, actor score, area margin and exact active-player key sets without repeating native area search',
  incomplete: 'A timed-out or unfinished cell has no teacher label; no substitute or guessed terminal score',
});
export const leafContractIdentity = hash(LEAF_EVALUATION_CONTRACT);
export const PROPOSAL_STRATEGY = Object.freeze({
  schema: 'lifeline-fixed-teacher-proposal-strategy-v3',
  firstChoices: 4,
  secondPlacementPerOrigin: 1,
  additionalPlacementRank: 2,
  maxCandidates: 8,
  minimaxSearch: 'one-configured-budget-completed-ranking',
  passPolicy: 'original-first-choice-only',
  insufficientLegalPlacements: 'ineligible-no-substitution',
});
export const proposalStrategyIdentity = hash(PROPOSAL_STRATEGY);


function validateLeafContract(cell, proposal, runtime, settings) {
  const state = cell.state;
  check(typeof cell.terminal === 'boolean' && state?.gameOver === cell.terminal
    && state.rulesVersion === 'territory-v2' && Array.isArray(state.activePlayers)
    && state.activePlayers.includes(proposal.actor) && Array.isArray(state.resignedPlayers)
    && new Set(state.resignedPlayers).size === state.resignedPlayers.length
    && state.resignedPlayers.every(player => state.activePlayers.includes(player)), 'Invalid terminal identity');
  // Reconstruct only geometry and the physical grid: graph counts do not need
  // logical edges, history, territory caches, or any expensive area search.
  const engine = new runtime.GameEngine({ ...state, deferTerritoryUpdates: true });
  check(hash(engine.activePlayers) === hash(state.activePlayers)
    && hash(engine.validPositions) === hash(proposal.validPositions), 'Invalid leaf board identity');
  const players = state.activePlayers, alive = players.filter(player => !state.resignedPlayers.includes(player));
  const sameKeys = values => values && typeof values === 'object' && !Array.isArray(values)
    && Object.keys(values).length === players.length && players.every(player => Object.hasOwn(values, player));
  check(alive.length > 0, 'Invalid leaf surviving players');
  if (cell.terminal) {
    check(cell.scoreKind === 'native-terminal-share' && cell.marginKind === 'native-area-gap'
      && sameKeys(cell.areas) && Object.values(cell.areas).every(value => Number.isInteger(value) && value >= 0 && value <= engine.validPositions.length)
      && sameKeys(cell.terminalShares) && Object.values(cell.terminalShares).every(value => Number.isFinite(value) && value >= 0 && value <= 1)
      && Math.abs(Object.values(cell.terminalShares).reduce((sum, value) => sum + value, 0) - 1) < 1e-12
      && cell.heuristicStrengths === null && cell.heuristicValue === null && cell.heuristicMargin === null
      && cell.nativeAreaMargin === cell.margin && cell.score === cell.terminalShares[proposal.actor],
    'Invalid native terminal leaf contract');
    const maximum = Math.max(...alive.map(player => cell.areas[player]));
    const winners = alive.filter(player => cell.areas[player] === maximum);
    check(players.every(player => cell.terminalShares[player] === (winners.includes(player) ? 1 / winners.length : 0))
      && cell.margin === (cell.areas[proposal.actor] - Math.max(0, ...alive.filter(player => player !== proposal.actor).map(player => cell.areas[player])))
        / engine.validPositions.length, 'Native terminal outcome disagrees with areas or surviving players');
  } else {
    check(cell.scoreKind === 'heuristic-nonterminal' && cell.marginKind === 'heuristic-strength-gap'
      && cell.areas === null && cell.terminalShares === null && sameKeys(cell.heuristicStrengths)
      && Object.values(cell.heuristicStrengths).every(Number.isFinite)
      && cell.heuristicValue === cell.score && cell.heuristicMargin === cell.margin && cell.nativeAreaMargin === null,
    'Invalid explicit nonterminal heuristic contract');
    check(Array.isArray(state.gridEntries), 'Invalid heuristic leaf grid');
    engine.grid = new Map(state.gridEntries);
    const expected = evaluateNonterminalTeacher(runtime.multiplayerMetrics(engine), proposal.actor, alive, engine.validPositions.length, settings);
    check(cell.score === expected.heuristicValue && cell.margin === expected.heuristicMargin
      && players.every(player => cell.heuristicStrengths[player] === expected.heuristicStrengths[player]),
    'Nonterminal heuristic disagrees with checkpoint graph counts');
  }
}

export class FixedTeacherBudgetError extends Error {
  constructor() { super('Fixed teacher cell budget exhausted'); this.name = 'FixedTeacherBudgetError'; }
}

export function createFixedCandidateTeacher(runtime, {
  gnn, medium, simple, minimaxNodes = 1200, featureCandidates = runtime.fastPolicyCandidates,
  featureBackend = 'native-fast-policy', nodeWeight = 15 / 43, coverageWeight = 8 / 43, reachWeight = 20 / 43, valueTemperature = 0.12,
} = {}) {
  check(gnn?.evaluate && finiteSpec(medium) && finiteSpec(simple), 'Missing frozen teacher policies');
  check(Number.isInteger(minimaxNodes) && minimaxNodes > 0, 'Invalid minimax node budget');
  check([nodeWeight, coverageWeight, reachWeight, valueTemperature].every(Number.isFinite)
    && nodeWeight >= 0 && coverageWeight >= 0 && reachWeight >= 0 && nodeWeight + coverageWeight + reachWeight > 0
    && valueTemperature > 0, 'Invalid explicit heuristic leaf settings');
  const describe = spec => ({ id: spec.id ?? null, weights: spec.weights, temperature: spec.temperature ?? 1 });
  const identity = hash({ schema: 'lifeline-fixed-candidate-teacher-v3', gnn: gnn.spec, medium: describe(medium),
    simple: describe(simple), minimaxNodes, featureBackend, nodeWeight, coverageWeight, reachWeight, valueTemperature,
    leafEvaluationContract: LEAF_EVALUATION_CONTRACT, leafContractIdentity,
    proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity });
  function rankFeatures(engine, spec) {
    return featureCandidates(engine, engine.currentPlayer).map(move => ({ point: [...move.point],
      score: scoreFeatures(move.features, spec) })).sort((a, b) => b.score - a.score || order(a, b));
  }

  function propose(source) {
    const started = performance.now(), engine = runtime.isolatedSearchEngine(source), actor = engine.currentPlayer;
    check(!engine.gameOver && engine.rulesVersion === 'territory-v2', 'Invalid teacher source');
    const sourceIdentity = hash(runtime.serializeEngineState(source)), privateIdentity = hash(runtime.serializeEngineState(engine));
    const features = featureCandidates(engine, actor), legal = features.map(move => engine._keyToIdx.get(key(move.point)));
    check(new Set(legal).size === legal.length && legal.every(Number.isInteger), 'Duplicate or invalid policy placement');
    const linear = spec => features.map(move => ({ point: [...move.point], score: scoreFeatures(move.features, spec) }))
      .sort((a, b) => b.score - a.score || order(a, b));
    const inference = gnn.evaluate(engine), gnnRanking = [...inference.priors]
      .sort((a, b) => b.prior - a.prior || order(a, b));
    check(gnnRanking.length === legal.length && new Set(gnnRanking.map(row => key(row.point))).size === legal.length
      && gnnRanking.every(row => Number.isFinite(row.prior) && legal.includes(engine._keyToIdx.get(key(row.point)))),
    'GNN proposal ranking must cover the same full legal placement set');
    const mediumRanking = linear(medium), simpleRanking = linear(simple);
    const minimax = new runtime.MultiplayerMinimaxAI({ depth: Math.min(engine.playerCount + 1, 6),
      timeMs: Infinity, nodeBudget: minimaxNodes, pruning: true, allowPass: true });
    // topN only slices the final completed ranking in the frozen search source.
    // Requesting all results neither repeats nor expands the configured search.
    const minimaxRanking = minimax.getTopMoves(engine, actor, Infinity);
    const rankedSources = [{ origin: 'gnn-v4-placement-argmax', ranking: gnnRanking },
      { origin: 'medium-linear', ranking: mediumRanking }, { origin: 'simple300-linear', ranking: simpleRanking },
      { origin: `paranoid-minimax-${minimaxNodes}`, ranking: minimaxRanking, minimax: true }];
    const suggestions = rankedSources.map(({ origin, ranking, minimax: searched }) => ({ origin,
      point: ranking[0]?.point ?? null, selectionKind: 'first-choice', resultRank: 1,
      placementRank: ranking[0]?.point === null ? null : ranking.length ? 1 : null,
      ...(searched ? { scoreBound: ranking[0]?.scoreBound ?? null, completedDepth: minimax.lastSearch.completedDepth } : {}) }));
    const secondaryAvailability = [];
    for (const { origin, ranking, minimax: searched } of rankedSources) {
      const placements = ranking.map((row, index) => ({ ...row, resultRank: index + 1 })).filter(row => row.point !== null);
      const second = placements[1];
      secondaryAvailability.push({ origin, available: Boolean(second), reason: second ? null
        : legal.length < 2 ? 'fewer-than-two-legal-placements' : 'completed-ranking-has-no-second-placement' });
      if (second) suggestions.push({ origin: `${origin}-placement-rank2`, point: [...second.point],
        selectionKind: 'additional-placement', placementRank: 2, resultRank: second.resultRank,
        ...(searched ? { scoreBound: second.scoreBound ?? null, completedDepth: minimax.lastSearch.completedDepth } : {}) });
    }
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
    check(candidates.length <= PROPOSAL_STRATEGY.maxCandidates, 'Expanded proposal exceeds its frozen candidate bound');
    return { schema: 'lifeline-fixed-candidate-proposals-v3', teacherIdentity: identity, leafContractIdentity, sourceIdentity, actor,
      proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity, secondaryAvailability,
      validPositions: engine.validPositions.map(point => [...point]), legal: [...legal].sort((a, b) => a - b),
      candidates, suggestions, elapsedMs: performance.now() - started, minimax: minimax.lastSearch,
      limits: 'At most eight deduplicated proposals; original four first choices plus second placement rankings. Minimax rank2 can be an upper bound, not an exact second-best value or full-root optimum.' };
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
      check(resume.schema === 'lifeline-fixed-teacher-cell-progress-v3' && resume.teacherIdentity === identity
        && resume.sourceIdentity === sourceIdentity && resume.leafContractIdentity === leafContractIdentity
        && resume.cellIdentity === cellIdentity && Array.isArray(resume.actions) && resume.actions.length <= horizon + 1,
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
    const checkpoint = () => ({ schema: 'lifeline-fixed-teacher-cell-progress-v3', cellIdentity, teacherIdentity: identity, leafContractIdentity,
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
    await beforeStep?.(); timed();
    const alive = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));
    let score, margin, areas = null, terminalShares = null, heuristicStrengths = null, scoreKind, marginKind;
    if (engine.gameOver) {
      // Natural terminals retain exact native scoring. A timeout is incomplete,
      // never a heuristic terminal or a substituted medium label.
      const index = engine._keyToIdx, original = index.get, descriptor = Object.getOwnPropertyDescriptor(index, 'get');
      let lookups = 0;
      index.get = function(point) { if ((++lookups & 63) === 0) timed(); return original.call(this, point); };
      try { runtime.GameEngine.prototype._updateTerritories.call(engine); timed(); }
      finally { if (descriptor) Object.defineProperty(index, 'get', descriptor); else delete index.get; }
      areas = Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));
      const maximum = Math.max(...alive.map(p => areas[p])), winners = alive.filter(p => areas[p] === maximum);
      terminalShares = Object.fromEntries(engine.activePlayers.map(p => [p, winners.includes(p) ? 1 / winners.length : 0]));
      score = terminalShares[actor];
      margin = (areas[actor] - Math.max(0, ...alive.filter(p => p !== actor).map(p => areas[p]))) / engine.validPositions.length;
      scoreKind = 'native-terminal-share'; marginKind = 'native-area-gap';
    } else {
      // Same node/coverage/reach weighting as the existing multiplayer minimax,
      // scaled by 43 to place strength on the board-point scale. This is an
      // explicit heuristic preference, not native territory or a win estimate.
      const evaluated = evaluateNonterminalTeacher(runtime.multiplayerMetrics(engine), actor, alive, engine.validPositions.length,
        { nodeWeight, coverageWeight, reachWeight, valueTemperature });
      score = evaluated.heuristicValue; margin = evaluated.heuristicMargin; heuristicStrengths = evaluated.heuristicStrengths;
      scoreKind = 'heuristic-nonterminal'; marginKind = 'heuristic-strength-gap';
    }
    check(Number.isFinite(score) && score >= 0 && score <= 1 && Number.isFinite(margin), 'Nonfinite teacher leaf');
    timed();
    return { ...checkpoint(), schema: 'lifeline-fixed-teacher-cell-v3', complete: true, score, margin, scoreKind, marginKind,
      areas, terminalShares, heuristicStrengths, heuristicValue: engine.gameOver ? null : score,
      heuristicMargin: engine.gameOver ? null : margin, nativeAreaMargin: engine.gameOver ? margin : null,
      terminal: engine.gameOver, continuedPlies: actions.length - 1 };

  }

  function assemble(proposal, cells, { horizons = [12], responses = ['medium', 'simple'], temperature = 0.12 } = {}) {
    check(proposal.schema === 'lifeline-fixed-candidate-proposals-v3' && proposal.leafContractIdentity === leafContractIdentity
      && proposal.proposalStrategyIdentity === proposalStrategyIdentity && hash(proposal.proposalStrategy) === proposalStrategyIdentity
      && proposal.teacherIdentity === identity && Number.isFinite(temperature) && temperature > 0, 'Label teacher mismatch');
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
        check(cell.schema === 'lifeline-fixed-teacher-cell-v3' && cell.leafContractIdentity === leafContractIdentity
          && cell.complete === true && (cell.terminal || cell.continuedPlies === horizon), 'Unfinished comparison cell');
        check(cell.teacherIdentity === identity && cell.sourceIdentity === proposal.sourceIdentity, 'Mismatched comparison cell source or teacher');
        check(cell.cellIdentity === hash({ teacher: identity, sourceIdentity: proposal.sourceIdentity, point: candidate.point, response, horizon }),
          'Mismatched comparison cell identity');
        check(Number.isFinite(cell.score) && cell.score >= 0 && cell.score <= 1 && Number.isFinite(cell.margin), 'Invalid comparison score');
        validateLeafContract(cell, proposal, runtime, { nodeWeight, coverageWeight, reachWeight, valueTemperature });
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
    return { schema: 'lifeline-fixed-candidate-label-v3', teacherIdentity: identity, leafContractIdentity, sourceIdentity: proposal.sourceIdentity,
      proposalStrategyIdentity,
      scoreContract: 'Mean cell preference: explicit nonterminal heuristic or exact natural-terminal share; not a calibrated win probability.',
      complete: true, eligible, ineligibleReason: selectedPass ? 'teacher-selected-pass' : placements.length < 2 ? 'fewer-than-two-placements' : null,
      selectedPass, selectedPoint: ranked[0]?.point ?? null, ranked, horizons, responses, temperature,
      legal: proposal.legal, comparisonIndices, comparisonMask,
      conditionalTarget: eligible ? placements.map((move, i) => ({ actionIndex: move.actionIndex, probability: exp[i] / sum })) : null,
      comparisonCoverage: comparisonIndices.length / Math.max(1, proposal.legal.length),
      lossContract: 'Conditional softmax/CE over comparisonIndices only. Uncompared legal actions are unlabelled, never negative targets.' };
  }
  return { identity, leafContractIdentity, leafEvaluationContract: LEAF_EVALUATION_CONTRACT,
    proposalStrategy: PROPOSAL_STRATEGY, proposalStrategyIdentity, propose, evaluateCell, assemble };
}
