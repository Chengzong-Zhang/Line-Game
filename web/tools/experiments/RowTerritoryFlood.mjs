// Experimental exact row-bit flood. Only use after validating native geometry.
// No application imports this module; no approximation or work/time cap.
export function createRowTerritoryFlood(engine) {
  const points = engine.validPositions;
  if (!points.every(([x, y]) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < 31 && y >= 0 && y < 31)) return null;
  const height = Math.max(...points.map(p => p[1])) + 1;
  const valid = new Uint32Array(height), boundary = new Uint32Array(height);
  for (const [x, y] of points) valid[y] |= 1 << x;
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
  const nativeBoundary = [];
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    const neighbors = directions.map(([dx, dy]) => engine._keyToIdx.get(`${x + dx},${y + dy}`)).filter(n => n !== undefined);
    if (neighbors.length !== engine._adjIdxList[i].length || neighbors.some(n => !engine._adjIdxList[i].includes(n))) return null;
    if (neighbors.length < 6) nativeBoundary.push(i);
  }
  if (nativeBoundary.length !== engine._boundaryIdxs.length || nativeBoundary.some(i => !engine._boundaryIdxs.includes(i))) return null;
  for (const i of nativeBoundary) boundary[points[i][1]] |= 1 << points[i][0];
  const walls = new Uint32Array(height), open = new Uint32Array(height), water = new Uint32Array(height), required = new Uint32Array(height);
  const popcount = value => {
    value -= (value >>> 1) & 0x55555555;
    value = (value & 0x33333333) + ((value >>> 2) & 0x33333333);
    return (((value + (value >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  };
  return function area(polygon, friendlyKeys, enemyKeys) {
    walls.fill(0); required.fill(0);
    for (const point of polygon) {
      const index = engine._keyToIdx.get(`${point[0]},${point[1]}`);
      if (index !== undefined) { const [x, y] = points[index]; walls[y] |= 1 << x; }
    }
    for (const key of friendlyKeys) {
      const index = engine._keyToIdx.get(key);
      if (index === undefined) return null;
      const [x, y] = points[index]; required[y] |= 1 << x;
    }
    for (let y = 0; y < height; y++) {
      open[y] = valid[y] & ~walls[y]; water[y] = boundary[y] & open[y];
      if (water[y] & required[y]) return null;
    }
    let changed;
    do {
      changed = false;
      // Each sweep includes every graph edge. A fixed point is exactly the
      // set reachable from the boundary through nonwall vertices.
      for (let y = 0; y < height; y++) {
        const above = y > 0 ? water[y - 1] : 0, below = y + 1 < height ? water[y + 1] : 0;
        let row = (water[y] | above | (above >>> 1) | below | (below << 1)) & open[y];
        let previous;
        do { previous = row; row = (row | (row << 1) | (row >>> 1)) & open[y]; } while (row !== previous);
        if (row & required[y]) return null;
        if (row !== water[y]) { changed = true; water[y] = row; }
      }
    } while (changed);
    for (const key of enemyKeys) {
      const index = engine._keyToIdx.get(key);
      if (index !== undefined) { const [x, y] = points[index]; if (!(water[y] & (1 << x))) return null; }
    }
    let covered = 0;
    for (let y = 0; y < height; y++) covered += popcount(valid[y] & ~water[y]);
    return covered;
  };
}
