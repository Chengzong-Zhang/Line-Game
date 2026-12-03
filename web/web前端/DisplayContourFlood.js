// Display contours live on an isolated triangular lattice with six axial
// neighbors. Up to 32 columns fit in one word, including seam chart copies.
export function createDisplayContourFlood(engine) {
  const size = engine.gridSize;
  if (engine.boardShape !== "triangle" || size > 32) return null;
  const walls = new Int32Array(size + 2);
  const { validPositions, _keyToIdx: indices } = engine;
  return polygon => {
    walls.fill(0);
    let first = size + 1, last = 0;
    for (const [x, y] of polygon) {
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + y >= size) continue;
      const row = y + 1, bit = 1 << x;
      if (!walls[row]) {
        first = Math.min(first, row);
        last = Math.max(last, row);
      }
      walls[row] |= bit;
    }
    // The caller may retain this snapshot across subsequent contour trials.
    const covered = new Int32Array(walls);
    let firstGap = size + 1, lastGap = 0;
    for (let row = first + 1; row < last; row++) {
      // Beyond either end wall, an empty point can escape horizontally.
      // On the first and last wall rows it can escape vertically as well.
      const wall = walls[row];
      const between = -(wall & -wall) & (0xffffffff >>> Math.clz32(wall));
      if (!(between & ~wall)) continue;
      covered[row] = between;
      firstGap = Math.min(firstGap, row);
      lastGap = row;
    }
    // Only runs between walls could still be enclosed. Remove entire runs
    // reached from adjacent exterior rows, including diagonal axial steps.
    let step = 1, changed = firstGap <= lastGap;
    while (changed) {
      changed = false;
      for (let row = step > 0 ? firstGap : lastGap; row >= firstGap && row <= lastGap; row += step) {
        let gaps = covered[row] & ~walls[row];
        const above = ~covered[row - 1], below = ~covered[row + 1];
        let exits = gaps & (above | (above >>> 1) | below | (below << 1));
        while (exits) {
          const rest = gaps & (gaps + (gaps & -gaps));
          const run = gaps ^ rest;
          if (run & exits) {
            covered[row] ^= run;
            exits &= ~run;
            changed = true;
          }
          gaps = rest;
        }
      }
      step = -step;
    }
    let count = 0;
    for (let row = first; row <= last; row++) {
      // Population count in pairs, nibbles, then bytes of the row word.
      let bits = covered[row];
      bits -= (bits >>> 1) & 0x55555555;
      bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
      count += Math.imul((bits + (bits >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
    }
    return {
      size: count,
      has(key) {
        const index = indices.get(key);
        if (index === undefined) return false;
        const [x, y] = validPositions[index];
        return (covered[y + 1] & (1 << x)) !== 0;
      },
    };
  };
}
