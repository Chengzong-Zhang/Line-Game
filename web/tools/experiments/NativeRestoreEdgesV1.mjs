// Isolated derivative of NativeEdgeGeometryV1.mjs, parent SHA256:
// ee1d98a1046ee1a5165a0db03db79bda91d4f810a58843fcd8403e51d0ceaccf
// Same bounded geometry cache for cleanup, connectivity and restoration.
// No occupancy, edge membership, legality, history or crawl result is cached.
import { GameEngine, PointState } from '../../web前端/GameEngine.js';

export function installNativeRestoreEdges(engine, { maximumEntries = 2048 } = {}) {
  if (!Number.isInteger(maximumEntries) || maximumEntries < 1) throw new Error('Invalid edge geometry limit');
  const methods = ['_cleanupBrokenEdges', '_getOpponentConnectedPieces', '_getState',
    'getLinePoints', 'canConnect', 'isValidPosition', '_restoreEdges', '_setState',
    '_getOpponents', '_getPlayerStates', '_getEdges', 'canConnectWithBlocking'];
  for (const name of methods) {
    if (engine[name] !== GameEngine.prototype[name]) throw new Error(`Native restore geometry requires native ${name}`);
  }
  const shape = engine.boardShape, size = engine.gridSize, positions = engine.validPositions;
  const edges = new Map(), stats = { calls: 0, hits: 0, misses: 0, evictions: 0 };
  const guard = receiver => {
    if (receiver !== engine || engine.boardShape !== shape || engine.gridSize !== size
      || engine.validPositions !== positions || engine._getState !== GameEngine.prototype._getState
      || engine.getLinePoints !== GameEngine.prototype.getLinePoints
      || engine.canConnect !== GameEngine.prototype.canConnect
      || engine.isValidPosition !== GameEngine.prototype.isValidPosition)
      throw new Error('Native restore geometry contract changed');
  };
  const compile = edge => {
    stats.calls++;
    const cached = edges.get(edge);
    if (cached) { stats.hits++; return cached; }
    stats.misses++;
    const [a, b] = edge.split('|');
    const parse = key => key.split(',').map(Number);
    const start = parse(a), end = parse(b), points = engine.getLinePoints(start, end);
    const keys = points.map(p => `${p[0]},${p[1]}`);
    const compiled = { a, b, keys, start, end, points };
    if (edges.size >= maximumEntries) { edges.delete(edges.keys().next().value); stats.evictions++; }
    edges.set(edge, compiled);
    return compiled;
  };
  engine._cleanupBrokenEdges = function(player) {
    guard(this);
    const { node, line } = this._getPlayerStates(player), edgeSet = this._getEdges(player);
    for (const edge of [...edgeSet]) {
      if (!compile(edge).keys.every(key => {
        const state = this.grid.get(key);
        return state === node || state === line;
      })) edgeSet.delete(edge);
    }
  };
  engine._getOpponentConnectedPieces = function(opponent) {
    guard(this);
    const { node } = this._getPlayerStates(opponent), initial = this._getInitialPosition(opponent);
    if (this._getState(initial) !== node) return new Set();
    this._cleanupBrokenEdges(opponent);
    const edgeSet = this._getEdges(opponent), adjacency = new Map();
    for (const edge of edgeSet) {
      const { a, b } = compile(edge);
      if (!adjacency.has(a)) adjacency.set(a, []);
      if (!adjacency.has(b)) adjacency.set(b, []);
      adjacency.get(a).push(b); adjacency.get(b).push(a);
    }
    const initialKey = `${initial[0]},${initial[1]}`, aliveNodes = new Set([initialKey]), queue = [initialKey];
    for (let head = 0; head < queue.length; head++) {
      for (const next of adjacency.get(queue[head]) ?? []) {
        if (!aliveNodes.has(next)) { aliveNodes.add(next); queue.push(next); }
      }
    }
    const alive = new Set(aliveNodes);
    for (const edge of edgeSet) {
      const { a, b, keys } = compile(edge);
      if (aliveNodes.has(a) && aliveNodes.has(b)) for (const key of keys) alive.add(key);
    }
    return alive;
  };
  engine._restoreEdges = function(player, edgesSnapshot) {
    guard(this);
    if (this._setState !== GameEngine.prototype._setState
      || this._getOpponents !== GameEngine.prototype._getOpponents
      || this._getPlayerStates !== GameEngine.prototype._getPlayerStates
      || this._getEdges !== GameEngine.prototype._getEdges
      || this.canConnectWithBlocking !== GameEngine.prototype.canConnectWithBlocking)
      throw new Error('Native restoration methods changed');
    const { node, line } = this._getPlayerStates(player), edgeSet = this._getEdges(player);
    const opponentStates = this._getOpponents(player).flatMap(opponent => {
      const states = this._getPlayerStates(opponent);
      return [states.node, states.line];
    });
    for (const edge of edgesSnapshot) {
      if (edgeSet.has(edge)) continue;
      const { a, b, start, end, points, keys } = compile(edge);
      if (this.grid.get(a) !== node || this.grid.get(b) !== node) continue;
      if (!this.canConnect(start, end)) continue;
      const writes = [];
      let blocked = false;
      // Inspect the complete line before any write. The original helper first
      // rejects any interior enemy, then writes endpoints and empty interiors.
      // Native line points are unique; collecting empty indices is equivalent
      // to rereading them after the read-only blocker scan.
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (key === a || key === b) { writes.push(i); continue; }
        const state = this.grid.get(key);
        if (opponentStates.includes(state)) { blocked = true; break; }
        if (state === PointState.EMPTY) writes.push(i);
      }
      if (blocked) continue;
      for (const i of writes) {
        // Keep unchanged endpoint writes as well as their original ordering:
        // native _setState must retain the same move-probe undo semantics.
        this._setState(points[i], keys[i] === a || keys[i] === b ? node : line);
      }
      edgeSet.add(edge);
    }
  };
  return { stats, get size() { return edges.size; } };
}
