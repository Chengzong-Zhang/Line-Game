// Isolated, per-enumeration optimization. Nothing survives a native probe set.
import { GameEngine } from '../../web前端/GameEngine.js';

// Reuse a baseline ray only when none of the cells read by that ray changed.
// The native probe undo map records every write, including attack cleanup and
// reconnection. Dirty rays and newly placed nodes still run the native scan.
export function withNativeProbeCrawl(engine, callback, stats = {}) {
  const native = GameEngine.prototype;
  for (const name of ['_connectAllCrawl', '_setState', '_evaluateMove', '_getCrawlRays'])
    if (engine[name] !== native[name]) throw new Error(`Probe crawl requires native ${name}`);
  if (engine._moveProbeUndo) throw new Error('Probe crawl cannot begin inside a move probe');
  const grid = engine.grid, shape = engine.boardShape, size = engine.gridSize;
  const baseline = new Map(grid), records = new Map(), dependencies = new Map();
  const descriptor = Object.getOwnPropertyDescriptor(engine, '_connectAllCrawl');
  Object.assign(stats, { calls: 0, reusedRays: 0, dirtyRays: 0, newNodeRays: 0, compiledRays: 0 });
  const key = point => `${point[0]},${point[1]}`;
  for (const player of engine.activePlayers) {
    const own = engine._getPlayerStates(player).node;
    const enemy = new Set(engine._getOpponents(player).flatMap(p => Object.values(engine._getPlayerStates(p))));
    const byNode = new Map(); records.set(player, byNode);
    for (const node of engine._getPlayerNodes(player)) {
      const rays = engine._getCrawlRays(node).map(ray => {
        const record = { ray, stop: -1, own: false };
        stats.compiledRays++;
        for (let index = 0; index < ray.length; index++) {
          const cell = ray[index], state = baseline.get(cell.key);
          if (!dependencies.has(cell.key)) dependencies.set(cell.key, []);
          dependencies.get(cell.key).push(record);
          if (enemy.has(state) || state === own) {
            record.stop = index; record.own = state === own; break;
          }
        }
        return record;
      });
      byNode.set(key(node), rays);
    }
  }
  engine._connectAllCrawl = function(player, knownNodes = null) {
    if (this !== engine || this.grid !== grid || this.boardShape !== shape || this.gridSize !== size
      || this._setState !== native._setState || this._evaluateMove !== native._evaluateMove
      || this._getCrawlRays !== native._getCrawlRays)
      throw new Error('Probe crawl contract changed');
    const undo = this._moveProbeUndo;
    // Native playMove calls outside _evaluateMove are intentionally untouched.
    if (!(undo instanceof Map)) return native._connectAllCrawl.call(this, player, knownNodes);
    stats.calls++;
    const dirty = new Set();
    for (const [changedKey, old] of undo) {
      if (old !== baseline.get(changedKey)) throw new Error('Probe baseline changed');
      if (this.grid.get(changedKey) !== old)
        for (const record of dependencies.get(changedKey) ?? []) dirty.add(record);
    }
    const { node: own, line } = this._getPlayerStates(player);
    const enemy = new Set(this._getOpponents(player).flatMap(p => Object.values(this._getPlayerStates(p))));
    const edges = this._getEdges(player), byNode = records.get(player);
    for (const node of knownNodes ?? this._getPlayerNodes(player)) {
      const cached = byNode.get(key(node));
      const rays = cached ? cached.map(record => record.ray) : this._getCrawlRays(node);
      for (let direction = 0; direction < rays.length; direction++) {
        const ray = rays[direction], record = cached?.[direction];
        let stop = -1;
        if (record && !dirty.has(record)) {
          stats.reusedRays++;
          if (record.own) stop = record.stop;
        } else {
          if (record) stats.dirtyRays++; else stats.newNodeRays++;
          for (let index = 0; index < ray.length; index++) {
            const state = this.grid.get(ray[index].key);
            if (enemy.has(state)) break;
            if (state === own) { stop = index; break; }
          }
        }
        if (stop < 0) continue;
        const edge = this._edgeKey(node, ray[stop].point);
        if (!edges.has(edge)) {
          for (let index = 0; index < stop; index++)
            if (this.grid.get(ray[index].key) === 0) this._setState(ray[index].point, line);
          edges.add(edge);
        }
      }
    }
  };
  try { return callback(); }
  finally {
    if (descriptor) Object.defineProperty(engine, '_connectAllCrawl', descriptor);
    else delete engine._connectAllCrawl;
  }
}
