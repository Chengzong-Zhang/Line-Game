// Isolated local-loop rewrite of multiplayerMetrics. No state/geometry cache,
// shared scratch, state-code coercion, candidate cap or feature-formula change.
export function multiplayerMetricsLoopV2(engine) {
  const n = engine.validPositions.length, owner = new Int8Array(n).fill(-1);
  const colors = engine.activePlayers, count = colors.length, result = {};
  const stateOwner = new Map(), nodes = new Array(count), metrics = new Array(count);
  for (let i = 0; i < count; i++) {
    const player = colors[i], states = engine._getPlayerStates(player);
    stateOwner.set(states.node, i); stateOwner.set(states.line, i);
    nodes[i] = states.node;
    metrics[i] = result[player] = { nodes: 0, coverage: 0, reach: 0, frontier: 0 };
  }
  for (let i = 0; i < n; i++) {
    // Keep the engine accessor and Map's exact key semantics. Unknown states,
    // including states belonging to an inactive player, remain unowned.
    const state = engine._getState(engine.validPositions[i]), player = stateOwner.get(state);
    if (player === undefined) continue;
    const metric = metrics[player];
    owner[i] = player; metric.coverage++; metric.reach++;
    metric.nodes += Number(state === nodes[player]);
  }
  const seen = new Uint8Array(n), queue = new Int32Array(n);
  for (let start = 0; start < n; start++) {
    if (owner[start] >= 0 || seen[start]) continue;
    let tail = 1, mask = 0; queue[0] = start; seen[start] = 1;
    for (let head = 0; head < tail; head++) {
      let neighborsMask = 0;
      for (const next of engine._adjIdxList[queue[head]]) {
        if (owner[next] >= 0) neighborsMask |= 1 << owner[next];
        else if (!seen[next]) { seen[next] = 1; queue[tail++] = next; }
      }
      mask |= neighborsMask;
      for (let i = 0; i < count; i++) {
        if (neighborsMask & (1 << i)) metrics[i].frontier++;
      }
    }
    for (let i = 0; i < count; i++) {
      if (mask & (1 << i)) metrics[i].reach += tail;
    }
  }
  return result;
}
