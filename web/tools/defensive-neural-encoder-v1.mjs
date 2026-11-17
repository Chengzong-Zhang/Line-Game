// Browser-safe live-engine encoder. The caller supplies the native 17-feature
// action vectors; legality is rechecked against the full live engine history.
const check = (ok, message) => { if (!ok) throw new Error(message); };
export function encodeDefensiveNeuralPosition(e, moves, { testOnly = false } = {}) {
  check((testOnly ? e.gridSize === 5 : e.gridSize === 11) && e.boardShape === 'triangle' && e.playerCount === 2
    && e.rulesVersion === 'territory-v3' && e.rootMode === 'classic'
    && (testOnly || e.protectionRule === 'duel-first-unprotected-v1') && !e.gameOver,
  'Neural candidate supports only live product-rule g11 duel classic states');
  const n = e.validPositions.length;
  check(n === e.gridSize * (e.gridSize + 1) / 2, 'Unexpected board size');
  const actor = e.currentPlayer, enemy = e.activePlayers.find(p => p !== actor);
  const own = e._getPlayerStates(actor), other = e._getPlayerStates(enemy);
  const roots = [actor, enemy].map(p => new Set(e.getRoots(p).map(q => q.join(','))));
  const initial = [actor, enemy].map(p => new Set(e.initialRoots[p].map(q => q.join(','))));
  const nodes = e.validPositions.map(([x, y]) => {
    const k = `${x},${y}`, v = e.grid.get(k);
    return [Number(v === 0), Number(v === own.node), Number(v === own.line),
      Number(v === other.node), Number(v === other.line), Number(roots[0].has(k)),
      Number(roots[1].has(k)), Number(initial[0].has(k)), Number(initial[1].has(k)),
      x / (e.gridSize - 1), y / (e.gridSize - 1), Math.min(e.consecutiveSkips, 2) / 2,
      Number(actor === e.startPlayer)];
  });
  const relations = [e._adjIdxList.map(a => [...a]), ...[actor, enemy].map(player => {
    const adj = Array.from({ length: n }, () => []);
    const states = e._getPlayerStates(player);
    for (const edge of e.edges[player]) {
      const parts = edge.split('|');
      check(parts.length === 2, 'Malformed logical edge');
      const a = e._keyToIdx.get(parts[0]), b = e._keyToIdx.get(parts[1]);
      check(Number.isInteger(a) && Number.isInteger(b) && a !== b, 'Invalid logical edge endpoint');
      const first = e.validPositions[a], second = e.validPositions[b];
      const line = e.getLinePoints(first, second);
      // Match the native cleanup predicate without mutating the live engine;
      // endpoints must additionally remain actual nodes of this player.
      if (e._getState(first) !== states.node || e._getState(second) !== states.node
        || line.length !== Math.max(Math.abs(first[0] - second[0]), Math.abs(first[1] - second[1])) + 1
        || !line.every(p => [states.node, states.line].includes(e._getState(p)))) continue;
      adj[a].push(b); adj[b].push(a);
    }
    return adj.map(neighbors => neighbors.sort((a, b) => a - b));
  })];
  const legal = Array(n + 1).fill(false);
  const actions = Array.from({ length: n + 1 }, () => Array(17).fill(0));
  check(Array.isArray(moves), 'Missing native action features');
  for (const move of moves) {
    const i = move.point === null ? n : e._keyToIdx.get(move.point.join(','));
    check(Number.isInteger(i) && i >= 0 && i <= n && !legal[i], 'Invalid/duplicate action mapping');
    check(Array.isArray(move.features) && move.features.length === 17 && move.features.every(Number.isFinite)
      && move.features[16] === Number(move.point === null), 'Invalid action features');
    legal[i] = true; actions[i] = [...move.features];
  }
  const nativeLegal = new Set(e.getLegalMoves().map(move => e._keyToIdx.get(move.point.join(','))));
  check(legal[n] && nativeLegal.size === legal.filter(Boolean).length - 1
    && [...nativeLegal].every(i => Number.isInteger(i) && legal[i]), 'Action mask disagrees with native legality/PASS');
  return { size: e.gridSize, nodes, relations, legal, actions };
}
