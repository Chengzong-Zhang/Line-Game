// Isolated offline adapter. Importing this module performs no game or model work.
// Persistence, source freezing, leases, wall budgets and recovery belong to the caller.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { evaluateNonterminalTeacher } from '../multiplayer-heuristic-value-v2.mjs';

export const hashValue = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clone = value => structuredClone(value);
const key = point => point === null ? 'PASS' : point.join(',');
const pointOrder = (a, b) => a.point[1] - b.point[1] || a.point[0] - b.point[0];
const CHECKPOINT_SCHEMA = 'lifeline-v3-calibration-checkpoint-v1';
const ROLES = Object.freeze(['medium-linear', 'simple300-linear']);
const SETTINGS = Object.freeze({ nodeWeight: 15 / 43, coverageWeight: 8 / 43,
  reachWeight: 20 / 43, valueTemperature: 0.12 });
export const CALIBRATION_CONTRACT = Object.freeze({
  schema: 'lifeline-v3-teacher-calibration-contract-v1', rulesVersion: 'territory-v3',
  players: Object.freeze([3, 4, 5, 6]), gridSize: 5,
  root: 'Canonical default starts; exactly 4 * playerCount explicit current-full-Medium decisions/submissions, including a policy-selected PASS. Native automatic skips are not extra decisions. Terminal at or before the target is a missing root; no replacement.',
  rootMedium: 'Current createMediumRuntime: three-player-search-v4-round12 at size 5; hex-player-policy-v1 for 4-6 players. Preserve product parameters. This is distinct from the linear continuation response.',
  proposal: 'Persist full-Medium first choice, then one 1200-visit MultiplayerSearch.MultiplayerMinimaxAI ranking; depth=min(players+1,6), timeMs=Infinity, pruning=true, allowPass=true, exactScores=false, no weights/prior. Choose the first distinct ranked action including PASS. Retain original rank/bound/completedDepth; never claim exact second-best.',
  nodeBudget: '1200 recursive visit nodes; root enumeration, probes and native terminal scoring are not bounded by this counter. Caller must enforce an independent absolute wall limit.',
  continuation: 'Forced candidate action, then root actor always medium-linear; opponents medium-linear or simple300-linear. Placement-only argmax, descending score then y/x. PASS only when no legal placement. No forced resignation/pass to obtain a terminal.',
  horizons: Object.freeze([12, 24]), horizonUnit: 'Explicit response actions after the forced candidate action; native automatic skips are not extra plies.',
  heuristic: 'Unchanged evaluateNonterminalTeacher over multiplayerMetrics; explicitly uncalibrated preference and weighted-strength margin, not native area or win probability.',
  terminal: 'Natural native V3 gameOver only; getWinner cross-check against areas and tied surviving winners; equal winner shares; (actor area - max surviving other area) / valid board points.',
  earlyTerminal: 'Fill missing requested horizons with typed terminal identity observations, never nonterminal predictions.',
  interruption: 'Return one complete atomic checkpoint at a time. Resume from durable state and action hash chain without selecting or committing completed actions again. Incomplete atomic policy/search work has no result and may only be retried under the caller frozen total budget.',
  interpretation: 'Development calibration only; no teacher qualification, fitting, product integration or strength/latency claim.',
});

function finitePolicy(spec) {
  assert(Array.isArray(spec?.weights) && spec.weights.length === 16 && spec.weights.every(Number.isFinite));
  assert(Number.isFinite(spec.temperature ?? 1) && (spec.temperature ?? 1) > 0);
}
// Current Medium has fixed-work searches; clock fields are diagnostics only.
// The caller records operation wall costs separately. No time-based choice is removed.
function decisionMetadata(value) {
  if (Array.isArray(value)) return value.map(decisionMetadata);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([name]) => name !== 'elapsedMs').map(([name, item]) => [name, decisionMetadata(item)]));
  return value;
}
function seal(body) { return { ...body, integrity: hashValue(body) }; }

export function createV3CalibrationCore({ runtime, mediumProvider, simpleSpec, bindingIdentity } = {}) {
  for (const name of ['GameEngine', 'serializeEngineState', 'deserializeEngineEdges',
    'fastPolicyCandidates', 'multiplayerMetrics', 'MultiplayerMinimaxAI']) assert.equal(typeof runtime?.[name], 'function', name);
  assert.equal(typeof mediumProvider, 'function');
  assert.match(bindingIdentity ?? '', /^[a-f0-9]{64}$/);
  finitePolicy(simpleSpec); assert.equal(simpleSpec.id, 'multiplayer-easy-v1');
  const simple = clone(simpleSpec), simpleIdentity = hashValue(simple);
  const identity = hashValue({ contract: CALIBRATION_CONTRACT, bindingIdentity, simpleIdentity });
  const nativeMethods = ['getLegalMoves', '_hasValidMoves', '_evaluateMove', 'playMove', 'skipTurn',
    '_checkAndAutoSkip', '_updateTerritories', 'getSnapshot', 'getWinner', '_captureReplayState', '_restoreReplayState'];
  function native(engine) {
    assert.equal(Object.getPrototypeOf(engine), runtime.GameEngine.prototype);
    for (const name of nativeMethods) assert.equal(engine[name], runtime.GameEngine.prototype[name], `Changed live native method: ${name}`);
    assert.equal(engine.rulesVersion, 'territory-v3'); assert.equal(engine.gridSize, 5);
    assert(CALIBRATION_CONTRACT.players.includes(engine.playerCount));
    assert.equal(engine.boardShape, engine.playerCount === 3 ? 'triangle' : 'hexagon');
    assert.equal(engine.hasCustomInitialPositions, false); assert.equal(engine.resignedPlayers.size, 0);
    assert.equal(engine._isReplayingBatch, false); assert.equal(engine.deferTerritoryUpdates, true);
    assert(!engine._moveProbeUndo);
  }
  function capture(engine) {
    native(engine);
    const replay = engine._captureReplayState();
    return { state: runtime.serializeEngineState(engine), territoryCache: {
      territoryStateRevision: replay.territoryStateRevision, territoryCacheRevision: replay.territoryCacheRevision,
      cachedTerritories: clone(replay.cachedTerritories),
    }, snapshotLegalCache: clone(engine._snapshotLegalCache ?? null) };
  }
  function restoreEngine(saved) {
    const s = saved.state;
    assert.equal(s.rulesVersion, 'territory-v3'); assert.equal(s.gridSize, 5);
    assert(!Object.hasOwn(s, 'initialPositions'), 'Only canonical default starting points are allowed');
    const engine = new runtime.GameEngine({ playerCount: s.playerCount, gridSize: 5,
      rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
    assert.deepEqual(engine.activePlayers, s.activePlayers); assert.equal(engine.startPlayer, s.startPlayer);
    engine._restoreReplayState({ ...s, grid: new Map(s.gridEntries),
      edges: runtime.deserializeEngineEdges(s, engine.activePlayers), historyHashes: new Set(s.historyHashes),
      resignedPlayers: new Set(s.resignedPlayers), ...clone(saved.territoryCache) });
    if (saved.snapshotLegalCache !== null) engine._snapshotLegalCache = clone(saved.snapshotLegalCache);
    else delete engine._snapshotLegalCache;
    native(engine); assert.deepEqual(capture(engine), saved, 'Saved native state/cache restore mismatch');
    return engine;
  }
  function validateCheckpoint(checkpoint) {
    const { integrity, ...body } = checkpoint ?? {};
    assert.equal(integrity, hashValue(body), 'Checkpoint integrity mismatch');
    assert.equal(body.schema, CHECKPOINT_SCHEMA); assert.equal(body.coreIdentity, identity);
    assert.equal(body.bindingIdentity, bindingIdentity);
    assert(['root', 'proposal', 'unit'].includes(body.kind));
    assert(Number.isInteger(body.sequence) && body.sequence >= 0);
    assert.equal(body.stateSha256, hashValue(body.engine.state));
    assert.equal(body.engine.state.rulesVersion, 'territory-v3'); assert.equal(body.engine.state.gridSize, 5);
    assert(CALIBRATION_CONTRACT.players.includes(body.engine.state.playerCount));
    assert(Array.isArray(body.actions));
    assert.equal(body.medium.identity, hashValue({ modelInfo: body.medium.modelInfo, policySpec: body.medium.policySpec }));
    finitePolicy(body.medium.policySpec);
    assert.equal(body.medium.modelInfo.id, body.engine.state.playerCount === 3 ? 'three-player-search-v4-round12' : 'hex-player-policy-v1');
    let before = body.initialStateSha256;
    const counts = Object.fromEntries(body.engine.state.activePlayers.map(player => [player, 0]));
    for (const [index, action] of body.actions.entries()) {
      assert.equal(action.ordinal, index + 1); assert.equal(action.preStateSha256, before);
      assert(Object.hasOwn(counts, action.actor)); counts[action.actor]++;
      assert(action.point === null || Array.isArray(action.point) && action.point.length === 2 && action.point.every(Number.isInteger));
      assert.equal(action.native.positionRevisionAfter, action.native.positionRevisionBefore + 1);
      assert.equal(action.native.turnCountAfter, action.native.turnCountBefore + Number(action.point !== null));
      assert(Number.isInteger(action.native.automaticSkips) && action.native.automaticSkips >= 0);
      before = action.postStateSha256;
    }
    assert.equal(before, body.stateSha256); assert.deepEqual(counts, body.decisionCounts);
    if (body.kind !== 'proposal') assert.equal(body.sequence, body.actions.length);
    if (body.kind === 'root') {
      assert.equal(body.targetDecisions, body.engine.state.playerCount * 4);
      assert(body.actions.length <= body.targetDecisions);
      assert(['GENERATING', 'ROOT_READY', 'MISSING_TERMINAL_ROOT'].includes(body.phase));
      assert.equal(body.phase === 'MISSING_TERMINAL_ROOT', body.engine.state.gameOver);
      if (body.phase === 'ROOT_READY') assert.equal(body.actions.length, body.targetDecisions);
      if (body.phase === 'GENERATING') assert(body.actions.length < body.targetDecisions);
      assert.equal(body.simpleIdentity, simpleIdentity);
      assert.equal(body.rootOutcome !== null, body.phase === 'MISSING_TERMINAL_ROOT');
    } else if (body.kind === 'proposal') {
      assert(['MEDIUM_PENDING', 'MINIMAX_PENDING', 'READY', 'NO_CONTRAST', 'NO_COMPLETED_RANKING'].includes(body.phase));
      assert.equal(body.engine.state.gameOver, false); assert.equal(body.actions.length, 0);
      assert.equal(body.rootStateSha256, body.stateSha256);
      assert.equal(body.sequence, body.phase === 'MEDIUM_PENDING' ? 0 : body.phase === 'MINIMAX_PENDING' ? 1 : 2);
      assert.equal(body.baseline !== null, body.phase !== 'MEDIUM_PENDING');
      assert.equal(body.ranking !== null, body.sequence === 2);
      assert.equal(body.minimax !== null, body.sequence === 2);
      assert.equal(body.contrast !== null, body.phase === 'READY');
    } else {
      assert(ROLES.includes(body.response)); assert(['medium', 'minimax-distinct'].includes(body.candidateId));
      assert(['CONTINUING', 'NATURAL_TERMINAL', 'CENSORED'].includes(body.phase));
      assert.equal(body.continuedPlies, Math.max(0, body.actions.length - 1));
      assert.equal(body.phase === 'NATURAL_TERMINAL', body.engine.state.gameOver);
      assert.equal(body.outcome !== null, body.phase === 'NATURAL_TERMINAL');
      if (body.actions.length) assert.equal(key(body.actions[0].point), key(body.candidate.point));
      assert.equal(body.simpleIdentity, simpleIdentity);
      for (const horizon of CALIBRATION_CONTRACT.horizons) {
        const row = body.observations[horizon];
        if (body.continuedPlies >= horizon || body.phase === 'NATURAL_TERMINAL') assert(row, 'Completed horizon observation missing');
        if (row) {
          assert.equal(row.requestedHorizon, horizon);
          assert(Number.isInteger(row.observedResponsePlies) && row.observedResponsePlies >= 0 && row.observedResponsePlies <= horizon);
          assert.equal(row.predictive, row.kind === 'heuristic-nonterminal');
          if (row.predictive) { assert.equal(row.observedResponsePlies, horizon); assert.equal(row.outcome, null); }
          else { assert.equal(row.kind, 'terminal-identity'); assert.equal(row.heuristic, null); assert(row.outcome); }
        }
      }
    }
    return clone(body);
  }
  const attachEngine = (body, engine) => {
    body.engine = capture(engine); body.stateSha256 = hashValue(body.engine.state); return body;
  };
  function base(kind, engine) {
    const saved = capture(engine), stateSha256 = hashValue(saved.state);
    return { schema: CHECKPOINT_SCHEMA, kind, coreIdentity: identity, bindingIdentity, sequence: 0,
      engine: saved, stateSha256, initialStateSha256: stateSha256, actions: [],
      decisionCounts: Object.fromEntries(engine.activePlayers.map(player => [player, 0])) };
  }
  async function medium(engine, expected = null) {
    const before = hashValue(capture(engine)), loaded = await mediumProvider(engine);
    assert(loaded?.ai?.getTopMoves); finitePolicy(loaded.policySpec);
    const modelInfo = clone(loaded.modelInfo), policySpec = clone(loaded.policySpec);
    assert.equal(modelInfo.id, engine.playerCount === 3 ? 'three-player-search-v4-round12' : 'hex-player-policy-v1');
    const description = { modelInfo, policySpec }, described = { ...description, identity: hashValue(description) };
    if (expected) assert.deepEqual(described, expected, 'Frozen Medium identity changed');
    assert.equal(hashValue(capture(engine)), before, 'Medium loading changed native state');
    return { ai: loaded.ai, description: described };
  }
  function assertAction(engine, point, placementOnly) {
    if (point === null) {
      if (placementOnly) assert.equal(engine.getLegalMoves().length, 0, 'Linear/current Medium PASS requires no legal placement');
    } else assert(engine._evaluateMove(point).legal, 'Proposed action is not natively legal');
  }
  async function fullMediumChoice(engine, expected) {
    const loaded = await medium(engine, expected), before = hashValue(capture(engine));
    const rows = loaded.ai.getTopMoves(engine, engine.currentPlayer, 1);
    assert(Array.isArray(rows)); const chosen = rows.length ? rows[0].point : null;
    assert(chosen === null || Array.isArray(chosen)); assertAction(engine, chosen, true);
    assert.equal(hashValue(capture(engine)), before, 'Current Medium choice mutated native source');
    return { point: clone(chosen), role: 'current-full-medium',
      modelIdentity: loaded.description.identity, selected: decisionMetadata(rows[0] ?? null),
      metadata: decisionMetadata(loaded.ai.lastSearch ?? null) };
  }
  function linearChoice(engine, spec, role) {
    const before = hashValue(capture(engine));
    const rows = runtime.fastPolicyCandidates(engine, engine.currentPlayer).map(move => ({
      point: clone(move.point), score: move.features.reduce((sum, x, i) => sum + x * spec.weights[i], 0) / (spec.temperature ?? 1),
    })).sort((a, b) => b.score - a.score || pointOrder(a, b));
    assert(rows.every(row => Number.isFinite(row.score)));
    const point = rows[0]?.point ?? null; assertAction(engine, point, true);
    assert.equal(hashValue(capture(engine)), before, 'Linear response mutated native source');
    return { point, role, modelIdentity: hashValue(spec), selected: clone(rows[0] ?? null),
      metadata: { algorithm: 'full-legal-linear-placement-argmax', legalCandidates: rows.length } };
  }
  function commit(body, engine, choice) {
    native(engine); assert(!engine.gameOver);
    const before = runtime.serializeEngineState(engine), preStateSha256 = hashValue(before);
    assert.equal(preStateSha256, body.stateSha256);
    const result = choice.point === null ? engine.skipTurn() : engine.playMove(choice.point);
    assert(result.success && result.snapshot, 'Native nonbatch commit failed'); native(engine);
    const after = runtime.serializeEngineState(engine), automaticSkips = after.consecutiveSkips
      - (choice.point === null ? before.consecutiveSkips + 1 : 0);
    assert(Number.isInteger(automaticSkips) && automaticSkips >= 0);
    body.actions.push({ ordinal: body.actions.length + 1, actor: before.currentPlayer,
      point: clone(choice.point), role: choice.role, modelIdentity: choice.modelIdentity ?? null,
      selected: clone(choice.selected ?? null), metadata: clone(choice.metadata ?? null), preStateSha256,
      postStateSha256: hashValue(after), native: { turnCountBefore: before.turnCount, turnCountAfter: after.turnCount,
        positionRevisionBefore: before.positionRevision, positionRevisionAfter: after.positionRevision,
        automaticSkips, currentPlayerAfter: after.currentPlayer, gameOver: after.gameOver } });
    body.decisionCounts[before.currentPlayer]++; body.sequence++;
    attachEngine(body, engine);
  }
  function terminalOutcome(engine, actor) {
    native(engine); assert(engine.gameOver, 'A nonterminal/censored prefix has no native outcome');
    const nativeWinner = engine.getWinner(); assert(!engine.hasPendingTerritoryUpdate());
    const alive = engine.activePlayers.filter(player => !engine.resignedPlayers.has(player));
    const areas = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
    assert(Object.values(areas).every(value => Number.isInteger(value) && value >= 0 && value <= engine.validPositions.length));
    const best = Math.max(...alive.map(player => areas[player])), winners = alive.filter(player => areas[player] === best);
    assert.equal(nativeWinner, winners.length === 1 ? winners[0] : 'DRAW');
    const shares = Object.fromEntries(engine.activePlayers.map(player => [player, winners.includes(player) ? 1 / winners.length : 0]));
    return { scoreKind: 'native-terminal-share-v3', marginKind: 'native-area-gap-v3', nativeWinner, winners, areas, shares,
      actor, actorShare: shares[actor], normalizedAreaGap: (areas[actor] - Math.max(0, ...alive.filter(player => player !== actor).map(player => areas[player]))) / engine.validPositions.length,
      boardPointCount: engine.validPositions.length, territoryStateRevision: engine._territoryStateRevision,
      territoryCacheRevision: engine._territoryCacheRevision };
  }
  function observe(engine, actor, requestedHorizon, observedResponsePlies) {
    assert(CALIBRATION_CONTRACT.horizons.includes(requestedHorizon));
    const stateSha256 = hashValue(runtime.serializeEngineState(engine));
    if (engine.gameOver) {
      assert(observedResponsePlies <= requestedHorizon, 'Never backfill a past horizon with a later terminal');
      const outcome = terminalOutcome(engine, actor);
      return { requestedHorizon, observedResponsePlies, stateSha256, kind: 'terminal-identity', predictive: false,
        scoreKind: outcome.scoreKind, marginKind: outcome.marginKind, score: outcome.actorShare,
        margin: outcome.normalizedAreaGap, heuristic: null, outcome };
    }
    assert.equal(observedResponsePlies, requestedHorizon);
    const metrics = runtime.multiplayerMetrics(engine), alive = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));
    const heuristic = evaluateNonterminalTeacher(metrics, actor, alive, engine.validPositions.length, SETTINGS);
    return { requestedHorizon, observedResponsePlies, stateSha256, kind: 'heuristic-nonterminal', predictive: true,
      scoreKind: 'heuristic-nonterminal', marginKind: 'heuristic-strength-gap', score: heuristic.heuristicValue,
      margin: heuristic.heuristicMargin, heuristic: { ...heuristic, metrics, settings: { ...SETTINGS } }, outcome: null };
  }
  async function createRoot(players) {
    assert(CALIBRATION_CONTRACT.players.includes(players));
    const engine = new runtime.GameEngine({ playerCount: players, gridSize: 5, rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
    const loaded = await medium(engine);
    return seal({ ...base('root', engine), phase: 'GENERATING', targetDecisions: players * 4,
      medium: loaded.description, simpleIdentity, rootOutcome: null });
  }
  async function stepRoot(checkpoint) {
    const body = validateCheckpoint(checkpoint); assert.equal(body.kind, 'root'); assert.equal(body.phase, 'GENERATING');
    const engine = restoreEngine(body.engine), choice = await fullMediumChoice(engine, body.medium);
    commit(body, engine, choice);
    if (engine.gameOver) {
      body.phase = 'MISSING_TERMINAL_ROOT'; body.rootOutcome = terminalOutcome(engine, engine.startPlayer);
    } else if (body.actions.length === body.targetDecisions) body.phase = 'ROOT_READY';
    attachEngine(body, engine); return seal(body);
  }
  function createProposal(rootCheckpoint) {
    const root = validateCheckpoint(rootCheckpoint); assert.equal(root.kind, 'root'); assert.equal(root.phase, 'ROOT_READY');
    const engine = restoreEngine(root.engine);
    return seal({ ...base('proposal', engine), phase: 'MEDIUM_PENDING', rootIdentity: rootCheckpoint.integrity,
      rootStateSha256: root.stateSha256, actor: engine.currentPlayer, medium: clone(root.medium),
      baseline: null, minimax: null, ranking: null, contrast: null });
  }
  async function stepProposal(checkpoint) {
    const body = validateCheckpoint(checkpoint); assert.equal(body.kind, 'proposal');
    assert(['MEDIUM_PENDING', 'MINIMAX_PENDING'].includes(body.phase));
    const engine = restoreEngine(body.engine), before = hashValue(capture(engine));
    if (body.phase === 'MEDIUM_PENDING') {
      body.baseline = await fullMediumChoice(engine, body.medium); body.phase = 'MINIMAX_PENDING';
    } else {
      const ai = new runtime.MultiplayerMinimaxAI({ depth: Math.min(engine.playerCount + 1, 6), timeMs: Infinity,
        nodeBudget: 1200, pruning: true, allowPass: true, exactScores: false, weights: null, rootPrior: null, priorWeight: 0 });
      const ranking = ai.getTopMoves(engine, body.actor, Infinity);
      assert(Array.isArray(ranking)); assert(ranking.every(row => Number.isFinite(row.score)));
      body.minimax = { ...decisionMetadata(ai.lastSearch), configuredNodeBudget: 1200,
        configuredDepth: Math.min(engine.playerCount + 1, 6), timeLimit: 'Infinity-with-external-wall-supervision' };
      assert(Number.isInteger(body.minimax.nodes) && body.minimax.nodes <= 1200);
      body.ranking = ranking.map((row, i) => ({ ...decisionMetadata(row), resultRank: i + 1 }));
      if (body.minimax.completedDepth < 1) body.phase = 'NO_COMPLETED_RANKING';
      else {
        const legal = [...engine.getLegalMoves().map(move => key(move.point)), 'PASS'].sort();
        assert.deepEqual(body.ranking.map(row => key(row.point)).sort(), legal, 'Completed ranking must cover the native full legal action set');
        body.contrast = clone(body.ranking.find(row => key(row.point) !== key(body.baseline.point)) ?? null);
        body.phase = body.contrast ? 'READY' : 'NO_CONTRAST';
      }
    }
    assert.equal(hashValue(capture(engine)), before, 'Proposal work mutated native source');
    body.sequence++; return seal(body);
  }
  function createUnit(rootCheckpoint, proposalCheckpoint, candidateId, response) {
    const root = validateCheckpoint(rootCheckpoint), proposal = validateCheckpoint(proposalCheckpoint);
    assert.equal(root.kind, 'root'); assert.equal(root.phase, 'ROOT_READY');
    assert.equal(proposal.kind, 'proposal'); assert.equal(proposal.phase, 'READY');
    assert.equal(proposal.rootIdentity, rootCheckpoint.integrity); assert.equal(proposal.rootStateSha256, root.stateSha256);
    assert(['medium', 'minimax-distinct'].includes(candidateId)); assert(ROLES.includes(response));
    const candidate = candidateId === 'medium' ? proposal.baseline : proposal.contrast;
    const engine = restoreEngine(root.engine);
    return seal({ ...base('unit', engine), phase: 'CONTINUING', rootIdentity: rootCheckpoint.integrity,
      proposalIdentity: proposalCheckpoint.integrity, actor: proposal.actor, medium: clone(root.medium), simpleIdentity,
      candidateId, candidate: clone(candidate), response, continuedPlies: 0, observations: {}, outcome: null, censorReason: null });
  }
  async function stepUnit(checkpoint) {
    const body = validateCheckpoint(checkpoint); assert.equal(body.kind, 'unit'); assert.equal(body.phase, 'CONTINUING');
    assert(body.continuedPlies < 256, 'Caller must censor at the frozen 256-response-ply maximum');
    const engine = restoreEngine(body.engine);
    const choice = !body.actions.length ? { point: body.candidate.point, role: 'forced-candidate',
      modelIdentity: body.proposalIdentity, selected: body.candidate, metadata: null }
      : engine.currentPlayer === body.actor || body.response === 'medium-linear'
        ? linearChoice(engine, body.medium.policySpec, 'medium-linear') : linearChoice(engine, simple, 'simple300-linear');
    assertAction(engine, choice.point, false); commit(body, engine, choice);
    body.continuedPlies = body.actions.length - 1;
    for (const horizon of CALIBRATION_CONTRACT.horizons) if (!body.observations[horizon]
      && (body.continuedPlies === horizon || engine.gameOver)) body.observations[horizon] = observe(engine, body.actor, horizon, body.continuedPlies);
    if (engine.gameOver) { body.phase = 'NATURAL_TERMINAL'; body.outcome = terminalOutcome(engine, body.actor); }
    attachEngine(body, engine); return seal(body);
  }
  function censorUnit(checkpoint, reason) {
    const body = validateCheckpoint(checkpoint); assert.equal(body.kind, 'unit'); assert.equal(body.phase, 'CONTINUING');
    assert(typeof reason === 'string' && reason.length > 0); body.phase = 'CENSORED'; body.censorReason = reason;
    assert.equal(body.outcome, null); return seal(body);
  }
  return Object.freeze({ identity, bindingIdentity, simpleIdentity, createRoot, stepRoot, createProposal,
    stepProposal, createUnit, stepUnit, censorUnit, validateCheckpoint, restoreEngine, observe });
}
