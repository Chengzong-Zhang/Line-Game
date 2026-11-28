// Preparation only. This helper imports no game module and has no top-level run.
// A future independently admitted runner must supply the bound native closure.
// No source transformation, fixture execution, or native validation has occurred.
import assert from 'node:assert/strict';

const key = point => point.join(',');
const sorted = values => [...values].sort();
const fraction = value => value.numerator / value.denominator;
const sameNumber = (actual, expected) => assert(Math.abs(actual - expected) <= 1e-12,
  `Expected ${expected}, got ${actual}`);
const numericFields = ['turnCount', 'positionRevision', 'consecutiveSkips'];

function ref(document, pointer) {
  assert(typeof pointer === 'string' && pointer.startsWith('/'), 'Exact fixture JSON pointer');
  return pointer.slice(1).split('/').reduce((value, part) => {
    part = part.replaceAll('~1', '/').replaceAll('~0', '~');
    assert(Object.hasOwn(value, part), `Missing fixture reference ${pointer}`);
    return value[part];
  }, document);
}

function physical(document, board, spec) {
  const cells = new Map(), edges = Object.fromEntries(Object.keys(board.initialPositions).map(p => [p, new Set()]));
  const put = (point, state) => {
    assert(!cells.has(key(point)), `Duplicate fixture occupation ${point}`);
    cells.set(key(point), state);
  };
  assert.equal(spec.initialOccupationFromBoard, true);
  for (const [player, point] of Object.entries(board.initialPositions))
    put(point, document.coordinateContract.pointState[player + '_NODE']);
  for (const pointer of spec.blackRingRefs ?? []) {
    const ring = ref(document, pointer);
    for (const point of ring.blackNodes) put(point, document.coordinateContract.pointState.BLACK_NODE);
    for (const edge of ring.blackEdges) { assert(!edges.BLACK.has(edge)); edges.BLACK.add(edge); }
  }
  for (const [x, y, state] of spec.additionalOccupiedTriples) put([x, y], state);
  for (const [player, additions] of Object.entries(spec.additionalEdges)) {
    assert(edges[player]);
    for (const edge of additions) { assert(!edges[player].has(edge)); edges[player].add(edge); }
  }
  return { cells, edges, historyHashes: spec.historyHashes };
}

function fresh(rt, document, boardId) {
  const board = document.boards[boardId]; assert(board);
  const engine = new rt.GameEngine({ gridSize: board.gridSize, playerCount: board.playerCount,
    boardShape: board.boardShape, initialPositions: board.initialPositions,
    startPlayer: 'BLACK', rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
  assert.equal(engine.validPositions.length, board.boardPointCount);
  assert.deepEqual(engine.initialPositions, board.initialPositions);
  assert.deepEqual(engine.activePlayers, Object.keys(board.initialPositions));
  assert.equal(engine._isReplayingBatch, false);
  for (const method of ['playMove', 'skipTurn', '_evaluateMove', '_updateTerritories'])
    assert.equal(engine[method], rt.GameEngine.prototype[method]);
  return engine;
}

function assertPhysical(document, engine, boardId, spec) {
  const expected = physical(document, document.boards[boardId], spec);
  const occupied = [...engine.grid].filter(([, state]) => state !== 0);
  assert.deepEqual(occupied.sort(([a], [b]) => a.localeCompare(b)),
    [...expected.cells].sort(([a], [b]) => a.localeCompare(b)), 'Exact occupied set');
  for (const player of engine.activePlayers) assert.deepEqual(sorted(engine.edges[player]), sorted(expected.edges[player]));
  assert.deepEqual([...engine.historyHashes], expected.historyHashes, 'Independent literal history, including order');
}

function restoreSynthetic(rt, document, input) {
  const engine = fresh(rt, document, input.boardId), defaults = ref(document, input.defaultsRef);
  const shape = physical(document, document.boards[input.boardId], input);
  const grid = new Map(engine.validPositions.map(point => [key(point), 0]));
  for (const [point, state] of shape.cells) { assert(grid.has(point)); grid.set(point, state); }
  rt.restoreState(engine, { ...rt.saveState(engine), grid, edges: shape.edges,
    historyHashes: new Set(shape.historyHashes), resignedPlayers: new Set(defaults.resignedPlayers),
    currentPlayer: input.currentPlayer, gameOver: defaults.gameOver,
    turnCount: input.turnCount, positionRevision: input.positionRevision, consecutiveSkips: input.consecutiveSkips,
    territoryStateRevision: input.turnCount, territoryCacheRevision: -1,
    cachedTerritories: engine.cachedTerritories });
  assert.equal(engine.hasPendingTerritoryUpdate(), true);
  assertPhysical(document, engine, input.boardId, input);
  return engine;
}

function action(engine, spec) {
  assert.equal(engine.currentPlayer, spec.player);
  assert.equal(engine.gameOver, false);
  assert(['PASS', 'MOVE'].includes(spec.kind));
  if (spec.kind === 'MOVE') assert.equal(engine._evaluateMove(spec.point, spec.player).legal, true);
  const result = spec.kind === 'PASS' ? engine.skipTurn() : engine.playMove(spec.point);
  assert.equal(result.success, true); assert.equal(result.reason, null);
  return result;
}

function areas(rt, engine) {
  rt.GameEngine.prototype._updateTerritories.call(engine);
  return Object.fromEntries(engine.activePlayers.map(player => {
    const area = engine.cachedTerritories[player].area;
    assert(Number.isInteger(area) && area >= 0 && area <= engine.validPositions.length);
    return [player, area];
  }));
}

function assertTerminal(rt, engine, expected, before) {
  assert.equal(engine.gameOver, true);
  assert.deepEqual(areas(rt, engine), expected.areas, 'Independent constant areas');
  assert.equal(engine.getWinner(), expected.winner);
  const alive = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));
  const maximum = Math.max(...alive.map(p => expected.areas[p]));
  const winners = alive.filter(p => expected.areas[p] === maximum);
  assert.deepEqual(winners, expected.winners);
  // These arithmetic checks check the fixture's consistency. They do NOT
  // exercise candidate leaf/proof logic; the native-root callback below does.
  sameNumber(winners.includes(expected.actor) ? 1 / winners.length : 0, fraction(expected.value));
  sameNumber((expected.areas[expected.actor] - Math.max(0, ...alive.filter(p => p !== expected.actor)
    .map(p => expected.areas[p]))) / engine.validPositions.length, fraction(expected.margin));
  assert.equal(engine.currentPlayer, expected.actor);
  assert.equal(engine.turnCount, before.turnCount);
  assert.equal(engine.positionRevision, before.positionRevision + 1);
  assert.equal(engine.consecutiveSkips, before.consecutiveSkips + 1);
  assert.deepEqual(engine.grid, before.grid); assert.deepEqual(engine.edges, before.edges);
  assert.deepEqual(engine.historyHashes, before.historyHashes);
  for (const field of numericFields) if (Object.hasOwn(expected, field)) assert.equal(engine[field], expected[field]);
  if (Object.hasOwn(expected, 'historyLength')) assert.equal(engine.historyHashes.size, expected.historyLength);
}

/**
 * Future runner API. Requires an actual candidate native-root-control-flow
 * adapter, not an independent reducer. Its result is separately identified as
 * controlled-root correctness, never unrestricted AI work or performance.
 * Missing callback is a hard preparation blocker, never a silent skipped unit.
 */
export async function checkHardEarlyComparisonRules({ rt, document, checkNativeRoot, checkBudget, record }) {
  assert.equal(typeof checkNativeRoot, 'function', 'Real candidate native-root adapter required');
  assert.equal(typeof checkBudget, 'function'); assert.equal(typeof record, 'function');
  assert.equal(document.schema, 'lifeline-hard-early-comparison-v1-static-fixtures');
  assert.equal(document.syntheticScoringCases.length, 4); assert.equal(document.naturalTerminalCases.length, 9);
  assert.equal(document.superkoCases.length, 1);
  const ids = [...document.syntheticScoringCases, ...document.naturalTerminalCases, ...document.superkoCases].map(c => c.id);
  assert.equal(new Set(ids).size, 14);
  const receipts = [];
  const persist = async receipt => { checkBudget(); await record(receipt); receipts.push(receipt); };
  for (const c of [...document.syntheticScoringCases, ...document.naturalTerminalCases]) {
    checkBudget(); let engine;
    if (c.input) engine = restoreSynthetic(rt, document, c.input);
    else {
      engine = fresh(rt, document, c.freshConfiguration.boardId);
      for (let index = 0; index < c.prefixActions.length; index++) {
        checkBudget();
        const [kind, player, point, currentPlayer, turnCount, positionRevision, consecutiveSkips] = c.prefixActions[index];
        action(engine, { kind, player, point });
        assert.equal(engine.currentPlayer, currentPlayer); assert.equal(engine.turnCount, turnCount);
        assert.equal(engine.positionRevision, positionRevision); assert.equal(engine.consecutiveSkips, consecutiveSkips);
        assert.equal(engine.gameOver, false);
        const witness = c.noAutoSkipWitnessesAfterEachPrefixAction?.find(row => row.prefixActionIndex === index);
        if (witness) assert.equal(engine._evaluateMove(witness.point, witness.player).legal, true);
      }
      const input = c.inputBeforeRoot;
      assertPhysical(document, engine, input.boardId, ref(document, input.physicalStateRef));
      assert.equal(engine.currentPlayer, input.currentPlayer);
      for (const field of numericFields) assert.equal(engine[field], input[field]);
      for (const [player, point] of Object.entries(c.legalMoveWitnessesBeforeRoot))
        assert.equal(engine._evaluateMove(point, player).legal, true);
    }
    const before = rt.saveState(engine), serializedBefore = rt.protocol.serializeEngineState(engine);
    const callerKeys = Reflect.ownKeys(engine), callerDescriptors = Object.getOwnPropertyDescriptors(engine);
    const callerDeep = structuredClone({ ...engine }), callerPrototype = Object.getPrototypeOf(engine);
    // Adapter sees a live source, independently fixed expected outcome, and
    // the specified root. It must preserve this source; no native mock allowed.
    const proof = await checkNativeRoot({ engine, rootAction: c.rootAction, expected: c.expected, caseId: c.id });
    assert.deepEqual(Reflect.ownKeys(engine), callerKeys);
    assert.equal(Object.getPrototypeOf(engine), callerPrototype);
    for (const property of callerKeys) {
      const after = Object.getOwnPropertyDescriptor(engine, property), descriptor = callerDescriptors[property];
      for (const field of ['enumerable', 'configurable', 'writable', 'get', 'set', 'value'])
        assert.equal(after[field], descriptor[field], `Source reference/descriptor ${String(property)}.${field}`);
    }
    assert.deepEqual({ ...engine }, callerDeep);
    assert.deepEqual(rt.saveState(engine), before, 'Controlled candidate leaves source unchanged');
    assert.deepEqual(rt.protocol.serializeEngineState(engine), serializedBefore);
    assert.equal(proof.actualCandidateControlFlow, true); assert.equal(proof.nativeLeafExecuted, true);
    assert.equal(proof.nativeScoreMocked, false); assert.equal(proof.rootActionImmediatelyTerminal, true);
    assert.equal(proof.zeroComparisons, true, 'Controlled single root is not comparative work');
    assert.equal(proof.h0Leaf?.terminal, true, 'Native h0 itself must have completed terminal scoring');
    sameNumber(proof.h0Leaf.value, fraction(c.expected.value));
    sameNumber(proof.h0Leaf.margin, fraction(c.expected.margin));
    sameNumber(proof.value, fraction(c.expected.value)); sameNumber(proof.margin, fraction(c.expected.margin));
    const eligible = c.expected.winners.length === 1 && c.expected.winner === c.expected.actor
      && fraction(c.expected.value) === 1 && fraction(c.expected.margin) > 0 && engine.activePlayers.length >= 2;
    assert.equal(proof.immediateTerminalWin, eligible);
    action(engine, c.rootAction); assertTerminal(rt, engine, c.expected, before);
    await persist({ kind: 'rule-unit', id: c.id, provenance: c.provenance, nativePassed: true,
      areas: c.expected.areas, winner: c.expected.winner, candidateProof: proof,
      strengthEvidence: false, naturalReachability: c.naturalReachability });
  }
  for (const c of document.superkoCases) {
    checkBudget(); const engine = restoreSynthetic(rt, document, c.input), before = rt.saveState(engine);
    const result = engine._evaluateMove(c.rootAction.point, c.rootAction.player);
    assert.equal(result.legal, c.expected.evaluateMove.legal); assert.equal(result.reason, c.expected.evaluateMove.reason);
    const rejected = engine.playMove(c.rootAction.point);
    assert.equal(rejected.success, c.expected.playMove.success); assert.equal(rejected.reason, c.expected.playMove.reason);
    assert.deepEqual(rt.saveState(engine), before);
    assert.deepEqual(areas(rt, engine), c.expected.areas); assert.equal(engine.getWinner(), null);
    const control = restoreSynthetic(rt, document, c.input);
    assert.equal(control.historyHashes.delete(c.control.removeOnlyHistoryHash), true);
    assert.equal(control.historyHashes.size, before.historyHashes.size - 1);
    action(control, c.rootAction);
    assert.equal(control._computeStateHash(control.currentPlayer), c.control.expectedSuccessorHash);
    assert.equal([...control.historyHashes].at(-1), c.independentSuccessorHash);
    for (const field of ['currentPlayer', 'gameOver', ...numericFields])
      assert.equal(control[field], c.control['expected' + field[0].toUpperCase() + field.slice(1)]);
    assert.equal(control.historyHashes.size, c.control.expectedHistoryLength);
    assert.deepEqual(areas(rt, control), c.control.expectedAreas);
    await persist({ kind: 'rule-unit', id: c.id, provenance: c.provenance, nativePassed: true,
      rejectedBySuperko: true, controlPassed: true, strengthEvidence: false });
  }
  assert.deepEqual(receipts.map(row => row.id), ids);
  return { status: 'PASS_NATIVE_RULE_UNITS', units: receipts.length, receipts, strengthEvidence: false };
}
