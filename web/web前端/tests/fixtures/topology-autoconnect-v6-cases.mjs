import assert from 'node:assert/strict';

export const TORUS_CROSSING_OPENING = ['cv:6', 'cv:34', 'cv:16', 'cv:8'];
export const TORUS_CROSSING_MOVE = 'cv:9';

export function runTopologyAutoconnectChecks({ GameEngine, createSurfacePreset, enumerateConnections,
  physicalPathKey, compileBoardOrThrow, createTopologyStartingDefinition }) {
  const rows = [];
  for (const strategy of ['simple-rays-v5', 'simple-rays-v6']) {
    const definition = createSurfacePreset('torus', { gridSize: 7 });
    definition.topology.movementStrategy = strategy;
    const game = new GameEngine({ boardDefinition: definition });
    for (const point of TORUS_CROSSING_OPENING) assert.equal(game.playMove(point).success, true);
    const before = game.encodeTopologyState();
    const expected = strategy === 'simple-rays-v6';
    assert.equal(game._evaluateMove(TORUS_CROSSING_MOVE).legal, expected);
    assert.equal(game.getLegalMoves().some(move => move.vertexId === TORUS_CROSSING_MOVE), expected);
    assert.deepEqual(game.encodeTopologyState(), before, 'legality/highlighting preserves complete state');
    assert.equal(game.playMove(TORUS_CROSSING_MOVE).success, expected);
    if (expected) {
      const added = [...game.topologyPaths.BLACK.values()].find(path =>
        path.startVertexId === TORUS_CROSSING_MOVE && path.endVertexId === 'cv:6');
      assert.deepEqual(added?.vertices, ['cv:9', 'cv:10', 'cv:11', 'cv:6']);
      assert.equal(game.getStateAt('cv:11'), game._getPlayerStates('BLACK').line);
      const roundTrip = new GameEngine({ boardDefinition: definition });
      const state = game.encodeTopologyState();
      assert.equal(roundTrip.restoreTopologyState(state), true);
      assert.deepEqual(roundTrip.encodeTopologyState(), state);
      assert.deepEqual(roundTrip.getScoreboard(), game.getScoreboard());
      assert.equal(roundTrip.restoreTopologyState(before), true, 'undo restores the complete earlier position');
      assert.deepEqual(roundTrip.encodeTopologyState(), before);
      assert.equal(roundTrip.playMove(TORUS_CROSSING_MOVE).success, true, 'replaying after undo reproduces the move');
      assert.deepEqual(roundTrip.encodeTopologyState(), state);
    } else {
      assert.deepEqual(game.encodeTopologyState(), before, 'old rules retain the historical rejection');
    }
    rows.push({ preset: 'torus', strategy, missingMoveAccepted: expected });
  }

  for (const strategy of ['simple-rays-v5', 'simple-rays-v6']) {
    const definition = createSurfacePreset('mobius', { gridSize: 7 });
    definition.topology.movementStrategy = strategy;
    definition.startingVertices.WHITE = 'v:0,1';
    const game = new GameEngine({ boardDefinition: definition });
    assert.equal(game.playMove('cv:12').success, true);
    const expectedPaths = strategy === 'simple-rays-v6' ? 2 : 1;
    assert.equal(game.topologyPaths.BLACK.size, expectedPaths,
      'distinct straight routes may share a friendly interior point in v6');
    const saved = game.encodeTopologyState();
    const restored = new GameEngine({ boardDefinition: definition });
    assert.equal(restored.restoreTopologyState(saved), true);
    assert.deepEqual(restored.encodeTopologyState(), saved);
    if (strategy === 'simple-rays-v6') {
      assert.ok([...game.topologyPaths.BLACK.values()].every(path => path.vertices.includes('cv:6')));
      assert.equal(game.playMove('cv:6').success, true, 'an enemy cut may strike both crossing routes');
      assert.equal(game.topologyPaths.BLACK.size, 0);
      assert.equal(game.getStateAt('cv:12'), 0, 'the node loses every intact root path after the cut');
      assert.equal(game.getStateAt('cv:0'), game._getPlayerStates('BLACK').node, 'the permanent root survives');
      const afterCut = game.encodeTopologyState();
      assert.equal(restored.restoreTopologyState(afterCut), true);
      assert.deepEqual(restored.encodeTopologyState(), afterCut);
    }
    rows.push({ preset: 'mobius', strategy, pathsAfterPlacement: expectedPaths });
  }

  const cylinder = createSurfacePreset('cylinder', { gridSize: 7 });
  cylinder.topology.movementStrategy = 'simple-rays-v6';
  const board = compileBoardOrThrow(cylinder);
  const id = raw => board.rawVertexToCanonical[raw];
  const source = id('v:1,2'), near = id('v:3,2'), far = id('v:5,2'), middle = id('v:2,2');
  const friendly = { coverageByPlayer: { BLACK: [near, far, middle] }, nodesByPlayer: { BLACK: [near, far] } };
  const connections = enumerateConnections(board, friendly, source, 'BLACK');
  assert.ok(connections.some(path => path.endVertexId === near && path.vertices.includes(middle)),
    'friendly line coverage does not block a straight ray');
  assert.ok(connections.every(path => !path.vertices.slice(1, -1).some(vertex => vertex === near || vertex === far)),
    'each ray ends at its first friendly node');
  const geometry = enumerateConnections(board, friendly, source, 'BLACK', { geometryOnly: true });
  assert.ok(geometry.some(path => path.endVertexId === far && path.vertices.slice(1, -1).includes(near)),
    'geometric reconstruction can identify a pre-existing ray through a nearer friendly node');
  const blocked = enumerateConnections(board, {
    coverageByPlayer: { BLACK: [near], WHITE: [middle] }, nodesByPlayer: { BLACK: [near] },
  }, source, 'BLACK');
  assert.ok(blocked.every(path => !path.vertices.includes(middle)), 'enemy elements still block rays');
  assert.deepEqual(enumerateConnections(board, { coverageByPlayer: { BLACK: [] } }, source, 'BLACK'), [],
    'one node never connects to itself');
  assert.equal(new Set(connections.map(path => physicalPathKey(board, path))).size, connections.length,
    'atlas aliases are deduplicated by complete physical path');

  const aliasDefinition = createSurfacePreset('cylinder', { gridSize: 5 });
  aliasDefinition.topology.movementStrategy = 'simple-rays-v6';
  aliasDefinition.startingVertices = { BLACK: 'v:1,0', WHITE: 'v:2,4' };
  const aliasGame = new GameEngine({ boardDefinition: aliasDefinition });
  assert.equal(aliasGame.playMove('v:0,0').success, true);
  const aliasSource = aliasGame._canonicalId('v:0,0');
  const aliasTarget = aliasGame._canonicalId('v:1,0');
  const aliasCandidates = enumerateConnections(aliasGame.compiledBoard,
    { coverageByPlayer: { BLACK: [aliasTarget] } }, aliasSource, 'BLACK', { geometryOnly: true });
  const saved = aliasGame.encodeTopologyState();
  const alias = aliasCandidates.find(path => !saved.ruleState.logicPaths.some(existing => existing.pathId === path.pathId)
    && saved.ruleState.logicPaths.some(existing => physicalPathKey(aliasGame.compiledBoard, existing)
      === physicalPathKey(aliasGame.compiledBoard, path)));
  assert.ok(alias, 'fixture contains two atlas descriptions of the same physical ray');
  const forged = structuredClone(saved);
  forged.ruleState.logicPaths.push({ owner: 'BLACK', ...alias });
  assert.throws(() => aliasGame.restoreTopologyState(forged), /Duplicate physical path/);
  assert.deepEqual(aliasGame.encodeTopologyState(), saved, 'invalid alias import preserves the active game');

  const players = ['BLACK', 'WHITE', 'PURPLE', 'GREEN', 'ORANGE', 'CYAN'];
  for (let playerCount = 2; playerCount <= 6; playerCount++) {
    const base = compileBoardOrThrow(createSurfacePreset('torus', { gridSize: 11 }));
    const definition = createTopologyStartingDefinition(base, { playerCount, countPerPlayer: 2 });
    const turnOrder = players.slice(0, playerCount).reverse();
    const settings = { boardDefinition: definition, playerCount, turnOrder, startPlayer: turnOrder[0] };
    const game = new GameEngine(settings);
    assert.ok(Object.values(game.initialRoots).every(roots => roots.length === 2));
    const initialRoots = structuredClone(game.initialRoots);
    for (let turn = 0; turn < 3 && !game.gameOver; turn++) {
      const moves = game.getLegalMoves();
      assert.ok(moves.length > 0);
      assert.equal(game.playMove(moves[turn % moves.length].vertexId).success, true);
      const state = game.encodeTopologyState();
      const restored = new GameEngine(settings);
      assert.equal(restored.restoreTopologyState(state), true);
      assert.deepEqual(restored.encodeTopologyState(), state);
      assert.deepEqual(restored.initialRoots, initialRoots);
      assert.deepEqual(restored.turnOrder, turnOrder);
    }
    rows.push({ preset: 'torus', strategy: 'simple-rays-v6', playerCount, rootsPerPlayer: 2,
      actions: game.turnCount });
  }
  return rows;
}
