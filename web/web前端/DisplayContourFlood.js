// The contour solver uses an isolated triangular lattice. One 32-bit word
// holds a whole row of the common workspaces, including both ends of a seam
// chart after it has been translated into this local coordinate system.
export function createDisplayContourFlood(engine) {
  const size = engine.gridSize;
  if (engine.boardShape !== "triangle" || size > 32) return null;
  const valid = new Int32Array(size + 2);
  const boundary = new Int32Array(size + 2);
  const open = new Int32Array(size + 2);
  for (let y = 0; y < size; y++) {
    const width = size - y;
    valid[y + 1] = 0xffffffff >>> (32 - width);
    boundary[y + 1] = y === 0 ? valid[1] : 1 | (1 << (width - 1));
  }
  const { validPositions, _keyToIdx: indices } = engine;
  return polygon => {
    open.set(valid);
    for (const [x, y] of polygon) {
      if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x + y < size) {
        open[y + 1] &= ~(1 << x);
      }
    }
    // Keep each result independent. The caller can query an earlier
    // candidate while evaluating another wall on the same workspace.
    const water = new Int32Array(size + 2);
    let step = 1, changed;
    do {
      changed = false;
      for (let row = step === 1 ? 1 : size; row >= 1 && row <= size; row += step) {
        // From the row above, axial neighbors arrive at x or x-1.
        // From the row below they arrive at x or x+1.
        const above = water[row - 1], below = water[row + 1];
        let dry = open[row] & ~water[row];
        let seeds = dry & (boundary[row] | above | (above >>> 1) | below | (below << 1));
        if (!seeds) continue;
        changed = true;
        // A horizontal run is connected. Clear its lowest contiguous group
        // of set bits at once and flood the entire run if any seed reaches it.
        while (seeds) {
          const rest = dry & (dry + (dry & -dry));
          const run = dry ^ rest;
          if (run & seeds) {
            water[row] |= run;
            seeds &= ~run;
          }
          dry = rest;
        }
      }
      step = -step;
    } while (changed);
    let count = 0;
    for (let row = 1; row <= size; row++) {
      let bits = valid[row] & ~water[row];
      while (bits) { bits &= bits - 1; count++; }
    }
    return {
      size: count,
      has(key) {
        const index = indices.get(key);
        if (index === undefined) return false;
        const [x, y] = validPositions[index];
        return (water[y + 1] & (1 << x)) === 0;
      },
    };
  };
}
