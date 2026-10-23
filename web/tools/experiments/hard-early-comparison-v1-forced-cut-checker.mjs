// Preparation-only helper. Imports no game module and has no top-level run.
// The future admitted runner must bind the exact fixture/policy/module bytes
// and supply each side's real native closure. This is not a suite or admission.
import assert from 'node:assert/strict';

const players = ['BLACK', 'WHITE', 'PURPLE'];
const stateIds = ['source', 'afterG', 'afterD', 'afterDW', 'afterDWP',
  'terminalD', 'afterPass', 'terminalG', 'terminalPass'];
const rootPoints = { D: [1, 2], G: [3, 1], PASS: null };
const nativeMethods = ['playMove', 'skipTurn', 'getLegalMoves', '_evaluateMove',
  '_hasValidMoves', '_checkAndAutoSkip', '_computeStateHash', '_getNextPlayer',
  '_updateTerritories', 'getWinner'];
const key = point => point === null ? 'PASS' : point.join(',');
const sorted = values => [...values].sort();
const pointOrder = (a, b) => a[0] - b[0] || a[1] - b[1];
const points = values => values.map(point => [...point]).sort(pointOrder);
const fraction = value => value.numerator / value.denominator;
const close = (actual, expected) => assert(Number.isFinite(actual)
  && Number.isFinite(expected) && Math.abs(actual - expected) <= 1e-12,
  `Expected ${expected}, got ${actual}`);

function checkJsonEvidence(value, path = '$') {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') { assert(Number.isFinite(value), `${path}: unencoded nonfinite number`); return; }
  assert.equal(typeof value, 'object', `${path}: undefined or unsupported evidence value`);
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      assert(Object.hasOwn(value, index), `${path}/${index}: array hole`);
      checkJsonEvidence(value[index], `${path}/${index}`);
    }
  } else {
    assert.equal(Object.getPrototypeOf(value), Object.prototype, `${path}: plain JSON object required`);
    assert.deepEqual(Reflect.ownKeys(value), Object.keys(value), `${path}: hidden or symbol evidence field`);
    for (const [field, child] of Object.entries(value)) checkJsonEvidence(child, `${path}/${field}`);
  }
}

function packetForReceipt(packet) {
  const copy = structuredClone(packet), encodings = [];
  for (let index = 0; index < copy.ranked.length; index++) {
    const move = copy.ranked[index];
    if (move.point !== null) continue;
    assert.equal(move.baseScore, -Infinity, 'Only the known PASS baseScore is encoded');
    move.baseScore = '-Infinity';
    encodings.push({ jsonPointer: `/publishedPacket/ranked/${index}/baseScore`,
      originalNumber: '-Infinity', encodedAs: 'string' });
  }
  assert.equal(encodings.length, 1);
  return { packet: copy, encodings };
}

function checkClosure(rt) {
  for (const name of ['GameEngine', 'saveState', 'restoreState', 'multiplayerMetrics',
    'createHardRuntimeV2', 'HardDeadlineFallbackV2'])
    assert.equal(typeof rt?.[name], 'function', `Actual bound ${name} required`);
  assert.equal(typeof rt.protocol?.serializeEngineState, 'function', 'Bound AIStateProtocol required');
}

function checkDocument(document) {
  assert.equal(document.schema, 'lifeline-hard-early-comparison-tactical-forced-cut-draft-v1');
  assert.equal(document.scenarioId, 'synthetic-size6-p3-remote-seat-forced-cut');
  assert.equal(document.naturalReachability, 'NOT_CLAIMED');
  assert.equal(document.h0Analysis.greedyFailureCounterexample, false);
  assert.deepEqual(sorted(Object.keys(document.states)), sorted(stateIds));
  const c = document.configuration, r = document.runtimePolicyContract;
  assert.equal(c.gridSize, 6); assert.equal(c.playerCount, 3);
  assert.equal(c.boardShape, 'triangle'); assert.equal(c.rulesVersion, 'territory-v3');
  assert.equal(c.boardPointCount, 21); assert.deepEqual(c.activePlayers, players);
  assert.equal(c.startPlayer, 'BLACK'); assert.deepEqual(c.resignedPlayers, []);
  assert.equal(c.emptyAtAllUnlistedValidPositions, true); assert.equal(c.isReplayingBatch, false);
  assert.deepEqual(c.initialPositions, { BLACK: [0, 0], WHITE: [0, 5], PURPLE: [5, 0] });
  assert.deepEqual(c.stateEnum, { EMPTY: 0, BLACK_NODE: 1, BLACK_LINE: 2,
    WHITE_NODE: 3, WHITE_LINE: 4, PURPLE_NODE: 5, PURPLE_LINE: 6 });
  assert.deepEqual(c.cache, { territoryStateRevision: 0, territoryCacheRevision: -1, inheritScores: false });
  assert.equal(r.defaultSize6Policy, 'three-player-policy-v1');
  assert.equal(r.fallbackKind, 'interruptible-original-linear');
  assert.equal(r.timeMs, 650); assert.equal(r.topN, 5); assert.equal(r.responsePolicies, 1);
  assert.deepEqual(r.referenceHorizons, [12, 24]); assert.deepEqual(r.candidateHorizons, [0, 12, 24]);
  assert.deepEqual(document.completeRootDomain.moveRoots, [
    { id: 'D', point: [1, 2] }, { id: 'G', point: [3, 1] }]);
  assert.equal(document.completeRootDomain.passIncluded, true);
  assert.equal(document.completeRootDomain.totalRoots, 3);
  assert.deepEqual(document.branches.map(branch => branch.id), ['D', 'G', 'PASS']);
  const chains = { D: ['source', 'afterD', 'afterDW', 'afterDWP', 'terminalD'],
    G: ['source', 'afterG', 'terminalG'], PASS: ['source', 'afterPass', 'terminalPass'] };
  for (const branch of document.branches) {
    assert.deepEqual(branch.root, { kind: branch.id === 'PASS' ? 'PASS' : 'MOVE', point: rootPoints[branch.id] });
    assert.deepEqual([branch.actions[0].from, ...branch.actions.map(action => action.to)], chains[branch.id]);
    assert.equal(branch.actions.length, branch.totalExplicitActions);
    assert.equal(branch.responseMoves, branch.actions.length - 1);
    assert.equal(branch.terminalState, chains[branch.id].at(-1));
    assert.deepEqual({ kind: branch.actions[0].kind, point: branch.actions[0].point }, branch.root);
    assert.equal(branch.expected.actor, 'BLACK');
    const winner = branch.id === 'D' ? 'BLACK' : 'PURPLE';
    assert.equal(branch.expected.winner, winner); assert.deepEqual(branch.expected.winners, [winner]);
    assert.deepEqual(branch.expected.areas, branch.id === 'D'
      ? { BLACK: 9, WHITE: 3, PURPLE: 7 } : { BLACK: 3, WHITE: 3, PURPLE: 13 });
    assert.equal(branch.expected.value, branch.id === 'D' ? 1 : 0);
    assert.deepEqual(branch.expected.margin, { numerator: branch.id === 'D' ? 2 : -10, denominator: 21 });
  }
  const source = document.states.source;
  assert.equal(source.controls.historyHashes.length, 1);
  assert.equal(source.controls.historyHashes[0], source.stateHash);
  for (const field of ['turnCount', 'positionRevision', 'consecutiveSkips']) assert.equal(source.controls[field], 0);
  assert.equal(source.controls.currentPlayer, 'BLACK'); assert.equal(source.controls.gameOver, false);
  // Equal occupation/area does not permit merging these explicit-edge/history states.
  const g = document.states.terminalG, pass = document.states.terminalPass;
  assert.deepEqual(g.occupiedTriples, pass.occupiedTriples); assert.deepEqual(g.areas, pass.areas);
  assert.equal(g.edges.PURPLE.includes('1,3|4,0'), false);
  assert.equal(pass.edges.PURPLE.includes('1,3|4,0'), true);
  assert.notDeepEqual(g.edges, pass.edges); assert.notEqual(g.stateHash, pass.stateHash);
  assert.notDeepEqual(g.controls.historyHashes, pass.controls.historyHashes);
}

function checkNative(engine, rt) {
  assert.equal(Object.getPrototypeOf(engine), rt.GameEngine.prototype);
  for (const method of nativeMethods) assert.equal(engine[method], rt.GameEngine.prototype[method], method);
  assert.equal(engine._isReplayingBatch, false); assert.equal(engine.deferTerritoryUpdates, true);
}

function freshSource(rt, document) {
  const c = document.configuration, source = document.states.source;
  const engine = new rt.GameEngine({ gridSize: c.gridSize, playerCount: c.playerCount,
    boardShape: c.boardShape, rulesVersion: c.rulesVersion, startPlayer: c.startPlayer,
    initialPositions: structuredClone(c.initialPositions), deferTerritoryUpdates: true });
  checkNative(engine, rt);
  assert.equal(engine.validPositions.length, 21); assert.deepEqual(engine.activePlayers, players);
  assert.deepEqual(engine.initialPositions, c.initialPositions);
  const grid = new Map(engine.validPositions.map(point => [key(point), 0]));
  const seen = new Set();
  for (const [x, y, state] of source.occupiedTriples) {
    const coordinate = key([x, y]);
    assert(grid.has(coordinate) && !seen.has(coordinate)); seen.add(coordinate);
    assert(Number.isInteger(state) && state >= 1 && state <= 6); grid.set(coordinate, state);
  }
  rt.restoreState(engine, { ...rt.saveState(engine), grid,
    edges: Object.fromEntries(players.map(player => [player, new Set(source.edges[player])])),
    ...source.controls, historyHashes: new Set(source.controls.historyHashes), resignedPlayers: new Set(),
    territoryStateRevision: source.territoryStateRevision, territoryCacheRevision: -1,
    cachedTerritories: Object.fromEntries(players.map(player => [player, { polygon: null, area: 0, displayArea: 0 }])) });
  checkNative(engine, rt); assert.equal(engine.hasPendingTerritoryUpdate(), true);
  return engine;
}

function physicalAndControls(engine, expected, label) {
  assert.equal(engine.grid.size, 21, `${label}: full grid`);
  assert.deepEqual(sorted(engine.grid.keys()), sorted(engine.validPositions.map(key)));
  const occupied = [], empty = [];
  for (const [coordinate, state] of engine.grid) {
    const point = coordinate.split(',').map(Number);
    if (state === 0) empty.push(point); else occupied.push([...point, state]);
  }
  assert.deepEqual(occupied.sort(pointOrder), expected.occupiedTriples, `${label}: exact occupation`);
  assert.deepEqual(points(empty), points(expected.emptyPoints), `${label}: complete empty domain`);
  assert.deepEqual(sorted(Object.keys(engine.edges)), sorted(players));
  for (const player of players) assert.deepEqual(sorted(engine.edges[player]), expected.edges[player], `${label}: ${player} edges`);
  for (const field of ['currentPlayer', 'positionRevision', 'turnCount', 'consecutiveSkips', 'gameOver'])
    assert.equal(engine[field], expected.controls[field], `${label}: ${field}`);
  assert.deepEqual([...engine.historyHashes], expected.controls.historyHashes, `${label}: literal ordered history`);
  assert.deepEqual([...engine.resignedPlayers], []);
  assert.equal(engine._territoryStateRevision, expected.territoryStateRevision);
}

function checkState(rt, engine, document, stateId, checkBudget) {
  checkBudget(); checkNative(engine, rt);
  const expected = document.states[stateId]; assert(expected, stateId);
  physicalAndControls(engine, expected, stateId);
  assert.equal(engine._computeStateHash(engine.currentPlayer), expected.stateHash, `${stateId}: actual-current hash`);
  const domains = {};
  for (const player of players) {
    checkBudget();
    domains[player] = points(engine.getLegalMoves(player).map(move => move.point));
    assert.deepEqual(domains[player], points(expected.completeLegalMovesByPlayer[player]), `${stateId}: complete ${player} MOVE set`);
  }
  checkBudget(); rt.GameEngine.prototype._updateTerritories.call(engine); checkBudget();
  const areas = Object.fromEntries(players.map(player => [player, engine.cachedTerritories[player].area]));
  assert.deepEqual(areas, expected.areas, `${stateId}: native V3 areas`);
  assert.equal(engine.getWinner(), expected.winner, `${stateId}: native winner`);
  const maximum = Math.max(...Object.values(areas));
  assert.deepEqual(engine.gameOver ? players.filter(player => areas[player] === maximum) : null, expected.winners);
  if (expected.metrics) {
    const metrics = rt.multiplayerMetrics(engine);
    for (const player of players) assert.deepEqual(Object.fromEntries(['nodes', 'coverage', 'reach']
      .map(field => [field, metrics[player][field]])), expected.metrics[player], `${stateId}: ${player} h0 metrics`);
  }
  // Legality probes and scoring may refresh caches, never rules or history.
  physicalAndControls(engine, expected, stateId); checkBudget();
  return { domains, areas };
}

function checkAction(rt, engine, document, action, priorStateId, index, checkBudget) {
  checkBudget(); checkNative(engine, rt);
  assert.equal(action.from, priorStateId); assert.equal(engine.currentPlayer, action.actor);
  assert.equal(engine.gameOver, false); assert(['MOVE', 'PASS'].includes(action.kind));
  const before = rt.saveState(engine), nextSeat = engine._getNextPlayer(action.actor);
  const domain = points(engine.getLegalMoves(action.actor).map(move => move.point));
  assert.equal(action.uniqueMoveForActor, index > 0, 'Every real response must have a unique MOVE');
  if (index > 0) { assert.equal(action.kind, 'MOVE'); assert.deepEqual(domain, [action.point]); }
  if (action.kind === 'MOVE') assert(domain.some(point => key(point) === key(action.point)));
  else assert.equal(action.point, null);
  const result = action.kind === 'PASS' ? engine.skipTurn() : engine.playMove(action.point);
  assert.equal(result.success, true); assert.equal(result.reason, null); checkBudget();
  const checked = checkState(rt, engine, document, action.to, checkBudget);
  assert.equal(engine.positionRevision, before.positionRevision + 1);
  assert.equal(engine.turnCount, before.turnCount + Number(action.kind === 'MOVE'));
  assert.equal(engine._territoryStateRevision, before.territoryStateRevision + Number(action.kind === 'MOVE'));
  if (action.kind === 'PASS') {
    assert.equal(action.appendedHistoryHash, null);
    assert.deepEqual(engine.grid, before.grid); assert.deepEqual(engine.edges, before.edges);
    assert.deepEqual([...engine.historyHashes], [...before.historyHashes]);
  } else {
    assert.equal(typeof action.appendedHistoryHash, 'string');
    assert.equal(before.historyHashes.has(action.appendedHistoryHash), false);
    assert.deepEqual([...engine.historyHashes], [...before.historyHashes, action.appendedHistoryHash]);
    assert.equal(engine._computeStateHash(nextSeat), action.appendedHistoryHash, 'MOVE history uses pre-auto-skip next seat');
  }
  // Verify native auto-skip outcome from the independently checked complete
  // domains and seat order. Do not intercept or replace the native methods.
  let skips = action.kind === 'MOVE' ? 0 : before.consecutiveSkips + 1;
  let current = skips >= players.length ? action.actor : nextSeat;
  const skipped = [];
  while (skips < players.length && checked.domains[current].length === 0) {
    skipped.push(current); skips++;
    if (skips < players.length) current = players[(players.indexOf(current) + 1) % players.length];
  }
  assert.deepEqual(skipped, action.autoSkippedPlayers);
  assert.equal(engine.currentPlayer, current); assert.equal(engine.consecutiveSkips, skips);
  assert.equal(engine.gameOver, skips >= players.length);
  if (index === 0) assert.equal(engine.gameOver, false, 'Every root itself is nonterminal');
  checkBudget(); return checked;
}

function captureSource(rt, engine) {
  const saved = rt.saveState(engine), serialized = rt.protocol.serializeEngineState(engine);
  const keys = Reflect.ownKeys(engine), descriptors = Object.getOwnPropertyDescriptors(engine);
  const values = keys.map(property => descriptors[property].value);
  return { saved, serialized, keys, descriptors, deepValues: structuredClone(values),
    prototype: Object.getPrototypeOf(engine) };
}

function checkSourceIsolation(rt, engine, before) {
  assert.deepEqual(Reflect.ownKeys(engine), before.keys);
  assert.equal(Object.getPrototypeOf(engine), before.prototype);
  for (const property of before.keys) {
    const after = Object.getOwnPropertyDescriptor(engine, property), descriptor = before.descriptors[property];
    for (const field of ['enumerable', 'configurable', 'writable', 'get', 'set', 'value'])
      assert.equal(after[field], descriptor[field], `Source descriptor/reference ${String(property)}.${field}`);
  }
  assert.deepEqual(before.keys.map(property => Object.getOwnPropertyDescriptor(engine, property).value), before.deepValues);
  assert.deepEqual(rt.saveState(engine), before.saved);
  assert.deepEqual(rt.protocol.serializeEngineState(engine), before.serialized);
  checkNative(engine, rt);
}

function h0Values(document) {
  assert.deepEqual(document.h0Analysis.rows.map(row => row.root), ['D', 'G', 'PASS']);
  return Object.fromEntries(document.h0Analysis.rows.map(row => {
    const state = document.states[row.state]; assert.equal(state.controls.gameOver, false);
    const strengths = players.map(player => 15 * state.metrics[player].nodes
      + 8 * state.metrics[player].coverage + 20 * state.metrics[player].reach);
    assert.deepEqual(strengths, row.strengthNumeratorsOver43);
    const differences = [strengths[0] - strengths[1], strengths[0] - strengths[2]];
    assert.deepEqual(differences, row.strengthDifferences);
    assert.equal(Math.min(...differences), row.marginNumeratorOver903);
    const value = 1 / (1 + Math.exp(-25 * differences[0] / 2709) + Math.exp(-25 * differences[1] / 2709));
    return [row.root, value];
  }));
}

function checkRuntimeResult(ai, moves, horizons, candidate, values) {
  assert.equal(moves.length, 3, 'TopN5 must include all three roots');
  assert.deepEqual(sorted(moves.map(move => key(move.point))), ['1,2', '3,1', 'PASS']);
  assert.deepEqual(moves[0].point, rootPoints.D);
  for (const move of moves) {
    const d = key(move.point) === '1,2';
    assert.equal(move.type, move.point === null ? 'pass' : 'move');
    close(move.score, d ? 1 : 0); close(move.margin, (d ? 2 : -10) / 21);
    assert.equal(move.visits, 1); assert.equal(move.immediateTerminalWin === true, false);
  }
  const stats = ai.lastSearch; assert(stats);
  assert.equal(stats.algorithm, candidate ? 'isolated-hard-early-comparison-v1' : 'isolated-hard-heuristic-shared-deadline-v2');
  assert.equal(stats.legalRoots, 3); assert.equal(stats.candidateCap, null);
  assert.equal(stats.baselineComplete, true); assert.equal(stats.reusedLinearRootRanking, true);
  for (const field of ['partial', 'timedOut', 'fallbackChanged', 'partialRootDiscarded',
    'partialPhasePublished', 'partialPhaseDiscarded', 'terminalScoringInterrupted', 'canonicalScoringInterrupted'])
    assert.equal(stats[field], false, `Complete request required: ${field}`);
  assert.equal(stats.selectedEvaluation, 'complete-response-prefix');
  assert.equal(stats.completedRootComparisons, candidate ? 6 : 4);
  assert.equal(stats.fallbackSearch.algorithm, 'interruptible-original-linear');
  assert.equal(stats.fallbackSearch.baselineComplete, true); assert.equal(stats.fallbackSearch.completed, true);
  assert.equal(stats.fallbackSearch.baselineCandidatesCompleted, 2);
  for (const field of ['partial', 'timedOut', 'fallbackChanged']) assert.equal(stats.fallbackSearch[field], false);
  assert.deepEqual(stats.anytimePhases.map(phase => phase.rolloutPlies), horizons);
  assert.deepEqual(stats.completedPhases.map(phase => phase.rolloutPlies), horizons);
  for (let index = 0; index < horizons.length; index++) {
    const phase = stats.anytimePhases[index], complete = stats.completedPhases[index];
    assert.equal(phase.roots, 3); assert.equal(phase.evaluatedRoots, 3); assert.equal(phase.completed, true);
    assert.equal(phase.responsePolicies, 1); assert.deepEqual(phase.selectedPoint, rootPoints.D);
    assert.equal(complete.roots, 3); assert.equal(complete.responsePolicies, 1);
    assert.deepEqual(complete.selectedPoint, rootPoints.D);
    close(phase.selectedScore, horizons[index] === 0 ? values.D : 1);
    close(complete.score, horizons[index] === 0 ? values.D : 1);
    if (candidate) { assert.equal(phase.completedComparisons, 2); assert.equal(phase.proofRetentionBlocks, 0); }
  }
  if (candidate) {
    assert.deepEqual(stats.comparisonCounts, { C0: 2, C12: 2, C24: 2 });
    assert.deepEqual(stats.publishedStage, { horizon: 24, responsePrefix: 1 });
    assert.equal(stats.publicationKind, 'completed-comparison');
    const packet = stats.publishedPacket; assert(packet);
    assert.deepEqual(packet.stage, stats.publishedStage); assert.deepEqual(packet.ranked, moves);
    assert.equal(packet.immediateTerminalWin, false); assert.equal(packet.fullRootCoverage, true);
    assert.equal(packet.rootCount, 3); assert.equal(packet.evaluatedRoots, 3); assert.equal(packet.completedComparisons, 2);
    assert.deepEqual(sorted(packet.coveredRoots.map(key)), ['1,2', '3,1', 'PASS']);
    assert.deepEqual(packet.selectedAction, { type: 'move', point: rootPoints.D });
    assert.deepEqual(stats.selectedAction, packet.selectedAction);
    assert.deepEqual(stats.publishedCoverage, { evaluatedRoots: 3, rootCount: 3,
      completedComparisons: 2, fullRootCoverage: true });
  } else {
    assert.equal(Object.hasOwn(stats, 'publishedPacket'), false);
    assert.equal(Object.hasOwn(stats, 'comparisonCounts'), false);
  }
  // No canonical-cache count assertion: G/PASS have distinct edge/history states.
  return stats;
}

/**
 * Call only from a separately admitted bounded runner. rt is the actual
 * same-side GameEngine/AIEngine/Search/Fallback/Runtime closure plus protocol;
 * no callback may supply fabricated native outcomes, rankings or phase stats.
 * The runner owns exact module/fixture/policy bytes and all suite/time gates.
 * This helper neither builds/transforms modules nor establishes that binding.
 */
export async function checkHardEarlyForcedCut({ baselineRt, candidateRt, document,
  mediumPolicy, checkBudget, record }) {
  assert.equal(typeof checkBudget, 'function'); assert.equal(typeof record, 'function');
  checkClosure(baselineRt); checkClosure(candidateRt); checkDocument(document);
  assert.equal(mediumPolicy.id, 'three-player-policy-v1');
  assert.equal(typeof mediumPolicy.score, 'undefined', 'Bound linear V1 asset, no custom scorer');
  assert.equal(mediumPolicy.weights.length, 16); assert(mediumPolicy.weights.every(Number.isFinite));
  assert.equal(mediumPolicy.temperature, 1);
  const receipts = [], coveredStates = new Set();
  const persist = async receipt => {
    checkBudget(); checkJsonEvidence(receipt);
    await record(receipt); receipts.push(receipt); checkBudget();
  };
  for (const branch of document.branches) {
    checkBudget(); const engine = freshSource(baselineRt, document);
    checkState(baselineRt, engine, document, 'source', checkBudget); coveredStates.add('source');
    let currentState = 'source';
    for (let index = 0; index < branch.actions.length; index++) {
      const action = branch.actions[index];
      checkAction(baselineRt, engine, document, action, currentState, index, checkBudget);
      currentState = action.to; coveredStates.add(currentState);
    }
    assert.equal(currentState, branch.terminalState); assert.equal(engine.gameOver, true);
    const expected = branch.expected, terminal = document.states[currentState];
    assert.deepEqual(terminal.areas, expected.areas); assert.equal(engine.getWinner(), expected.winner);
    const winners = players.filter(player => terminal.areas[player] === Math.max(...Object.values(terminal.areas)));
    assert.deepEqual(winners, expected.winners);
    close(winners.includes('BLACK') ? 1 / winners.length : 0, expected.value);
    close((terminal.areas.BLACK - Math.max(terminal.areas.WHITE, terminal.areas.PURPLE)) / 21, fraction(expected.margin));
    await persist({ kind: 'forced-cut-native-branch', id: branch.id, nativePassed: true,
      states: ['source', ...branch.actions.map(action => action.to)],
      explicitActions: branch.actions.length, areas: expected.areas, winner: expected.winner,
      naturalReachability: 'NOT_CLAIMED', strengthEvidence: false });
  }
  assert.deepEqual(sorted(coveredStates), sorted(stateIds));
  const values = h0Values(document);
  assert(values.D - values.G > .02 && values.D - values.PASS > .02 && values.G > values.PASS);
  for (const [side, rt, horizons] of [['baseline', baselineRt, [12, 24]], ['candidate', candidateRt, [0, 12, 24]]]) {
    checkBudget(); const engine = freshSource(rt, document);
    checkState(rt, engine, document, 'source', checkBudget);
    const medium = { policySpec: structuredClone(mediumPolicy), modelInfo: { id: mediumPolicy.id } };
    const before = captureSource(rt, engine);
    const { ai, modelInfo } = rt.createHardRuntimeV2(engine, medium);
    assert.equal(modelInfo.implementationId, side === 'candidate'
      ? 'multiplayer-hard-early-comparison-v1' : 'multiplayer-hard-heuristic-deadline-v2');
    assert.equal(modelInfo.lineage, 'three-player-policy-v1'); assert.equal(modelInfo.absoluteDeadlineMs, 650);
    assert.equal(ai.timeMs, 650); assert.deepEqual(ai.rolloutPlies, horizons);
    assert.equal(ai.minimumImprovement, .02); assert.equal(ai.candidateCap, null);
    assert.equal(ai.allowPass, true); assert.equal(ai.rootPriors, null);
    assert.equal(Object.getPrototypeOf(ai.fallbackPolicy), rt.HardDeadlineFallbackV2.prototype);
    assert.equal(ai.fallbackPolicy.getTopMoves, rt.HardDeadlineFallbackV2.prototype.getTopMoves);
    assert.equal(ai.fallbackPolicy.searchV4, false); assert.deepEqual(ai.fallbackPolicy.spec, mediumPolicy);
    assert.equal(ai.fallbackPolicy.fullRanking, null); assert.equal(ai.fallbackPolicy.lastSearch, null);
    let moves;
    try { moves = ai.getTopMoves(engine, 'BLACK', 5); }
    finally {
      // This MUST precede any subsequent native legality probe, which can
      // legitimately replace edge Set references during its own restoration.
      checkSourceIsolation(rt, engine, before);
    }
    checkBudget();
    const stats = checkRuntimeResult(ai, moves, horizons, side === 'candidate', values);
    const encoded = side === 'candidate' ? packetForReceipt(stats.publishedPacket) : { packet: null, encodings: [] };
    await persist({ kind: 'forced-cut-runtime-request', id: side, actualFactoryRequest: true,
      modelId: mediumPolicy.id, timeMs: 650, topN: 5, horizons,
      anytimePhases: structuredClone(stats.anytimePhases), completedPhases: structuredClone(stats.completedPhases),
      completedRootComparisons: stats.completedRootComparisons,
      comparisonCounts: side === 'candidate' ? structuredClone(stats.comparisonCounts) : null,
      publishedPacket: encoded.packet, nonFiniteNumberEncodings: encoded.encodings,
      baselineAbsentStatsRepresentedAsNull: side === 'baseline' ? ['comparisonCounts', 'publishedPacket'] : [],
      ranking: moves.map(move => ({ type: move.type, point: move.point, score: move.score, margin: move.margin })),
      sourceUnchanged: true, immediateTerminalWin: false, strengthEvidence: false,
      greedyFailureEvidence: false, timingQualification: false });
  }
  assert.deepEqual(receipts.map(receipt => receipt.id), ['D', 'G', 'PASS', 'baseline', 'candidate']);
  return { status: 'PASS_FORCED_CUT_UNITS', units: receipts.length, receipts,
    wholeSuiteResult: false, executionAdmission: false, strengthEvidence: false,
    greedyFailureEvidence: false, timingQualification: false, naturalReachability: 'NOT_CLAIMED' };
}
