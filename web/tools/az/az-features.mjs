// LIFELINE AZ-v1 structure-aware features (isolated, unadmitted).
// Read-only on the live engine: never mutates grid, edges, history or caches.
// Scope: classic two-player triangle, territory-v3, root-v1. Fast index-based
// re-implementations are verified against the native engine in
// web/tools/az/tests/verify-az-features.mjs (area sets, structure losses).
import { GameEngine } from '../../web前端/GameEngine.js';

export const AZ_FEATURE_VERSION = 'az-features-v1';
export const NODE_FEATURES = 20;
export const GLOBAL_FEATURES = 12;
export const RELATIONS = 5; // geo, own edge, opp edge, own line-membership, opp line-membership

export const PRODUCT_RULES = Object.freeze({
  gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', protectionRule: 'duel-first-unprotected-v1', deferTerritoryUpdates: true,
});

export function newProductEngine(size = 11) {
  const engine = new GameEngine({ ...PRODUCT_RULES, gridSize: size });
  engine._isReplayingBatch = true;
  return engine;
}

const geometryCache = new Map();
/** Fixed per-board geometry: keys, adjacency, boundary, geo pairs and edge line cache. */
export function geometry(engine) {
  const id = `${engine.boardShape}|${engine.gridSize}|${engine.playerCount}`;
  let g = geometryCache.get(id);
  if (g) return g;
  const n = engine.validPositions.length;
  const keys = engine.validPositions.map(p => `${p[0]},${p[1]}`);
  const adj = engine._adjIdxList.map(a => Int16Array.from(a));
  const boundary = new Uint8Array(n);
  for (const i of engine._boundaryIdxs) boundary[i] = 1;
  const geoPairs = [];
  for (let i = 0; i < n; i++) for (const j of adj[i]) if (i < j) geoPairs.push(i, j);
  g = { id, n, keys, keyToIdx: new Map(keys.map((k, i) => [k, i])), adj, boundary,
    boundaryIdxs: Int16Array.from(engine._boundaryIdxs), geoPairs: Int16Array.from(geoPairs),
    xy: engine.validPositions.map(p => [p[0], p[1]]), edgeLines: new Map(), size: engine.gridSize };
  // Rays along the three connection lines (x const, y const, x+y const), nearest point first.
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
  g.rays = g.xy.map(([x, y]) => dirs.map(([dx, dy]) => {
    const ray = [];
    for (let k = 1; ; k++) { const j = g.keyToIdx.get(`${x + k * dx},${y + k * dy}`); if (j === undefined) break; ray.push(j); }
    return Int16Array.from(ray);
  }));
  geometryCache.set(id, g);
  return g;
}

/** Parse a native logical edge key "x,y|x,y" into endpoint indices and line vertex indices. */
function edgeLine(engine, g, key) {
  let line = g.edgeLines.get(key);
  if (line) return line;
  const parts = key.split('|');
  if (parts.length !== 2) throw new Error('Malformed logical edge');
  const a = g.keyToIdx.get(parts[0]), b = g.keyToIdx.get(parts[1]);
  if (a === undefined || b === undefined || a === b) throw new Error('Invalid logical edge endpoint');
  const pa = g.xy[a], pb = g.xy[b];
  const points = engine.getLinePoints(pa, pb);
  const verts = Int16Array.from(points.map(p => g.keyToIdx.get(`${p[0]},${p[1]}`)));
  const straight = points.length === Math.max(Math.abs(pa[0] - pb[0]), Math.abs(pa[1] - pb[1])) + 1
    && verts.every(v => v !== undefined && v >= 0);
  line = { a, b, verts, straight };
  g.edgeLines.set(key, line);
  return line;
}

/** Current per-index point states (Int8Array). */
export function readStates(engine, g = geometry(engine)) {
  const s = new Int8Array(g.n);
  for (let i = 0; i < g.n; i++) s[i] = engine.grid.get(g.keys[i]);
  return s;
}

/** Exact index-based v3 area (owned nodes/lines plus enemy-free covered cavities). */
export function v3Area(g, states, own, enemy) {
  const n = g.n, water = new Uint8Array(n), queue = new Int16Array(n);
  let qlen = 0;
  const owned = i => states[i] === own.node || states[i] === own.line;
  for (const i of g.boundaryIdxs) if (!owned(i) && !water[i]) { water[i] = 1; queue[qlen++] = i; }
  for (let qi = 0; qi < qlen; qi++) for (const j of g.adj[queue[qi]]) if (!owned(j) && !water[j]) { water[j] = 1; queue[qlen++] = j; }
  const inArea = new Uint8Array(n), seen = new Uint8Array(n);
  let area = 0;
  for (let i = 0; i < n; i++) if (owned(i)) { inArea[i] = 1; area++; }
  for (let i = 0; i < n; i++) {
    if (inArea[i] || water[i] || seen[i]) continue;
    let len = 0, head = 0, enemyInside = false;
    queue[len++] = i; seen[i] = 1;
    while (head < len) {
      const c = queue[head++];
      if (states[c] === enemy.node || states[c] === enemy.line) enemyInside = true;
      for (const j of g.adj[c]) if (!owned(j) && !water[j] && !seen[j]) { seen[j] = 1; queue[len++] = j; }
    }
    if (!enemyInside) for (let k = 0; k < len; k++) { inArea[queue[k]] = 1; area++; }
  }
  return { area, inArea };
}

/** Index-based equivalent of native-root-structure-analysis-v1 point failures for one player. */
export function structure(engine, g, states, player) {
  const ps = engine._getPlayerStates(player), n = g.n;
  const isNode = new Uint8Array(n);
  let nodeCount = 0;
  for (let i = 0; i < n; i++) if (states[i] === ps.node) { isNode[i] = 1; nodeCount++; }
  const paths = [];
  for (const key of engine._getEdges(player)) {
    const line = edgeLine(engine, g, key);
    if (!line.straight || !isNode[line.a] || !isNode[line.b]) continue;
    let intact = true;
    for (const v of line.verts) if (states[v] !== ps.node && states[v] !== ps.line) { intact = false; break; }
    if (intact) paths.push(line);
  }
  const incident = Array.from({ length: n }, () => []);
  paths.forEach((p, id) => { incident[p.a].push(id); incident[p.b].push(id); });
  const roots = [];
  for (const r of engine.getRoots(player)) {
    const i = g.keyToIdx.get(`${r[0]},${r[1]}`);
    if (i !== undefined && isNode[i]) roots.push(i);
  }
  const mark = new Int32Array(n), queue = new Int16Array(n), removed = new Uint8Array(paths.length);
  let epoch = 0;
  const reach = (removedNode) => {
    epoch++;
    let len = 0;
    for (const r of roots) if (r !== removedNode && mark[r] !== epoch) { mark[r] = epoch; queue[len++] = r; }
    for (let h = 0; h < len; h++) {
      const c = queue[h];
      for (const id of incident[c]) {
        if (removed[id]) continue;
        const p = paths[id], nx = p.a === c ? p.b : p.a;
        if (nx !== removedNode && mark[nx] !== epoch) { mark[nx] = epoch; queue[len++] = nx; }
      }
    }
    return len;
  };
  const baseCount = reach(-1);
  const baseEpoch = epoch, inBase = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (mark[i] === baseEpoch) inBase[i] = 1;
  const through = Array.from({ length: n }, () => []);
  paths.forEach((p, id) => { for (const v of new Set(p.verts)) through[v].push(id); });
  const loss = new Float32Array(n), pathCount = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    if (!isNode[v] && through[v].length === 0) continue;
    pathCount[v] = through[v].length;
    for (const id of through[v]) removed[id] = 1;
    const after = reach(isNode[v] ? v : -1);
    for (const id of through[v]) removed[id] = 0;
    loss[v] = baseCount - after - (isNode[v] && inBase[v] ? 1 : 0);
  }
  return { paths, loss, pathCount, nodeCount, baseCount, isNode };
}

function protectedFrom(engine, g, player) {
  // Points where `player` may not place (adjacent to a protected opponent root).
  const mask = new Uint8Array(g.n);
  for (const opp of engine.activePlayers) {
    if (opp === player) continue;
    if (engine.protectionRule === 'duel-first-unprotected-v1' && engine.playerCount === 2
      && engine.boardShape === 'triangle' && opp === engine.startPlayer) continue;
    for (const r of engine.getRoots(opp)) {
      const ri = g.keyToIdx.get(`${r[0]},${r[1]}`);
      if (ri !== undefined) for (const j of g.adj[ri]) mask[j] = 1;
    }
  }
  return mask;
}

/** Necessary (not sufficient) legality filter; full legality is checked by native play. */
function pseudoLegal(g, states, me, opp, prot) {
  const out = new Uint8Array(g.n);
  for (let i = 0; i < g.n; i++) {
    const s = states[i];
    if (prot[i]) continue;
    if (s === opp.line) { out[i] = 1; continue; } // attack: three-point limitation exempt
    if (s !== 0 && s !== me.line) continue; // own line points are occupiable too
    let adjNodes = 0, bad = false;
    for (const j of g.adj[i]) if (states[j] === me.node) {
      adjNodes++;
      for (const k of g.adj[j]) if (k !== i && states[k] === me.node) { bad = true; break; }
    }
    if (adjNodes >= 2 || bad) continue;
    out[i] = 1;
  }
  // Native placement must connect to an own node along a line without an
  // intervening opponent node/line (own points do not block).
  for (let i = 0; i < g.n; i++) {
    if (!out[i]) continue;
    let connects = false;
    for (const ray of g.rays[i]) {
      for (const j of ray) {
        const s = states[j];
        if (s === me.node) { connects = true; break; }
        if (s === opp.node || s === opp.line) break;
      }
      if (connects) break;
    }
    if (!connects) out[i] = 0;
  }
  return out;
}

const clip1 = x => (x > 1 ? 1 : x);

/**
 * Encode the live engine from the current actor's perspective.
 * Returns typed feature arrays, relation pair lists, pseudo-legal masks,
 * exact v3 areas and a bounded structural heuristic value in [-1, 1].
 */
export function encodePosition(engine) {
  const g = geometry(engine), n = g.n;
  const actor = engine.currentPlayer, enemy = engine.activePlayers.find(p => p !== actor);
  const me = engine._getPlayerStates(actor), op = engine._getPlayerStates(enemy);
  const states = readStates(engine, g);
  const myArea = v3Area(g, states, me, op), opArea = v3Area(g, states, op, me);
  const mySt = structure(engine, g, states, actor), opSt = structure(engine, g, states, enemy);
  const protMe = protectedFrom(engine, g, actor), protOp = protectedFrom(engine, g, enemy);
  const legalMe = pseudoLegal(g, states, me, op, protMe), legalOp = pseudoLegal(g, states, op, me, protOp);
  const rootKeys = p => new Set(engine.getRoots(p).map(r => g.keyToIdx.get(`${r[0]},${r[1]}`)));
  const myRoots = rootKeys(actor), opRoots = rootKeys(enemy);
  const F = NODE_FEATURES, nodes = new Float32Array(n * F);
  const scale = g.size - 1;
  let worstVuln = 0, bestAttack = 0;
  for (let i = 0; i < n; i++) {
    const s = states[i], o = i * F;
    let adjMe = 0, adjOp = 0;
    for (const j of g.adj[i]) { if (states[j] === me.node) adjMe++; else if (states[j] === op.node) adjOp++; }
    nodes[o] = s === 0 ? 1 : 0;
    nodes[o + 1] = s === me.node ? 1 : 0;
    nodes[o + 2] = s === me.line ? 1 : 0;
    nodes[o + 3] = s === op.node ? 1 : 0;
    nodes[o + 4] = s === op.line ? 1 : 0;
    nodes[o + 5] = myRoots.has(i) ? 1 : 0;
    nodes[o + 6] = opRoots.has(i) ? 1 : 0;
    nodes[o + 7] = g.xy[i][0] / scale;
    nodes[o + 8] = g.xy[i][1] / scale;
    nodes[o + 9] = g.boundary[i];
    nodes[o + 10] = legalMe[i];
    nodes[o + 11] = legalOp[i];
    nodes[o + 12] = clip1(mySt.loss[i] / 8);
    nodes[o + 13] = clip1(opSt.loss[i] / 8);
    nodes[o + 14] = clip1(mySt.pathCount[i] / 3);
    nodes[o + 15] = clip1(opSt.pathCount[i] / 3);
    nodes[o + 16] = myArea.inArea[i];
    nodes[o + 17] = opArea.inArea[i];
    nodes[o + 18] = clip1(adjMe / 3);
    nodes[o + 19] = clip1(adjOp / 3);
    // Cuts are placements on enemy line points (attack exemption) outside protection.
    if (s === me.line && !protOp[i] && mySt.loss[i] > worstVuln) worstVuln = mySt.loss[i];
    if (s === op.line && legalMe[i] && opSt.loss[i] > bestAttack) bestAttack = opSt.loss[i];
  }
  const glob = new Float32Array(GLOBAL_FEATURES);
  glob[0] = myArea.area / n; glob[1] = opArea.area / n; glob[2] = (myArea.area - opArea.area) / 30;
  glob[3] = mySt.nodeCount / 30; glob[4] = opSt.nodeCount / 30;
  glob[5] = clip1(worstVuln / 10); glob[6] = clip1(bestAttack / 10);
  glob[7] = Math.min(engine.consecutiveSkips, 1); glob[8] = actor === engine.startPlayer ? 1 : 0;
  glob[9] = clip1(engine.turnCount / 80);
  let myMob = 0, opMob = 0;
  for (let i = 0; i < n; i++) { myMob += legalMe[i]; opMob += legalOp[i]; }
  glob[10] = clip1(myMob / 40); glob[11] = clip1(opMob / 40);
  const pairs = (paths) => { const out = []; for (const p of paths) out.push(p.a, p.b); return Int16Array.from(out); };
  const membership = (paths) => {
    const out = [];
    for (const p of paths) for (let k = 1; k < p.verts.length - 1; k++) out.push(p.verts[k], p.a, p.verts[k], p.b);
    return Int16Array.from(out);
  };
  const relations = [g.geoPairs, pairs(mySt.paths), pairs(opSt.paths), membership(mySt.paths), membership(opSt.paths)];
  // Gen-0 bootstrap heuristic: area difference, one-ply cut pressure (node losses ~2 area
  // points each) and suffocation (a side without placements is auto-skipped).
  const raw = (myArea.area - opArea.area) + 2 * (0.6 * bestAttack - 0.4 * worstVuln)
    + (opMob === 0 ? 12 : 0) - (myMob === 0 ? 12 : 0);
  const heuristic = Math.tanh(raw / 20);
  return { n, actor, enemy, nodes, glob, relations, legalMe, myArea: myArea.area, opArea: opArea.area,
    myInArea: myArea.inArea, opInArea: opArea.inArea, heuristic, bestAttack, worstVuln, myMob, opMob };
}

/** Final per-point owner codes for a terminal engine: 0 none, 1 = activePlayers[0], 2 = activePlayers[1]. */
export function finalOwnership(engine) {
  const g = geometry(engine), states = readStates(engine, g);
  const [p0, p1] = engine.activePlayers;
  const s0 = engine._getPlayerStates(p0), s1 = engine._getPlayerStates(p1);
  const a0 = v3Area(g, states, s0, s1), a1 = v3Area(g, states, s1, s0);
  let code = '';
  for (let i = 0; i < g.n; i++) code += a0.inArea[i] ? (a1.inArea[i] ? '3' : '1') : (a1.inArea[i] ? '2' : '0');
  return { code, areas: { [p0]: a0.area, [p1]: a1.area } };
}
