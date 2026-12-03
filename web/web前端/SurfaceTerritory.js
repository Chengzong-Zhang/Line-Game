const asEntries = (value) => value instanceof Map ? value.entries() : Object.entries(value ?? {});

function valuesForKey(source, key) {
  if (source instanceof Map) return source.get(key) ?? [];
  return source?.[key] ?? [];
}

function uniqueIds(value, label, allowed) {
  if (!Array.isArray(value) && !(value instanceof Set)) {
    throw new TypeError(label + " must be an array or Set.");
  }
  const result = [];
  const seen = new Set();
  for (const id of value) {
    if (typeof id !== "string") throw new TypeError(label + " contains a non-string sample ID.");
    if (!allowed.has(id)) throw new Error("UNKNOWN_SAMPLE:" + id);
    if (seen.has(id)) throw new Error("DUPLICATE_SAMPLE:" + id);
    seen.add(id);
    result.push(id);
  }
  return result;
}

function playerCoverage(position, playerId, allowed) {
  const direct = valuesForKey(position.ownedSampleIdsByPlayer, playerId);
  if (direct.length) return uniqueIds(direct, "ownedSampleIdsByPlayer." + playerId, allowed);
  const detail = valuesForKey(position.samplesByPlayer, playerId);
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    const nodes = detail.nodeSampleIds ?? [];
    const lines = detail.lineSampleIds ?? [];
    return uniqueIds([...nodes, ...lines], "samplesByPlayer." + playerId, allowed);
  }
  return [];
}

function allEnemyCoverage(position, playerId, allowed) {
  const result = new Set();
  const direct = position.ownedSampleIdsByPlayer;
  if (direct) {
    for (const [owner, values] of asEntries(direct)) {
      if (owner === playerId) continue;
      for (const id of uniqueIds(values, "ownedSampleIdsByPlayer." + owner, allowed)) result.add(id);
    }
  }
  const detailed = position.samplesByPlayer;
  if (detailed) {
    for (const [owner, detail] of asEntries(detailed)) {
      if (owner === playerId || !detail || typeof detail !== "object") continue;
      for (const id of uniqueIds([...(detail.nodeSampleIds ?? []), ...(detail.lineSampleIds ?? [])],
        "samplesByPlayer." + owner, allowed)) result.add(id);
    }
  }
  return result;
}

function normalizeBoard(board) {
  if (!board || typeof board !== "object") throw new TypeError("board is required.");
  if (!Array.isArray(board.sampleIds) || board.sampleIds.length === 0) {
    throw new TypeError("board.sampleIds must be a non-empty array.");
  }
  const sampleIds = uniqueIds(board.sampleIds, "board.sampleIds", new Set(board.sampleIds));
  const indices = new Map(sampleIds.map((id, index) => [id, index]));
  const adjacency = sampleIds.map(id =>
    uniqueIds(valuesForKey(board.sampleAdjacency, id), "sampleAdjacency." + id, indices)
      .map(neighbor => indices.get(neighbor)));
  for (const [index, neighbors] of adjacency.entries()) {
    for (const neighbor of neighbors) {
      if (!adjacency[neighbor].includes(index)) {
        throw new Error("ASYMMETRIC_ADJACENCY:" + sampleIds[index] + ":" + sampleIds[neighbor]);
      }
    }
  }
  const realBoundary = new Uint8Array(sampleIds.length);
  for (const id of uniqueIds(board.realBoundarySampleIds ?? [], "realBoundarySampleIds", indices)) {
    realBoundary[indices.get(id)] = 1;
  }
  const weights = sampleIds.map(id => {
    const rawWeight = board.sampleWeights instanceof Map
      ? board.sampleWeights.get(id)
      : board.sampleWeights?.[id];
    const weight = rawWeight === undefined ? 1 : rawWeight;
    if (!Number.isFinite(weight) || weight <= 0) throw new Error("INVALID_SAMPLE_WEIGHT:" + id);
    return weight;
  });
  return { sampleIds, indices, adjacency, realBoundary, weights };
}

/**
 * Compute the approved discrete territory rule for a compiled topology board.
 * The input is read-only and contains canonical sample IDs, never display copies.
 */
export function computeTerritory(board, position, playerId) {
  return createTerritoryCalculator(board)(position, playerId);
}

// A game keeps one calculator for its immutable compiled board. The one-shot
// public entry above still observes changes to caller-supplied mutable boards.
export function createTerritoryCalculator(board) {
  let geometry;
  return (position, playerId) => {
    if (typeof playerId !== "string" || !playerId) throw new TypeError("playerId is required.");
    if (!position || typeof position !== "object") throw new TypeError("position is required.");
    geometry ??= normalizeBoard(board);
    return scorePosition(geometry, position, playerId);
  };
}

function scorePosition({ sampleIds: boardIds, indices, adjacency, realBoundary, weights }, position, playerId) {
  const ownedSampleIds = playerCoverage(position, playerId, indices);
  const enemies = allEnemyCoverage(position, playerId, indices);
  const seen = new Uint8Array(boardIds.length);
  const enemy = new Uint8Array(boardIds.length);
  for (const id of enemies) enemy[indices.get(id)] = 1;
  let area = 0;
  for (const id of ownedSampleIds) {
    const index = indices.get(id);
    if (enemy[index]) throw new Error("POSITION_OVERLAP:" + id);
    seen[index] = 1;
    area += weights[index];
  }
  const enclosedSampleIds = [];
  const components = [];
  const queue = new Int32Array(boardIds.length);
  for (let root = 0; root < boardIds.length; root++) {
    if (seen[root]) continue;
    seen[root] = 1;
    queue[0] = root;
    let length = 1;
    const sampleIds = [];
    let weight = 0;
    let touchesRealBoundary = false;
    let containsEnemy = false;
    for (let cursor = 0; cursor < length; cursor++) {
      const index = queue[cursor];
      sampleIds.push(boardIds[index]);
      weight += weights[index];
      touchesRealBoundary ||= realBoundary[index] !== 0;
      containsEnemy ||= enemy[index] !== 0;
      for (const neighbor of adjacency[index]) {
        if (seen[neighbor]) continue;
        seen[neighbor] = 1;
        queue[length++] = neighbor;
      }
    }
    const counted = !touchesRealBoundary && !containsEnemy;
    if (counted) {
      area += weight;
      enclosedSampleIds.push(...sampleIds);
    }
    components.push({
      sampleIds,
      weight,
      touchesRealBoundary,
      containsEnemy,
      counted,
    });
  }

  return {
    area,
    ownedSampleIds,
    enclosedSampleIds,
    components,
  };
}
