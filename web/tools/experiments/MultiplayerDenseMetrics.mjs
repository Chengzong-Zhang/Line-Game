// Isolated exact-integer replacement for multiplayerMetrics; no application
// module imports this experiment. Geometry-only keys never cache board state.
const geometryKeys = new WeakMap();
function keysFor(engine) {
  let cached = geometryKeys.get(engine);
  if (!cached || cached.positions !== engine.validPositions) {
    cached = { positions: engine.validPositions,
      keys: engine.validPositions.map(point => `${point[0]},${point[1]}`) };
    geometryKeys.set(engine, cached);
  }
  return cached.keys;
}

export function denseMultiplayerMetrics(engine) {
  const keys = keysFor(engine), n = keys.length, colors = engine.activePlayers;
  const owner = new Int8Array(n).fill(-1), seen = new Uint8Array(n), queue = new Int32Array(n);
  const ownerByState = new Map(), nodeByOwner = [], metrics = [], result = {};
  for (let i = 0; i < colors.length; i++) {
    const states = engine._getPlayerStates(colors[i]);
    ownerByState.set(states.node, i); ownerByState.set(states.line, i); nodeByOwner.push(states.node);
    const value = { nodes: 0, coverage: 0, reach: 0, frontier: 0 };
    metrics.push(value); result[colors[i]] = value;
  }
  for (let i = 0; i < n; i++) {
    const state = engine.grid.get(keys[i]), player = ownerByState.get(state);
    if (player === undefined) continue;
    owner[i] = player;
    const metric = metrics[player];
    metric.coverage++; metric.reach++;
    if (state === nodeByOwner[player]) metric.nodes++;
  }
  const adjacency = engine._adjIdxList;
  for (let start = 0; start < n; start++) {
    if (owner[start] >= 0 || seen[start]) continue;
    let tail = 1, componentMask = 0; queue[0] = start; seen[start] = 1;
    for (let head = 0; head < tail; head++) {
      let neighboringPlayers = 0;
      for (const next of adjacency[queue[head]]) {
        const player = owner[next];
        if (player >= 0) neighboringPlayers |= 1 << player;
        else if (!seen[next]) { seen[next] = 1; queue[tail++] = next; }
      }
      componentMask |= neighboringPlayers;
      // Each empty cell contributes once to each adjacent player's frontier.
      // Iterate only the set bits, preserving the original integer counts.
      while (neighboringPlayers) {
        const bit = neighboringPlayers & -neighboringPlayers;
        metrics[31 - Math.clz32(bit)].frontier++;
        neighboringPlayers ^= bit;
      }
    }
    while (componentMask) {
      const bit = componentMask & -componentMask;
      metrics[31 - Math.clz32(bit)].reach += tail;
      componentMask ^= bit;
    }
  }
  return result;
}
