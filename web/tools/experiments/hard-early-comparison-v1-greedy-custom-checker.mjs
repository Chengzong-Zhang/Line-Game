// Preparation-only helper. No game imports, transformation or top-level run.
// A separately admitted runner must bind the exact fixture, V1 policy and each
// side's native closure. This custom synthetic oracle is not qualification.
import assert from 'node:assert/strict';

const players = ['BLACK', 'WHITE', 'PURPLE'];
const stateIds = ['source', 'afterD', 'afterG', 'afterDG', 'afterGW', 'terminalG',
  'afterPass', 'afterPassW', 'terminalPass', 'terminalD40', 'terminalD50'];
const branchIds = ['D40', 'D50', 'G', 'PASS'];
const rootPoints = { D: [2, 0], G: [6, 0], PASS: null };
const chains = {
  D40: ['source', 'afterD', 'afterDG', 'terminalD40'],
  D50: ['source', 'afterD', 'afterDG', 'terminalD50'],
  G: ['source', 'afterG', 'afterGW', 'terminalG'],
  PASS: ['source', 'afterPass', 'afterPassW', 'terminalPass'],
};
const actionPoints = { D40: [[2, 0], [6, 0], [4, 0]], D50: [[2, 0], [6, 0], [5, 0]],
  G: [[6, 0], [2, 0], [3, 0]], PASS: [null, [2, 0], [3, 0]] };
const key = point => point === null ? 'PASS' : point.join(',');
const sorted = values => [...values].sort();
const pointOrder = (a, b) => a[0] - b[0] || a[1] - b[1];
const points = values => values.map(point => [...point]).sort(pointOrder);
const fraction = value => value.numerator / value.denominator;
const close = (actual, expected) => assert(Number.isFinite(actual)
  && Number.isFinite(expected) && Math.abs(actual - expected) <= 1e-12,
  `Expected ${expected}, got ${actual}`);
const hash = (document, ref) => {
  assert.equal(typeof ref, 'string');
  assert(Object.hasOwn(document.hashContract.literalHistoryHashes, ref), `Unknown hash ref ${ref}`);
  const value = document.hashContract.literalHistoryHashes[ref];
  assert.equal(typeof value, 'string'); return value;
};
const history = (document, state) => state.controls.historyHashRefs.map(ref => hash(document, ref));

function checkJsonEvidence(value, path = '') {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') { assert(Number.isFinite(value), `${path}: unencoded nonfinite number`); return; }
  assert.equal(typeof value, 'object', `${path}: undefined or unsupported evidence value`);
  const array = Array.isArray(value);
  assert.equal(Object.getPrototypeOf(value), array ? Array.prototype : Object.prototype,
    `${path}: plain JSON container required`);
  const fields = array ? [...Array(value.length).keys()].map(String) : Object.keys(value);
  assert.deepEqual(Reflect.ownKeys(value), array ? [...fields, 'length'] : fields,
    `${path}: array hole, extra, hidden or symbol field`);
  for (const field of fields) {
    const descriptor = Object.getOwnPropertyDescriptor(value, field);
    assert(descriptor && Object.hasOwn(descriptor, 'value'), `${path}/${field}: accessor evidence`);
    checkJsonEvidence(descriptor.value, `${path}/${field.replace(/~/g, '~0').replace(/\//g, '~1')}`);
  }
}

// Encode only the specified native PASS baseScore in a receipt COPY. Every
// other value remains subject to strict finite/plain-JSON validation below.
function rankingForReceipt(ranking, path, encodings) {
  const copy = structuredClone(ranking); let passes = 0;
  for (let index = 0; index < copy.length; index++) {
    if (copy[index].point !== null) continue;
    passes++; assert.equal(copy[index].baseScore, -Infinity);
    copy[index].baseScore = '-Infinity';
    encodings.push({ jsonPointer: `${path}/${index}/baseScore`,
      originalNumber: '-Infinity', encodedAs: 'string' });
  }
  assert.equal(passes, 1); return copy;
}

function checkClosure(rt) {
  for (const name of ['GameEngine', 'saveState', 'restoreState', 'multiplayerMetrics',
    'multiplayerMoveFeatures', 'createHardRuntimeV2', 'HardDeadlineFallbackV2'])
    assert.equal(typeof rt?.[name], 'function', `Actual same-side bound ${name} required`);
  assert.equal(typeof rt.protocol?.serializeEngineState, 'function', 'Bound AIStateProtocol required');
}

function checkDocument(document) {
  assert.equal(document.schema, 'lifeline-hard-early-comparison-tactical-greedy-custom-draft-v1');
  assert.equal(document.naturalReachability, 'NOT_CLAIMED');
  assert.deepEqual(sorted(Object.keys(document.states)), sorted(stateIds));
  assert.deepEqual(Object.keys(document.branches), branchIds);
  const c = document.configuration;
  assert.equal(c.gridSize, 8); assert.equal(c.playerCount, 3); assert.equal(c.boardPointCount, 36);
  assert.equal(c.boardShape, 'triangle'); assert.equal(c.rulesVersion, 'territory-v3');
  assert.deepEqual(c.activePlayers, players); assert.equal(c.startPlayer, 'BLACK');
  assert.deepEqual(c.resignedPlayers, []); assert.equal(c.isReplayingBatch, false);
  assert.equal(c.hasCustomInitialPositions, true); assert.equal(c.emptyAtAllUnlistedValidPositions, true);
  assert.deepEqual(c.initialPositions, { BLACK: [0, 0], WHITE: [2, 2], PURPLE: [4, 1] });
  assert.deepEqual(c.stateEnum, { EMPTY: 0, BLACK_NODE: 1, BLACK_LINE: 2,
    WHITE_NODE: 3, WHITE_LINE: 4, PURPLE_NODE: 5, PURPLE_LINE: 6 });
  assert.deepEqual(c.cache, { territoryStateRevision: 0, territoryCacheRevision: -1, inheritScores: false });
  const domain = document.completeRootDomain;
  assert.equal(domain.complete, true); assert.equal(domain.legalPass, true);
  assert.deepEqual(domain.movePoints, [rootPoints.D, rootPoints.G]);
  assert.deepEqual(domain.roots, [
    { id: 'D', kind: 'MOVE', point: rootPoints.D, h0State: 'afterD', mainRolloutBranch: 'D40' },
    { id: 'G', kind: 'MOVE', point: rootPoints.G, h0State: 'afterG', mainRolloutBranch: 'G' },
    { id: 'PASS', kind: 'PASS', point: null, h0State: 'afterPass', mainRolloutBranch: 'PASS' },
  ]);
  const expectedDomains = {
    source: [[[2, 0], [6, 0]], [[2, 0]], []], afterD: [[[6, 0]], [], []],
    afterG: [[[2, 0]], [[2, 0]], [[4, 0], [5, 0]]], afterDG: [[], [], [[4, 0], [5, 0]]],
    afterGW: [[], [[6, 0]], [[3, 0]]], afterPass: [[[2, 0], [6, 0]], [[2, 0]], []],
    afterPassW: [[], [[6, 0]], [[3, 0]]], terminalG: [[], [], []], terminalPass: [[], [], []],
    terminalD40: [[], [], []], terminalD50: [[], [], []],
  };
  for (const id of stateIds) {
    const state = document.states[id];
    assert.deepEqual(state.completeLegalMovesByPlayer,
      Object.fromEntries(players.map((player, i) => [player, expectedDomains[id][i]])), `${id}: fixed complete domains`);
    assert.equal(new Set(history(document, state)).size, state.controls.historyHashRefs.length);
    hash(document, state.stateHashRef);
  }
  for (const id of branchIds) {
    const branch = document.branches[id], d = id.startsWith('D');
    assert.equal(branch.rootId, d ? 'D' : id);
    assert.deepEqual(branch.root, { kind: id === 'PASS' ? 'PASS' : 'MOVE', point: rootPoints[branch.rootId] });
    assert.equal(branch.actualDefaultPolicyBranch, id !== 'D50');
    assert.equal(branch.actions.length, 3); assert.equal(branch.responsePlies, 2);
    assert.deepEqual([branch.actions[0].from, ...branch.actions.map(action => action.to)], chains[id]);
    assert.deepEqual(branch.actions.map(action => action.point), actionPoints[id]);
    assert.deepEqual(branch.actions.map(action => action.actor), d
      ? ['BLACK', 'BLACK', 'PURPLE'] : ['BLACK', 'WHITE', 'PURPLE']);
    assert.equal(branch.terminalState, chains[id].at(-1));
    assert.deepEqual({ kind: branch.actions[0].kind, point: branch.actions[0].point }, branch.root);
    assert.deepEqual(branch.terminalOutcome, { actor: 'BLACK', value: d ? 1 : 0,
      margin: { numerator: d ? 1 : -1, denominator: 9 } });
    const terminal = document.states[branch.terminalState];
    assert.equal(terminal.winner, d ? 'BLACK' : 'WHITE');
    assert.deepEqual(terminal.winners, [terminal.winner]);
    assert.deepEqual(terminal.areas, d ? { BLACK: 15, WHITE: 11, PURPLE: id === 'D40' ? 10 : 9 }
      : { BLACK: 8, WHITE: 12, PURPLE: 11 });
  }
  const source = document.states.source;
  assert.deepEqual(source.controls.historyHashRefs, ['sourceB']);
  assert.equal(history(document, source)[0], hash(document, source.stateHashRef));
  for (const field of ['turnCount', 'positionRevision', 'consecutiveSkips']) assert.equal(source.controls[field], 0);
  assert.equal(source.controls.currentPlayer, 'BLACK'); assert.equal(source.controls.gameOver, false);
  assert.equal(source.territoryStateRevision, 0);
  // These two terminals agree physically, but their controls/history differ.
  const g = document.states.terminalG, pass = document.states.terminalPass;
  for (const field of ['occupiedTriples', 'edges', 'areas']) assert.deepEqual(g[field], pass[field]);
  assert.equal(hash(document, g.stateHashRef), hash(document, pass.stateHashRef));
  assert.notDeepEqual(history(document, g), history(document, pass));
  assert.equal(g.controls.turnCount, 3); assert.equal(pass.controls.turnCount, 2);
  assert.equal(g.territoryStateRevision, 3); assert.equal(pass.territoryStateRevision, 2);
  const proof = document.mainResponsePolicyProof;
  assert.equal(proof.beforeState, 'afterDG');
  assert.deepEqual(proof.candidateStates, { P40: 'terminalD40', P50: 'terminalD50' });
  assert.equal(proof.featureFractionFormat, '[numerator,denominator]');
  assert.equal(proof.temperature, 1); assert.deepEqual(proof.selectedPoint, [4, 0]);
  assert.equal(proof.bothCandidatesLeadToBlackWin, true);
  for (const id of ['P40', 'P50']) {
    assert.equal(proof.featureFractions[id].length, 16);
    for (const pair of proof.featureFractions[id])
      assert(pair.length === 2 && pair.every(Number.isInteger) && pair[1] > 0);
  }
  assert.equal(document.h0Analysis.allH0StatesNonterminal, true);
  assert.equal(document.h0Analysis.selectedRootForEveryLegalAnchor, 'G');
  assert.deepEqual(document.h0Analysis.minimumImprovement, { numerator: 1, denominator: 50 });
  const oracle = document.completeRolloutOracle;
  assert.equal(oracle.actor, 'BLACK'); assert.equal(oracle.minimumResponsePliesToAllTerminals, 2);
  assert.equal(oracle.selectedRootForEveryLegalAnchor, 'D');
  assert.deepEqual(oracle.rootValues, { D: 1, G: 0, PASS: 0 });
  assert.deepEqual(oracle.rootMargins, { D: { numerator: 1, denominator: 9 },
    G: { numerator: -1, denominator: 9 }, PASS: { numerator: -1, denominator: 9 } });
  assert.deepEqual(oracle.candidateHorizons, [0, 12, 24]);
}

function checkNative(engine, rt) {
  assert.equal(Object.getPrototypeOf(engine), rt.GameEngine.prototype);
  for (const method of Object.getOwnPropertyNames(rt.GameEngine.prototype)) {
    const descriptor = Object.getOwnPropertyDescriptor(rt.GameEngine.prototype, method);
    if (typeof descriptor.value === 'function') assert.equal(engine[method], descriptor.value, `Native ${method}`);
  }
  assert.equal(engine._isReplayingBatch, false); assert.equal(engine.deferTerritoryUpdates, true);
  assert.equal(engine.hasCustomInitialPositions, true);
}

function freshSource(rt, document) {
  const c = document.configuration, source = document.states.source, controls = source.controls;
  const engine = new rt.GameEngine({ gridSize: c.gridSize, playerCount: c.playerCount,
    boardShape: c.boardShape, rulesVersion: c.rulesVersion, startPlayer: c.startPlayer,
    initialPositions: structuredClone(c.initialPositions), deferTerritoryUpdates: true });
  checkNative(engine, rt);
  assert.equal(engine.validPositions.length, 36); assert.deepEqual(engine.activePlayers, players);
  assert.deepEqual(engine.initialPositions, c.initialPositions);
  const grid = new Map(engine.validPositions.map(point => [key(point), 0])), seen = new Set();
  for (const [x, y, state] of source.occupiedTriples) {
    const coordinate = key([x, y]);
    assert(grid.has(coordinate) && !seen.has(coordinate)); seen.add(coordinate);
    assert(Number.isInteger(state) && state >= 1 && state <= 6); grid.set(coordinate, state);
  }
  rt.restoreState(engine, { ...rt.saveState(engine), grid,
    edges: Object.fromEntries(players.map(player => [player, new Set(source.edges[player])])),
    currentPlayer: controls.currentPlayer, positionRevision: controls.positionRevision,
    turnCount: controls.turnCount, consecutiveSkips: controls.consecutiveSkips, gameOver: controls.gameOver,
    historyHashes: new Set(history(document, source)), resignedPlayers: new Set(),
    territoryStateRevision: source.territoryStateRevision, territoryCacheRevision: -1,
    cachedTerritories: Object.fromEntries(players.map(player => [player, { polygon: null, area: 0, displayArea: 0 }])) });
  checkNative(engine, rt); assert.equal(engine.hasPendingTerritoryUpdate(), true); return engine;
}

function physicalAndControls(engine, document, expected, label) {
  assert.equal(engine.grid.size, 36, `${label}: full grid`);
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
  assert.deepEqual([...engine.historyHashes], history(document, expected), `${label}: literal ordered history`);
  assert.deepEqual([...engine.resignedPlayers], []);
  assert.equal(engine._territoryStateRevision, expected.territoryStateRevision);
}

function checkState(rt, engine, document, stateId, checkBudget) {
  checkBudget(); checkNative(engine, rt);
  const expected = document.states[stateId]; assert(expected, stateId);
  physicalAndControls(engine, document, expected, stateId);
  assert.equal(engine._computeStateHash(engine.currentPlayer), hash(document, expected.stateHashRef), `${stateId}: actual-current hash`);
  const domains = {};
  for (const player of players) {
    checkBudget(); domains[player] = points(engine.getLegalMoves(player).map(move => move.point));
    assert.deepEqual(domains[player], points(expected.completeLegalMovesByPlayer[player]), `${stateId}: complete ${player} MOVE set`);
  }
  checkBudget(); rt.GameEngine.prototype._updateTerritories.call(engine); checkBudget();
  const areas = Object.fromEntries(players.map(player => [player, engine.cachedTerritories[player].area]));
  assert.deepEqual(areas, expected.areas, `${stateId}: native V3 areas`);
  assert.equal(engine.getWinner(), expected.winner, `${stateId}: native winner`);
  const maximum = Math.max(...Object.values(areas));
  assert.deepEqual(engine.gameOver ? players.filter(player => areas[player] === maximum) : null, expected.winners);
  const metrics = rt.multiplayerMetrics(engine);
  if (expected.metrics) for (const player of players) {
    const fields = Object.keys(expected.metrics[player]);
    assert(fields.every(field => ['nodes', 'coverage', 'reach', 'frontier'].includes(field)));
    assert.deepEqual(Object.fromEntries(fields.map(field => [field, metrics[player][field]])),
      expected.metrics[player], `${stateId}: actual ${player} metrics`);
  }
  // Native probes/scoring may refresh caches, never rules or literal history.
  physicalAndControls(engine, document, expected, stateId); checkNative(engine, rt); checkBudget();
  return { domains, areas, metrics };
}

function checkAction(rt, engine, document, action, priorStateId, index, checkBudget) {
  checkBudget(); checkNative(engine, rt);
  assert.equal(action.from, priorStateId); assert.equal(engine.currentPlayer, action.actor);
  assert.equal(engine.gameOver, false); assert(['MOVE', 'PASS'].includes(action.kind));
  const before = rt.saveState(engine), nextSeat = engine._getNextPlayer(action.actor);
  const domain = points(engine.getLegalMoves(action.actor).map(move => move.point));
  assert.equal(action.uniqueMoveForActor, action.kind === 'MOVE' && domain.length === 1);
  if (action.uniqueMoveForActor) assert.deepEqual(domain, [action.point]);
  if (action.kind === 'MOVE') assert(domain.some(point => key(point) === key(action.point)));
  else { assert.equal(action.point, null); assert.equal(index, 0); }
  if (index === 0) assert.equal(action.mainResponsePolicySelected, null);
  else {
    assert.equal(action.kind, 'MOVE');
    assert.equal(action.mainResponsePolicySelected, action.from !== 'afterDG' || key(action.point) === '4,0');
    if (action.from !== 'afterDG') assert.equal(action.uniqueMoveForActor, true);
  }
  const featureBefore = action.from === 'afterDG' ? rt.multiplayerMetrics(engine) : null;
  const previous = action.kind === 'MOVE' ? engine._getState(action.point) : null;
  const result = action.kind === 'PASS' ? engine.skipTurn() : engine.playMove(action.point);
  assert.equal(result.success, true); assert.equal(result.reason, null); checkBudget();
  const checked = checkState(rt, engine, document, action.to, checkBudget);
  assert.equal(engine.positionRevision, before.positionRevision + 1);
  assert.equal(engine.turnCount, before.turnCount + Number(action.kind === 'MOVE'));
  assert.equal(engine._territoryStateRevision, before.territoryStateRevision + Number(action.kind === 'MOVE'));
  if (action.kind === 'PASS') {
    assert.equal(action.appendedHistoryHashRef, null);
    assert.deepEqual(engine.grid, before.grid); assert.deepEqual(engine.edges, before.edges);
    assert.deepEqual([...engine.historyHashes], [...before.historyHashes]);
  } else {
    const appended = hash(document, action.appendedHistoryHashRef);
    assert.equal(before.historyHashes.has(appended), false);
    assert.deepEqual([...engine.historyHashes], [...before.historyHashes, appended]);
    assert.equal(engine._computeStateHash(nextSeat), appended, 'MOVE history uses the seat before auto-skips');
  }
  // Infer the automatic skip sequence from independently checked complete
  // domains and native controls, with no observer or method replacement.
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
  if (index === 0) assert.equal(engine.gameOver, false, 'No root is an immediate terminal win');
  let featureSample = null;
  if (featureBefore) {
    assert.equal(action.actor, 'PURPLE'); assert.equal(previous, 2);
    const id = key(action.point) === '4,0' ? 'P40' : 'P50';
    assert.equal(action.to, document.mainResponsePolicyProof.candidateStates[id]);
    assert.deepEqual(featureBefore, document.states.afterDG.metrics);
    assert.deepEqual(checked.metrics, document.states[action.to].metrics);
    const features = rt.multiplayerMoveFeatures(engine, action.actor, action.point,
      featureBefore, checked.metrics, previous);
    assert.equal(features.length, 16); assert(features.every(Number.isFinite));
    const expected = document.mainResponsePolicyProof.featureFractions[id].map(([n, d]) => n / d);
    features.forEach((value, i) => close(value, expected[i]));
    featureSample = { id, point: [...action.point], beforeMetrics: featureBefore,
      afterMetrics: checked.metrics, previous, features: [...features] };
    physicalAndControls(engine, document, document.states[action.to], action.to); checkNative(engine, rt);
  }
  checkBudget(); return { ...checked, featureSample };
}

function captureSource(rt, engine) {
  const saved = structuredClone(rt.saveState(engine));
  const serialized = structuredClone(rt.protocol.serializeEngineState(engine));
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
  assert.deepEqual(rt.protocol.serializeEngineState(engine), before.serialized); checkNative(engine, rt);
}

function h0Values(document, observedMetrics) {
  const h0 = document.h0Analysis;
  assert.deepEqual(Object.keys(h0.roots), ['D', 'G', 'PASS']);
  assert.deepEqual(h0.metricTupleOrder, ['nodes', 'coverage', 'reach']);
  assert.deepEqual(h0.temperature, { numerator: 3, denominator: 25 });
  assert.deepEqual(h0.softmaxExponentMultiplier, { numerator: 25, denominator: 4644 });
  const expectedStrengths = { D: [660, 473, 361], G: [684, 473, 301], PASS: [645, 473, 361] };
  const values = {};
  for (const id of ['D', 'G', 'PASS']) {
    const row = h0.roots[id], metrics = observedMetrics.get(row.state); assert(metrics);
    assert.equal(document.states[row.state].controls.gameOver, false);
    for (const player of players) assert.deepEqual(['nodes', 'coverage', 'reach'].map(field => metrics[player][field]), row.metrics[player]);
    const strengths = players.map(player => 15 * metrics[player].nodes + 8 * metrics[player].coverage + 20 * metrics[player].reach);
    assert.deepEqual(strengths, expectedStrengths[id]);
    assert.deepEqual(Object.fromEntries(players.map((player, i) => [player, strengths[i]])), row.strengthNumerators);
    values[id] = 1 / (1 + Math.exp(-25 * (strengths[0] - strengths[1]) / 4644)
      + Math.exp(-25 * (strengths[0] - strengths[2]) / 4644));
  }
  assert(values.G - values.D > .02 && values.D > values.PASS);
  return values;
}

function checkRuntimeResult(ai, moves, horizons, candidate, values) {
  assert.equal(moves.length, 3, 'TopN5 must contain every legal root');
  assert.deepEqual(sorted(moves.map(move => key(move.point))), ['2,0', '6,0', 'PASS']);
  assert.deepEqual(moves[0].point, rootPoints.D);
  for (const move of moves) {
    const d = key(move.point) === '2,0';
    assert.equal(move.type, move.point === null ? 'pass' : 'move');
    close(move.score, d ? 1 : 0); close(move.margin, (d ? 1 : -1) / 9);
    assert.equal(move.visits, 1); assert.equal(move.immediateTerminalWin === true, false);
    assert(Number.isFinite(move.prior));
    if (move.point === null) assert.equal(move.baseScore, -Infinity); else assert(Number.isFinite(move.baseScore));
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
    const phase = stats.anytimePhases[index], complete = stats.completedPhases[index], shallow = horizons[index] === 0;
    const expectedPoint = shallow ? rootPoints.G : rootPoints.D, expectedScore = shallow ? values.G : 1;
    assert.equal(phase.roots, 3); assert.equal(phase.evaluatedRoots, 3); assert.equal(phase.completed, true);
    assert.equal(phase.responsePolicies, 1); assert.deepEqual(phase.selectedPoint, expectedPoint);
    assert.equal(complete.roots, 3); assert.equal(complete.responsePolicies, 1);
    assert.deepEqual(complete.selectedPoint, expectedPoint);
    close(phase.selectedScore, expectedScore); close(complete.score, expectedScore);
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
    assert.deepEqual(sorted(packet.coveredRoots.map(key)), ['2,0', '6,0', 'PASS']);
    assert.deepEqual(packet.selectedAction, { type: 'move', point: rootPoints.D });
    assert.deepEqual(stats.selectedAction, packet.selectedAction);
    assert.deepEqual(stats.publishedCoverage, { evaluatedRoots: 3, rootCount: 3,
      completedComparisons: 2, fullRootCoverage: true });
  } else {
    assert.equal(Object.hasOwn(stats, 'publishedPacket'), false);
    assert.equal(Object.hasOwn(stats, 'comparisonCounts'), false);
  }
  // Equal terminal physical states do not imply equal history/counters, and
  // this checker makes no canonical-cache hit-count assertion.
  return stats;
}

/**
 * Future admitted runner only. Each rt must be the real same-side bound
 * GameEngine/AIEngine/Search/Fallback/Runtime closure plus AIStateProtocol.
 * multiplayerMoveFeatures must come from that SAME bound Search module.
 * Metadata/type checks cannot establish byte identity; the runner owns the
 * frozen source/fixture/policy manifest, supervision and overall budget gates.
 * No callback may fabricate native outcomes, moves, policy or Runtime stats.
 */
export async function checkHardEarlyGreedyCustom({ baselineRt, candidateRt, document,
  mediumPolicy, checkBudget, record }) {
  assert.equal(typeof checkBudget, 'function'); assert.equal(typeof record, 'function'); checkBudget();
  checkClosure(baselineRt); checkClosure(candidateRt); checkDocument(document);
  assert.equal(mediumPolicy.id, 'three-player-policy-v1');
  assert.equal(typeof mediumPolicy.score, 'undefined', 'Bound linear V1 asset, no custom scorer');
  assert.equal(mediumPolicy.weights.length, 16); assert(mediumPolicy.weights.every(Number.isFinite));
  assert.equal(mediumPolicy.temperature, 1);
  const receipts = [], coveredStates = new Set(), observedMetrics = new Map(), featureSamples = new Map();
  const persist = async receipt => {
    checkBudget(); checkJsonEvidence(receipt); await record(receipt); receipts.push(receipt); checkBudget();
  };
  for (const id of branchIds) {
    const branch = document.branches[id]; checkBudget();
    const engine = freshSource(baselineRt, document);
    const source = checkState(baselineRt, engine, document, 'source', checkBudget);
    coveredStates.add('source'); observedMetrics.set('source', source.metrics);
    let currentState = 'source', branchFeature = null;
    for (let index = 0; index < branch.actions.length; index++) {
      const action = branch.actions[index];
      const checked = checkAction(baselineRt, engine, document, action, currentState, index, checkBudget);
      currentState = action.to; coveredStates.add(currentState); observedMetrics.set(currentState, checked.metrics);
      if (checked.featureSample) {
        branchFeature = checked.featureSample; assert.equal(featureSamples.has(branchFeature.id), false);
        featureSamples.set(branchFeature.id, branchFeature);
      }
    }
    assert.equal(currentState, branch.terminalState); assert.equal(engine.gameOver, true);
    const terminal = document.states[currentState], outcome = branch.terminalOutcome;
    const winners = players.filter(player => terminal.areas[player] === Math.max(...Object.values(terminal.areas)));
    assert.deepEqual(winners, terminal.winners); assert.equal(engine.getWinner(), terminal.winner);
    close(winners.includes('BLACK') ? 1 / winners.length : 0, outcome.value);
    close((terminal.areas.BLACK - Math.max(terminal.areas.WHITE, terminal.areas.PURPLE)) / 36, fraction(outcome.margin));
    await persist({ kind: 'greedy-custom-native-branch', id, nativePassed: true,
      states: ['source', ...branch.actions.map(action => action.to)], explicitActions: 3, responsePlies: 2,
      areas: structuredClone(terminal.areas), winner: terminal.winner, terminalOutcome: structuredClone(outcome),
      expectedDefaultPolicyBranchFromBoundPolicy: branch.actualDefaultPolicyBranch,
      runtimeInternalActionTrace: false, responseFeatureSample: branchFeature,
      naturalReachability: 'NOT_CLAIMED', customStartOnly: true, strengthEvidence: false });
  }
  assert.deepEqual(sorted(coveredStates), sorted(stateIds));
  assert.deepEqual([...featureSamples.keys()], ['P40', 'P50']);
  const scores = Object.fromEntries([...featureSamples].map(([id, sample]) => [id,
    sample.features.reduce((sum, value, i) => sum + value * mediumPolicy.weights[i], 0) / mediumPolicy.temperature]));
  const w = mediumPolicy.weights, difference = scores.P40 - scores.P50;
  assert(w[1] > .61 && w[4] > .91 && w[5] > 1.31 && w[9] > .61 && w[14] < .20);
  close(difference, (w[1] + w[4] + w[5] + w[9] - w[14]) / 36); assert(difference > .09);
  const values = h0Values(document, observedMetrics);
  await persist({ kind: 'greedy-custom-feature-argmax', id: 'native-feature-argmax',
    modelId: mediumPolicy.id, scores, difference, selectedPoint: [4, 0],
    featureSamples: [...featureSamples.values()], h0Values: values, h0SelectedPoint: rootPoints.G,
    completeContinuationSelectedPoint: rootPoints.D,
    evidenceKind: 'recomputed-argmax-from-actual-native-features-and-bound-v1-weights',
    runtimeInternalActionTrace: false, customStartOnly: true, defaultCalibrationEvidence: false,
    greedyFailureEvidence: 'this-synthetic-custom-start-oracle-only', strengthEvidence: false });
  // Exactly two requests, each through its actual default factory. No direct
  // search constructor, horizon rewrite, response callback or fabricated base.
  for (const [side, rt, horizons] of [['baseline', baselineRt, [12, 24]], ['candidate', candidateRt, [0, 12, 24]]]) {
    checkBudget(); const engine = freshSource(rt, document);
    checkState(rt, engine, document, 'source', checkBudget);
    const medium = { policySpec: structuredClone(mediumPolicy), modelInfo: { id: mediumPolicy.id } };
    checkBudget(); const before = captureSource(rt, engine);
    let ai, moves;
    try {
      const created = rt.createHardRuntimeV2(engine, medium); ai = created.ai;
      const modelInfo = created.modelInfo;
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
      moves = ai.getTopMoves(engine, 'BLACK', 5);
    } finally {
      // MUST immediately precede any native legality probe. Such a probe can
      // legitimately replace edge Set references while restoring its state.
      checkSourceIsolation(rt, engine, before);
    }
    checkBudget(); const candidate = side === 'candidate';
    const stats = checkRuntimeResult(ai, moves, horizons, candidate, values), encodings = [];
    const ranking = rankingForReceipt(moves, '/ranking', encodings);
    const packet = candidate ? structuredClone(stats.publishedPacket) : null;
    if (packet) packet.ranked = rankingForReceipt(stats.publishedPacket.ranked, '/publishedPacket/ranked', encodings);
    await persist({ kind: 'greedy-custom-runtime-request', id: side, actualFactoryRequest: true,
      modelId: mediumPolicy.id, timeMs: 650, topN: 5, horizons,
      anytimePhases: structuredClone(stats.anytimePhases), completedPhases: structuredClone(stats.completedPhases),
      completedRootComparisons: stats.completedRootComparisons,
      comparisonCounts: candidate ? structuredClone(stats.comparisonCounts) : null,
      publishedPacket: packet, nonFiniteNumberEncodings: encodings,
      baselineAbsentStatsRepresentedAsNull: candidate ? [] : ['comparisonCounts', 'publishedPacket'],
      ranking, sourceUnchanged: true, immediateTerminalWin: false,
      greedyFailureEvidence: 'this-synthetic-custom-start-oracle-only', runtimeInternalActionTrace: false,
      customStartOnly: true, defaultCalibrationEvidence: false, strengthEvidence: false, timingQualification: false });
  }
  assert.deepEqual(receipts.map(receipt => receipt.id), [...branchIds, 'native-feature-argmax', 'baseline', 'candidate']);
  return { status: 'PASS_GREEDY_CUSTOM_ORACLE_UNITS', units: receipts.length, receipts,
    actualFactoryRequests: 2, greedyFailureEvidence: 'this-synthetic-custom-start-oracle-only',
    wholeSuiteResult: false, executionAdmission: false, defaultCalibrationEvidence: false,
    strengthEvidence: false, timingQualification: false, customStartOnly: true, naturalReachability: 'NOT_CLAIMED' };
}
