// Experimental exact row flood with a deliberately conservative geometry gate.
// Keep RowTerritoryFlood.mjs unchanged: earlier diagnostics bind its byte hash.
// Callers must also retain the GameEngine native-method/coverage-oracle guards.
const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
const own = (object, key) => Object.getOwnPropertyDescriptor(object, key);
function plainDenseArray(value, length) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length !== length
    || Reflect.ownKeys(value).length !== length + 1) return false;
  for (let i = 0; i < length; i++) if (!own(value, String(i)) || !('value' in own(value, String(i)))) return false;
  return true;
}
function sameArray(actual, expected) {
  return plainDenseArray(actual, expected.length) && expected.every((value, i) => actual[i] === value);
}

// Geometry-only contract, reusable by isolated exact-pruning experiments.
// Native ordered positions, maps, row indices, adjacency and physical boundary
// must all agree. An unsupported/custom representation returns false; it never
// turns a mismatch into a different scoring algorithm.
export function hasNativeRowTerritoryGeometry(engine) {
    if (!engine || typeof engine !== 'object') return false;
    const size = engine.gridSize, shape = engine.boardShape;
    if (!Number.isInteger(size) || size < 5 || size > 15 || !['triangle', 'hexagon'].includes(shape)
      || !Number.isInteger(engine.playerCount) || engine.playerCount < 2 || engine.playerCount > 6
      || engine.rulesVersion !== 'territory-v2' || typeof engine._pointToIndex !== 'function') return false;
    const r = size - 1, extent = shape === 'hexagon' ? 2 * size - 1 : size;
    const expected = [], byKey = new Map(), rowOffsets = [];
    for (let y = 0; y < extent; y++) for (let x = 0; x < extent; x++) {
      const valid = shape === 'hexagon' ? x + y >= r && x + y <= 3 * r : x + y <= r;
      if (!valid) continue;
      rowOffsets[y] ??= expected.length - x;
      byKey.set(`${x},${y}`, expected.length); expected.push([x, y]);
    }
    const points = engine.validPositions, index = engine._keyToIdx;
    if (!plainDenseArray(points, expected.length) || !(index instanceof Map) || Object.getPrototypeOf(index) !== Map.prototype
      || index.entries !== Map.prototype.entries || index[Symbol.iterator] !== Map.prototype[Symbol.iterator]
      || index.size !== expected.length) return false;
    for (let i = 0; i < expected.length; i++) {
      if (!sameArray(points[i], expected[i]) || Object.is(points[i][0], -0) || Object.is(points[i][1], -0)) return false;
      const key = `${points[i][0]},${points[i][1]}`;
      if (Map.prototype.get.call(index, key) !== i || index.get(key) !== i) return false;
    }
    // Exact entry count alone does not exclude aliases with displaced keys.
    for (const [key, value] of Map.prototype.entries.call(index)) {
      if (typeof key !== 'string' || !Number.isInteger(value) || byKey.get(key) !== value) return false;
    }
    if (engine._rowIndexGridSize !== size || engine._rowIndexBoardShape !== shape
      || !sameArray(engine._rowIndexOffsets, rowOffsets)
      || engine._wallKeyWordCount !== Math.ceil(points.length / 32)) return false;
    const positions = engine.positionKeys;
    if (!(positions instanceof Set) || Object.getPrototypeOf(positions) !== Set.prototype || positions.size !== points.length
      || positions[Symbol.iterator] !== Set.prototype[Symbol.iterator]) return false;
    for (const key of Set.prototype.values.call(positions)) if (!byKey.has(key)) return false;
    // Native scalar scoring marks polygon walls through _pointToIndex when
    // row metadata is valid. Compare it with the map on all valid and adjacent
    // invalid coordinates, not merely the points used by a particular contour.
    for (let y = -1; y <= extent; y++) for (let x = -1; x <= extent; x++) {
      if (engine._pointToIndex([x, y]) !== (byKey.get(`${x},${y}`) ?? -1)) return false;
    }
    for (const point of [[0.5, 0], [0, 0.5], [NaN, 0], [0, Infinity], [999, 999]]) {
      if (engine._pointToIndex(point) !== -1) return false;
    }
    if (!plainDenseArray(engine._adjIdxList, points.length)) return false;
    const boundary = [];
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i];
      const neighbors = DIRECTIONS.map(([dx, dy]) => byKey.get(`${x + dx},${y + dy}`)).filter(next => next !== undefined);
      if (!sameArray(engine._adjIdxList[i], neighbors)) return false;
      if (neighbors.length < 6) boundary.push(i);
    }
    if (!sameArray(engine._boundaryIdxs, boundary)) return false;
    if (!Number.isInteger(engine._bfsEpoch) || engine._bfsEpoch < 0 || engine._bfsEpoch >= 0x7fffffff) return false;
    for (const field of ['_bfsQueue', '_bfsWall', '_bfsWater', '_bfsRequired']) {
      if (!(engine[field] instanceof Int32Array) || Object.getPrototypeOf(engine[field]) !== Int32Array.prototype
        || engine[field].length !== points.length) return false;
    }
    // No catch here: a deadline/cancellation thrown by a coordinate hook must
    // escape immediately rather than masquerading as unsupported geometry.
    return true;
}

export function createRowTerritoryFlood(engine) {
  if (!hasNativeRowTerritoryGeometry(engine)) return null;
  // The helper owns a geometry snapshot and only scalar results escape. Callers
  // create it once per synchronous raw-scoring call, never cache it across moves.
  const points = engine.validPositions.map(point => [...point]);
  const index = new Map(points.map((point, i) => [point.join(','), i]));
  const liveIndex = engine._keyToIdx, probeKey = points[0].join(',');
  const lookup = key => {
    if (engine._keyToIdx !== liveIndex) throw new Error('Row flood geometry changed during a raw scoring call');
    // Keep the caller's live get hook, including its every-64-lookup deadline.
    // A private Map alone would bypass the teacher/leaf cancellation contract.
    const value = liveIndex.get(key);
    if (value !== index.get(key)) throw new Error('Row flood coordinate index changed during a raw scoring call');
    return value;
  };
  const height = Math.max(...points.map(point => point[1])) + 1;
  const valid = new Uint32Array(height), boundary = new Uint32Array(height);
  for (const [x, y] of points) valid[y] |= 1 << x;
  for (const i of engine._boundaryIdxs) boundary[points[i][1]] |= 1 << points[i][0];
  const walls = new Uint32Array(height), open = new Uint32Array(height), water = new Uint32Array(height), required = new Uint32Array(height);
  const popcount = value => {
    value -= (value >>> 1) & 0x55555555;
    value = (value & 0x33333333) + ((value >>> 2) & 0x33333333);
    return (((value + (value >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  };
  return function area(polygon, friendlyKeys, enemyKeys) {
    lookup(probeKey);
    walls.fill(0); required.fill(0);
    for (const point of polygon) {
      const i = lookup(`${point[0]},${point[1]}`);
      if (i !== undefined) { const [x, y] = points[i]; walls[y] |= 1 << x; }
    }
    for (const key of friendlyKeys) {
      const i = lookup(key); if (i === undefined) return null;
      const [x, y] = points[i]; required[y] |= 1 << x;
    }
    for (let y = 0; y < height; y++) {
      open[y] = valid[y] & ~walls[y]; water[y] = boundary[y] & open[y];
      if (water[y] & required[y]) return null;
    }
    let changed;
    do {
      changed = false;
      for (let y = 0; y < height; y++) {
        // Row-bit propagation itself otherwise makes no coordinate reads.
        // Poll the same external hook so long floods cannot hide from it.
        lookup(probeKey);
        const above = y > 0 ? water[y - 1] : 0, below = y + 1 < height ? water[y + 1] : 0;
        let row = (water[y] | above | (above >>> 1) | below | (below << 1)) & open[y], previous;
        do { previous = row; row = (row | (row << 1) | (row >>> 1)) & open[y]; } while (row !== previous);
        if (row & required[y]) return null;
        if (row !== water[y]) { changed = true; water[y] = row; }
      }
    } while (changed);
    for (const key of enemyKeys) {
      const i = lookup(key);
      if (i !== undefined) { const [x, y] = points[i]; if (!(water[y] & (1 << x))) return null; }
    }
    let covered = 0;
    for (let y = 0; y < height; y++) covered += popcount(valid[y] & ~water[y]);
    return covered;
  };
}
