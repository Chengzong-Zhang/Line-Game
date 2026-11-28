// Private search engines only. Cache geometry, never legality or board contents.
import { GameEngine } from '../../web前端/GameEngine.js';

export function installSearchLineGeometryCache(engine, { maximumEntries = 2048 } = {}) {
  if (!Number.isInteger(maximumEntries) || maximumEntries < 1) throw new Error('Invalid geometry cache limit');
  if (engine.getLinePoints !== GameEngine.prototype.getLinePoints
    || engine.canConnect !== GameEngine.prototype.canConnect
    || engine.isValidPosition !== GameEngine.prototype.isValidPosition)
    throw new Error('Search geometry cache requires native geometry methods');
  const original = engine.getLinePoints, lines = new Map();
  const shape = engine.boardShape, size = engine.gridSize, positions = engine.validPositions;
  const stats = { calls: 0, hits: 0, misses: 0, evictions: 0 };
  engine.getLinePoints = function(start, end) {
    // These fields never change within a native isolated search. Fail closed
    // if a future adapter attempts to repurpose that engine for another board.
    if (this !== engine || this.boardShape !== shape || this.gridSize !== size || this.validPositions !== positions
      || this.canConnect !== GameEngine.prototype.canConnect || this.isValidPosition !== GameEngine.prototype.isValidPosition)
      throw new Error('Search geometry changed while cached');
    stats.calls++;
    const a = `${start[0]},${start[1]}`, b = `${end[0]},${end[1]}`;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (lines.has(key)) { stats.hits++; return lines.get(key); }
    stats.misses++;
    // Native callers only iterate these coordinates. Protect the cached arrays
    // so an accidental mutation cannot corrupt another future rule probe.
    const points = Object.freeze(original.call(this, start, end).map(point => Object.freeze(point)));
    if (lines.size >= maximumEntries) { lines.delete(lines.keys().next().value); stats.evictions++; }
    lines.set(key, points);
    return points;
  };
  return { stats, get size() { return lines.size; } };
}
