// Each atlas face is a vertex of the dual graph. A seam joins its two edge
// occurrences even when their display endpoints are far apart.
export const displayEdgeKey = (a, b) => [a, b].sort().join("\0");

export function indexDisplayFaces(view) {
  const faces = view.faces ?? [];
  const occurrences = new Map(), localEdges = new Map();
  for (const [index, face] of faces.entries()) {
    const ids = face.copyIds ?? [];
    for (let i = 0; i < ids.length; i++) {
      const key = displayEdgeKey(ids[i], ids[(i + 1) % ids.length]);
      const item = { id: face.id + ":" + i, index, key };
      occurrences.set(item.id, item);
      if (!localEdges.has(key)) localEdges.set(key, []);
      localEdges.get(key).push(item);
    }
  }
  const seamMate = new Map();
  for (const pair of view.seamPairs ?? []) {
    seamMate.set(pair.edgeOccurrenceA, pair.edgeOccurrenceB);
    seamMate.set(pair.edgeOccurrenceB, pair.edgeOccurrenceA);
  }
  const groups = [], visited = new Set(), links = faces.map(() => []);
  for (const item of occurrences.values()) {
    const mate = occurrences.get(seamMate.get(item.id));
    const group = mate ? [item, mate] : localEdges.get(item.key);
    // Local groups already share the same array. A seam pair is encountered
    // twice and is identified by its first occurrence in lexical order.
    const identity = mate ? (item.id < mate.id ? item.id : mate.id) : group;
    if (visited.has(identity)) continue;
    visited.add(identity);
    const edge = groups.length;
    groups.push(group);
    for (const from of group) for (const to of group) {
      if (from.index !== to.index) links[from.index].push({ next: to.index, edge });
    }
  }
  return { faces, groups, links, localEdges, noRealBoundary: !(view.realBoundarySegments ?? []).length };
}

export function enclosedFaceRegions(graph, snapshot, player, playerIndex, played, copies, countedFaces) {
  const { faces, groups, links, noRealBoundary } = graph;
  const blocked = new Uint8Array(groups.length);
  const boundary = new Uint8Array(faces.length), wall = new Uint8Array(faces.length);
  for (let edge = 0; edge < groups.length; edge++) {
    const group = groups[edge];
    if (group.some(item => played.has(item.id))) {
      blocked[edge] = 1;
      for (const item of group) wall[item.index] = 1;
    } else if (group.length === 1) {
      // A real boundary is an escape only across an unplayed edge.
      boundary[group[0].index] = 1;
    }
  }
  const counted = new Set((snapshot.territories?.[player]?.components ?? [])
    .filter(component => component.counted).flatMap(component => component.sampleIds ?? []));
  const seen = new Uint8Array(faces.length), candidates = [];
  const ownNode = 1 + 2 * playerIndex, ownLine = ownNode + 1;
  let maxSize = 0;
  for (let root = 0; root < faces.length; root++) {
    if (seen[root]) continue;
    const stack = [root], component = [];
    let touchesWall = false, containsCounted = false, excluded = false, size = 0;
    seen[root] = 1;
    while (stack.length) {
      const index = stack.pop(), face = faces[index];
      size++;
      // Once an escape or enemy is known, this entire component is
      // unpaintable. Only visit its remaining links and count its faces.
      if (!excluded) {
        excluded = !!boundary[index] || (face.copyIds ?? []).some(id => {
          const state = snapshot.boardStates[copies.get(id)?.canonicalVertexId];
          return Number.isInteger(state) && state > 0 && state !== ownNode && state !== ownLine;
        });
        if (!excluded) {
          component.push(face);
          touchesWall ||= !!wall[index];
          containsCounted ||= counted.size > 0
            && (face.copyIds ?? []).some(id => counted.has(copies.get(id)?.canonicalVertexId));
        }
      }
      for (const { next, edge } of links[index]) {
        if (blocked[edge] || seen[next]) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    maxSize = Math.max(maxSize, size);
    if (!excluded && touchesWall) candidates.push({ component, containsCounted });
  }
  const regions = [];
  for (const { component, containsCounted } of candidates) {
    // On closed surfaces the largest component (including ties) cannot
    // establish an inside on size alone. Counted canonical samples can.
    if (noRealBoundary && !containsCounted
      && (component.length * 2 >= faces.length || component.length === maxSize)) continue;
    for (const face of component) {
      const vertices = (face.copyIds ?? []).map(id => copies.get(id));
      if (vertices.length !== 3 || !vertices.every(Boolean)) continue;
      if (containsCounted) countedFaces.add(face.id);
      regions.push({ player, faceId: face.id, chartId: vertices[0].chartId ?? "chart:0",
        kind: "face", polygon: vertices.map(vertex => [...vertex.coordinate]) });
    }
  }
  return regions;
}
