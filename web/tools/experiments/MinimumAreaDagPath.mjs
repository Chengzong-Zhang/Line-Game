// Isolated exact certificate, not used by the application or teacher.
// The caller must establish a complete convex unit triangular-lattice board.
// A successful result minimizes Pick area over ALL paths in the supplied DAG.
// Vertex-wall flood can enclose additional exterior pockets. Native validation
// must be successful AND its area must equal this lower bound before skipping.
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const unit = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]),
  Math.abs(a[0] + a[1] - b[0] - b[1])) === 1;

export function minimumAreaDagPath(points, bfs, source, target, arcIndices, {
  direction = 1, check = () => {},
} = {}) {
  if (![1, -1].includes(direction) || source === target || !Number.isInteger(bfs?.dist?.[target])
    || bfs.dist[target] < 1 || bfs.dist[source] !== 0 || !Array.isArray(arcIndices)
    || arcIndices.length < 2 || new Set(arcIndices).size !== arcIndices.length) return null;
  if (arcIndices[0] !== (direction === 1 ? target : source)
    || arcIndices.at(-1) !== (direction === 1 ? source : target)) return null;
  const validPoint = index => Number.isInteger(index) && index >= 0 && index < points.length
    && Array.isArray(points[index]) && points[index].length === 2 && points[index].every(Number.isSafeInteger);
  let fixedCross = 0;
  for (let i = 0; i < arcIndices.length; i++) {
    check();
    if (!validPoint(arcIndices[i])) return null;
    if (i) {
      if (!unit(points[arcIndices[i - 1]], points[arcIndices[i]])) return null;
      fixedCross += cross(points[arcIndices[i - 1]], points[arcIndices[i]]);
    }
  }
  const interior = new Set(arcIndices.slice(1, -1)), pending = [target], seen = new Set(pending);
  for (let at = 0; at < pending.length; at++) {
    check();
    const current = pending[at], predecessors = bfs.pred?.[current] ?? [];
    if (!validPoint(current) || interior.has(current) || !Number.isInteger(bfs.dist[current])
      || bfs.dist[current] < 0 || !Array.isArray(predecessors)
      || (current !== source && !predecessors.length) || (current === source && predecessors.length)
      || new Set(predecessors).size !== predecessors.length) return null;
    for (const previous of predecessors) {
      if (!validPoint(previous) || bfs.dist[previous] !== bfs.dist[current] - 1
        || !unit(points[previous], points[current])) return null;
      if (!seen.has(previous)) { seen.add(previous); pending.push(previous); }
    }
  }
  if (!seen.has(source)) return null;
  // Disjoint unit lattice arcs prove every closed completion simple. The
  // shoelace extrema are additive shortest-DAG dynamic programs, not bounds
  // obtained by dropping paths or limiting candidate counts.
  const extrema = new Map([[source, { low: 0, high: 0 }]]);
  for (const current of pending.slice().sort((a, b) => bfs.dist[a] - bfs.dist[b])) {
    check(); if (current === source) continue;
    let low = Infinity, high = -Infinity;
    for (const previous of bfs.pred[current]) {
      const prior = extrema.get(previous), edge = cross(points[previous], points[current]);
      if (!prior || !Number.isSafeInteger(edge)) return null;
      low = Math.min(low, prior.low + edge); high = Math.max(high, prior.high + edge);
    }
    if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high)) return null;
    extrema.set(current, { low, high });
  }
  const bounds = extrema.get(target);
  const lower = fixedCross + (direction === 1 ? bounds.low : -bounds.high);
  const upper = fixedCross + (direction === 1 ? bounds.high : -bounds.low);
  // A sign-changing interval needs a different discrete optimization. Refuse
  // instead of assuming an attainable zero or using a continuous relaxation.
  if (!Number.isSafeInteger(lower) || !Number.isSafeInteger(upper) || (lower <= 0 && upper >= 0)) return null;
  const extreme = lower > 0 ? (direction === 1 ? 'low' : 'high') : (direction === 1 ? 'high' : 'low');
  const pathReversed = [target], orderKey = [];
  while (pathReversed.at(-1) !== source) {
    check(); const current = pathReversed.at(-1), goal = extrema.get(current)[extreme];
    const ordinal = bfs.pred[current].findIndex(previous => extrema.get(previous)[extreme]
      + cross(points[previous], points[current]) === goal);
    if (ordinal < 0) return null;
    // Native enumeration recursively visits predecessors in this exact order.
    // The first attaining predecessor recursively gives the earliest minimizer.
    orderKey.push(ordinal); pathReversed.push(bfs.pred[current][ordinal]);
  }
  const perimeter = arcIndices.length - 1 + bfs.dist[target];
  const signedDoubleArea = fixedCross + direction * bounds[extreme];
  const minimumPickCoveredPoints = (Math.abs(signedDoubleArea) + perimeter) / 2 + 1;
  if (perimeter < 3 || !Number.isSafeInteger(minimumPickCoveredPoints)) return null;
  return { path: pathReversed.reverse(), orderKey, minimumPickCoveredPoints, signedDoubleArea,
    perimeter, dagVertices: seen.size, pathCross: bounds[extreme] };
}

export function certifiesNativeMinimum(certificate, validatedNativeArea) {
  return certificate !== null && Number.isSafeInteger(validatedNativeArea)
    && validatedNativeArea === certificate.minimumPickCoveredPoints;
}

export function compareNativePathOrder(a, b) {
  for (let i = 0; i < Math.min(a.orderKey.length, b.orderKey.length); i++)
    if (a.orderKey[i] !== b.orderKey[i]) return a.orderKey[i] - b.orderKey[i];
  return a.orderKey.length - b.orderKey.length;
}
