// Isolated simple-polygon lower bound. No approximation or candidate cap.
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const key = point => point.join(',');
const unit = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[0] + a[1] - b[0] - b[1])) === 1;

// Pick's lattice count needs the entire convex board, not arbitrary diagnostic
// geometry or an internal hole that native flood treats as an outside seed.
export function validPickGeometry(engine) {
  const n = engine.gridSize, hex = engine.boardShape === 'hexagon';
  if (!Number.isInteger(n) || n < 5 || n > 15 || (!hex && engine.boardShape !== 'triangle')) return false;
  const expected = new Map();
  for (let y = 0; y <= (hex ? 2 * (n - 1) : n - 1); y++)
    for (let x = 0; x <= (hex ? 2 * (n - 1) : n - 1); x++)
      if (hex ? x + y >= n - 1 && x + y <= 3 * (n - 1) : x + y <= n - 1) expected.set(`${x},${y}`, null);
  if (engine.validPositions.length !== expected.size || engine._keyToIdx.size !== expected.size) return false;
  for (const [i, point] of engine.validPositions.entries()) {
    if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isInteger) || !expected.has(key(point))
      || expected.get(key(point)) !== null || engine._keyToIdx.get(key(point)) !== i || engine._pointToIndex(point) !== i) return false;
    expected.set(key(point), i);
  }
  const boundary = [];
  for (const [i, [x, y]] of engine.validPositions.entries()) {
    const neighbors = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]
      .map(([dx, dy]) => expected.get(`${x + dx},${y + dy}`)).filter(value => value !== undefined);
    const actual = engine._adjIdxList[i];
    if (!actual || actual.length !== neighbors.length || new Set(actual).size !== actual.length || actual.some(index => !neighbors.includes(index))) return false;
    if (neighbors.length < 6) boundary.push(i);
  }
  return engine._boundaryIdxs.length === boundary.length && new Set(engine._boundaryIdxs).size === boundary.length
    && engine._boundaryIdxs.every(index => boundary.includes(index));
}

export function createPickAreaPruner(engine, bfs, source, target, arcA, arcB, statistics = null, geometryVerified = false) {
  if (statistics) statistics.contexts = (statistics.contexts ?? 0) + 1;
  if ((!geometryVerified && !validPickGeometry(engine)) || source === target || bfs.dist[target] < 1) return null;
  const points = engine.validPositions, ancestors = new Map(), intervals = new Map([[source, [0, 0]]]);
  const ancestorIndices = index => {
    if (!ancestors.has(index)) {
      const seen = new Set([index]), pending = [index];
      for (let at = 0; at < pending.length; at++) for (const previous of bfs.pred[pending[at]] ?? [])
        if (!seen.has(previous)) { seen.add(previous); pending.push(previous); }
      ancestors.set(index, seen);
    }
    return ancestors.get(index);
  };
  // Every actual DAG edge must be a forward unit lattice edge. The remaining
  // interval recurrence is then an exact extrema computation over this DAG.
  const entireDag = ancestorIndices(target);
  if (!entireDag.has(source)) return null;
  for (const current of entireDag) {
    if (!points[current] || (current !== source && !(bfs.pred[current]?.length))) return null;
    for (const previous of bfs.pred[current] ?? [])
      if (!points[previous] || bfs.dist[previous] !== bfs.dist[current] - 1 || !unit(points[previous], points[current])) return null;
  }
  const interval = index => {
    if (!intervals.has(index)) {
      let lower = Infinity, upper = -Infinity;
      for (const previous of bfs.pred[index] ?? []) {
        const [lo, hi] = interval(previous), edge = cross(points[previous], points[index]);
        lower = Math.min(lower, lo + edge); upper = Math.max(upper, hi + edge);
      }
      intervals.set(index, [lower, upper]);
    }
    return intervals.get(index);
  };
  const arcs = [arcA, arcB].map((arc, side) => {
    if (!Array.isArray(arc) || arc.length < 2 || !arc.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isInteger))) return null;
    const indices = arc.map(point => engine._keyToIdx.get(key(point)));
    if (indices.some(index => index === undefined) || new Set(indices).size !== indices.length) return null;
    if (indices[0] !== (side ? source : target) || indices.at(-1) !== (side ? target : source)) return null;
    let fixedCross = 0;
    for (let i = 1; i < arc.length; i++) { if (!unit(arc[i - 1], arc[i])) return null; fixedCross += cross(arc[i - 1], arc[i]); }
    const perimeter = arc.length - 1 + bfs.dist[target]; if (perimeter < 3) return null;
    return { interior: new Set(indices.slice(1, -1)), fixedCross, perimeter, direction: side ? -1 : 1 };
  });
  if (statistics) statistics.simpleArcs = (statistics.simpleArcs ?? 0) + arcs.filter(Boolean).length;
  if (arcs.every(arc => arc === null)) return null;
  return (index, reversedPath, sides, areaLimit) => {
    if (!areaLimit) return sides;
    if (![0, 1].some(side => (sides & (1 << side)) && arcs[side] && Number.isFinite(areaLimit(1 << side)))) return sides;
    let suffixCross = 0;
    for (let i = reversedPath.length - 1; i > 0; i--) suffixCross += cross(points[reversedPath[i]], points[reversedPath[i - 1]]);
    const remaining = ancestorIndices(index);
    const [lo, hi] = interval(index);
    for (let side = 0; side < 2; side++) {
      const bit = 1 << side, arc = arcs[side];
      if (!(sides & bit) || !arc || !Number.isFinite(areaLimit(bit))) continue;
      if (statistics) statistics.attemptedSides = (statistics.attemptedSides ?? 0) + 1;
      // A shortest path never repeats a vertex; disjointness from the fixed
      // arc except its two ends proves a simple polygon for every completion.
      if ([...arc.interior].some(vertex => remaining.has(vertex) || reversedPath.includes(vertex))) {
        if (statistics) statistics.intersectingSides = (statistics.intersectingSides ?? 0) + 1;
        continue;
      }
      if (statistics) statistics.eligibleSides = (statistics.eligibleSides ?? 0) + 1;
      const lower = arc.fixedCross + (side ? -hi - suffixCross : lo + suffixCross);
      const upper = arc.fixedCross + (side ? -lo - suffixCross : hi + suffixCross);
      const minimumAbsoluteCross = lower <= 0 && upper >= 0 ? 0 : Math.min(Math.abs(lower), Math.abs(upper));
      const lowerArea = (minimumAbsoluteCross + arc.perimeter) / 2 + 1;
      if (statistics) statistics.queries = (statistics.queries ?? 0) + 1;
      if (lowerArea >= areaLimit(bit)) {
        sides &= ~bit;
        if (statistics) statistics.prunedSides = (statistics.prunedSides ?? 0) + 1;
      }
    }
    return sides;
  };
}

const replaceOnce = (source, before, after) => {
  if (source.split(before).length !== 2) throw new Error(`Unexpected Pick source replacement: ${before.slice(0, 100)}`);
  return source.replace(before, after);
};

export function pickAreaEngineSource(source) {
  source = source.replaceAll('\r\n', '\n');
  source = `import { validPickGeometry, createPickAreaPruner } from ${JSON.stringify(import.meta.url)};\n${source}`;
  source = replaceOnce(source, 'sharedPaths = null, areaLimit = null) {', 'sharedPaths = null, areaLimit = null, pickContext = null) {');
  source = replaceOnce(source, '    const engine = this;\n    const reversedPath = [tgtIdx];',
    '    const pickPruner = pickContext ? createPickAreaPruner(this, bfsResult, srcIdx, tgtIdx, pickContext.arcA, pickContext.arcB, pickContext.statistics, true) : null;\n    const engine = this;\n    const reversedPath = [tgtIdx];');
  source = replaceOnce(source, '      if (index === srcIdx) {\n        if (sharedPaths) sharedPaths.emittedSides = sides;',
    '      if (pickPruner && reversedPath.length > 1 && counts.get(index) >= 16) {\n        sides = pickPruner(index, reversedPath, sides, areaLimit);\n        if (!sides) return;\n      }\n      if (index === srcIdx) {\n        if (sharedPaths) sharedPaths.emittedSides = sides;');
  source = replaceOnce(source, '    const useScalarValidation = useSharedValidation;',
    '    const useScalarValidation = useSharedValidation;\n    const pickGeometryValid = useSharedValidation && validPickGeometry(this);');
  source = replaceOnce(source, '              ) : null)\n            : this._iterateTerritoryPaths',
    '              ) : null, pickGeometryValid ? { arcA: [...currentPoly.slice(j), ...currentPoly.slice(0, i + 1)], arcB: currentPoly.slice(i, j + 1), statistics: this._pickAreaStatistics } : null)\n            : this._iterateTerritoryPaths');
  return source;
}
