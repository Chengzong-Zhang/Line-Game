// Experimental exact cleanup within ONE native candidate enumeration.
// Baseline edge validity is shared; changed occupancy and new edges are always
// checked. No legality, history, connectivity, or board result survives it.
// Only the native visitPolicyCandidates flow with observational callbacks is
// supported. Direct in-place board/geometry edits and nested probes are not.
import { GameEngine } from '../../web前端/GameEngine.js';

export function withDeltaEdgeCleanup(engine, callback, diagnostics = {}) {
  const native = GameEngine.prototype;
  for (const method of ['_addNode', '_setState', 'getLinePoints', '_getState']) {
    if (engine[method] !== native[method]) throw new Error(`Delta edges require native ${method}`);
  }
  if (engine._moveProbeUndo) throw new Error('Delta edges require an enumeration boundary');
  const original = engine._cleanupBrokenEdges;
  const descriptor = Object.getOwnPropertyDescriptor(engine, '_cleanupBrokenEdges');
  const grid = engine.grid, players = engine.activePlayers, positions = engine.validPositions;
  const revision = engine.positionRevision, turn = engine.turnCount;
  const cache = new Map(), baseline = new Map(), byPoint = new Map();
  const states = new Map(players.map(player => [player, engine._getPlayerStates(player)]));
  const compile = edge => {
    if (!cache.has(edge)) {
      const endpoints = edge.split('|').map(key => key.split(',').map(Number));
      cache.set(edge, engine.getLinePoints(...endpoints).map(point => point.join(',')));
    }
    return cache.get(edge);
  };
  const intact = (edge, player) => {
    const { node, line } = states.get(player);
    return compile(edge).every(key => { const value = grid.get(key); return value === node || value === line; });
  };
  for (const player of players) {
    const valid = new Map(), index = new Map();
    for (const edge of engine._getEdges(player)) {
      valid.set(edge, intact(edge, player));
      for (const key of compile(edge)) {
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(edge);
      }
    }
    baseline.set(player, valid); byPoint.set(player, index);
  }
  Object.assign(diagnostics, { calls: 0, baselineEdges: [...baseline.values()].reduce((sum, set) => sum + set.size, 0),
    baselineInvalidEdges: [...baseline.values()].reduce((sum, edges) => sum + [...edges.values()].filter(value => !value).length, 0),
    invalidBaselineChecks: 0, skippedEdges: 0, checkedEdges: 0, newEdges: 0, dirtyEdges: 0, nativeCalls: 0 });
  engine._cleanupBrokenEdges = function(player) {
    if (this !== engine || this.grid !== grid || this.activePlayers !== players || this.validPositions !== positions
      || this.positionRevision !== revision || this.turnCount !== turn
      || this._addNode !== native._addNode || this._setState !== native._setState
      || this.getLinePoints !== native.getLinePoints || this._getState !== native._getState)
      throw new Error('Delta edges enumeration contract changed');
    const undo = this._moveProbeUndo;
    if (!undo || !baseline.has(player)) { diagnostics.nativeCalls++; return original.call(this, player); }
    diagnostics.calls++;
    const { node, line } = states.get(player), dirty = new Set(), index = byPoint.get(player);
    // Only a change in this player's occupancy can change edge intactness.
    // The undo map records the pre-probe value on the first native write.
    for (const [key, before] of undo) {
      const after = grid.get(key);
      if ((before === node || before === line) === (after === node || after === line)) continue;
      for (const edge of index.get(key) ?? []) dirty.add(edge);
    }
    const valid = baseline.get(player), edges = this._getEdges(player);
    diagnostics.dirtyEdges += dirty.size;
    for (const edge of [...edges]) {
      if (valid.get(edge) === true && !dirty.has(edge)) { diagnostics.skippedEdges++; continue; }
      diagnostics.checkedEdges++;
      if (!valid.has(edge)) diagnostics.newEdges++;
      else if (valid.get(edge) === false) diagnostics.invalidBaselineChecks++;
      if (!intact(edge, player)) edges.delete(edge);
    }
  };
  try { return callback(); }
  finally {
    if (descriptor) Object.defineProperty(engine, '_cleanupBrokenEdges', descriptor);
    else delete engine._cleanupBrokenEdges;
  }
}
