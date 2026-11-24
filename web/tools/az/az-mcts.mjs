// LIFELINE AZ-v1 lean PUCT search (isolated, unadmitted).
// - Works on a private engine clone; the caller's engine is never mutated.
// - Each expanded node keeps a native replay snapshot, so a simulation costs one
//   restore + one native action + one evaluation (no replay from the root).
// - Child legality is lazy: pseudo-legal priors, native playMove decides; failures
//   are marked illegal. Root legality is exact (native getLegalMoves + PASS).
// - Terminal values come from the native winner (official v3 area).
import { GameEngine } from '../../web前端/GameEngine.js';
import { encodePosition, geometry } from './az-features.mjs';

export const AZ_SEARCH_VERSION = 'az-mcts-v1';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gamma(alpha, rnd) {
  if (alpha < 1) return gamma(alpha + 1, rnd) * Math.pow(rnd() || 1e-12, 1 / alpha);
  const d = alpha - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do {
      const u1 = rnd() || 1e-12, u2 = rnd();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rnd();
    if (u < 1 - 0.0331 * x * x * x * x || Math.log(u || 1e-12) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

export function cloneEngine(source) {
  const clone = new GameEngine({ gridSize: source.gridSize, playerCount: source.playerCount, boardShape: source.boardShape,
    startPlayer: source.startPlayer, ...(source.explicitTurnOrder ? { turnOrder: [...source.turnOrder] } : {}),
    initialPositions: source.hasCustomInitialPositions ? source.initialPositions : undefined, initialRoots: source.initialRoots,
    rootMode: source.rootMode, rootRulesVersion: source.rootRulesVersion, rulesVersion: source.rulesVersion,
    protectionRule: source.protectionRule, deferTerritoryUpdates: true });
  clone._restoreReplayState(source._captureReplayState());
  clone._isReplayingBatch = true;
  return clone;
}

export function terminalValueFor(engine, player) {
  const winner = engine.getWinner();
  return winner === 'DRAW' ? 0 : winner === player ? 1 : -1;
}

/**
 * Evaluator: (engine) -> { priors: Float32Array(n+1) over point indices + PASS (n),
 * value in [-1,1] for engine.currentPlayer, enc }.
 * netWeight blends network value with the structural heuristic (gen-0 uses 0 / no net).
 */
export function createEvaluator({ net = null, netWeight = 1, scoreWeight = 0.2, passPrior = 0.5 } = {}) {
  return engine => {
    const enc = encodePosition(engine), n = enc.n;
    const priors = new Float32Array(n + 1);
    let value;
    if (net) {
      const out = net.forward(enc);
      let max = out.logits[n];
      for (let i = 0; i < n; i++) if (enc.legalMe[i] && out.logits[i] > max) max = out.logits[i];
      let total = 0;
      for (let i = 0; i <= n; i++) {
        if (i < n && !enc.legalMe[i]) continue;
        const p = Math.exp(out.logits[i] - max); priors[i] = p; total += p;
      }
      for (let i = 0; i <= n; i++) priors[i] /= total;
      const u = (1 - scoreWeight) * out.value + scoreWeight * Math.tanh(out.score * 3);
      value = netWeight * u + (1 - netWeight) * enc.heuristic;
    } else {
      // Heuristic prior: uniform over pseudo-legal placements, cuts weighted by the
      // enemy nodes they would disconnect (feature 13 on enemy line points, feature 4).
      const F = enc.nodes.length / n;
      let total = passPrior;
      for (let i = 0; i < n; i++) {
        if (!enc.legalMe[i]) continue;
        const w = 1 + (enc.nodes[i * F + 4] ? 6 * enc.nodes[i * F + 13] : 0);
        priors[i] = w; total += w;
      }
      priors[n] = passPrior;
      for (let i = 0; i <= n; i++) priors[i] /= total;
      value = enc.heuristic;
    }
    return { priors, value, enc };
  };
}

function makeNode(actor, snap, evaluation, n) {
  const idx = [];
  for (let i = 0; i <= n; i++) if (evaluation.priors[i] > 0) idx.push(i);
  const m = idx.length;
  const node = { actor, snap, terminal: false, n: 1, value: evaluation.value, wsum: evaluation.value,
    idx: Int16Array.from(idx), prior: new Float32Array(m), N: new Int32Array(m), W: new Float64Array(m),
    illegal: new Uint8Array(m), child: new Array(m).fill(null) };
  for (let k = 0; k < m; k++) node.prior[k] = evaluation.priors[idx[k]];
  return node;
}

/**
 * Run PUCT from `source` (not mutated).
 * options: { sims, timeMs, cPuct, fpuReduction, dirichletAlpha, dirichletEps, rootCoverage, rng, clock }
 */
export function azSearch(source, evaluator, options = {}) {
  const { sims = 400, timeMs = Infinity, cPuct = 1.5, fpuReduction = 0.1, dirichletAlpha = 0, dirichletEps = 0.25,
    rootCoverage = false, rng = Math.random, clock = () => performance.now() } = options;
  if (!(source instanceof GameEngine) || source.gameOver) throw new Error('Search requires a live nonterminal engine');
  const started = clock(), deadline = started + timeMs;
  const engine = cloneEngine(source), g = geometry(engine), n = g.n;
  const rootActor = engine.currentPlayer;
  const rootSnap = engine._captureReplayState();
  const rootEval = evaluator(engine);
  // Exact root legality: native enumeration (+PASS). Add any legal point a filter missed.
  const legalSet = new Set(engine.getLegalMoves().map(m => g.keyToIdx.get(`${m.point[0]},${m.point[1]}`)));
  legalSet.add(n);
  const priors = rootEval.priors;
  let missing = 0;
  for (const i of legalSet) if (!(priors[i] > 0)) { priors[i] = 1e-3; missing++; }
  for (let i = 0; i <= n; i++) if (!legalSet.has(i)) priors[i] = 0;
  let total = 0;
  for (let i = 0; i <= n; i++) total += priors[i];
  for (let i = 0; i <= n; i++) priors[i] /= total;
  const root = makeNode(rootActor, rootSnap, rootEval, n);
  if (dirichletAlpha > 0 && root.idx.length > 1) {
    const noise = Array.from(root.idx, () => gamma(dirichletAlpha, rng));
    const s = noise.reduce((a, b) => a + b, 0);
    for (let k = 0; k < root.idx.length; k++) root.prior[k] = (1 - dirichletEps) * root.prior[k] + dirichletEps * noise[k] / s;
  }
  let at = root; // node whose state the work engine currently holds
  let done = 0, nodes = 1, illegalTried = 0, terminalHits = 0, maxDepth = 0;
  const coverage = rootCoverage && sims >= root.idx.length;
  const pathNodes = [], pathEdges = [];
  while (done < sims && clock() < deadline) {
    pathNodes.length = 0; pathEdges.length = 0;
    let node = root, leafValue = 0, leafActor = rootActor;
    for (;;) {
      // Select an edge.
      let best = -1, bestScore = -Infinity;
      if (coverage && node === root) {
        for (let k = 0; k < node.idx.length; k++)
          if (!node.illegal[k] && node.N[k] === 0 && node.prior[k] > bestScore) { bestScore = node.prior[k]; best = k; }
      }
      if (best < 0) {
        const sq = Math.sqrt(node.n);
        // First-play urgency from the node's running mean (its actor's perspective).
        const fpu = node.wsum / node.n - fpuReduction;
        bestScore = -Infinity;
        for (let k = 0; k < node.idx.length; k++) {
          if (node.illegal[k]) continue;
          const q = node.N[k] ? node.W[k] / node.N[k] : fpu;
          const s = q + cPuct * node.prior[k] * sq / (1 + node.N[k]);
          if (s > bestScore) { bestScore = s; best = k; }
        }
      }
      if (best < 0) throw new Error('No selectable edge (PASS must remain legal)');
      const child = node.child[best];
      if (child) {
        pathNodes.push(node); pathEdges.push(best);
        if (child.terminal) { leafValue = child.tvalue; leafActor = child.actor; terminalHits++; break; }
        node = child;
        continue;
      }
      // Expand: bring the engine to `node`, apply the action natively.
      if (at !== node) { engine._restoreReplayState(node.snap); at = node; }
      const action = node.idx[best];
      const result = action === n ? engine.skipTurn() : engine.playMove(g.xy[action]);
      if (!result?.success) { node.illegal[best] = 1; illegalTried++; continue; }
      pathNodes.push(node); pathEdges.push(best);
      if (engine.gameOver) {
        const tvalue = terminalValueFor(engine, node.actor);
        node.child[best] = { terminal: true, actor: node.actor, tvalue };
        leafValue = tvalue; leafActor = node.actor;
        engine._restoreReplayState(node.snap); // keep `at` consistent
      } else {
        const evaluation = evaluator(engine);
        const fresh = makeNode(engine.currentPlayer, engine._captureReplayState(), evaluation, n);
        node.child[best] = fresh; at = fresh; nodes++;
        leafValue = evaluation.value; leafActor = fresh.actor;
      }
      break;
    }
    if (pathNodes.length > maxDepth) maxDepth = pathNodes.length;
    for (let d = 0; d < pathNodes.length; d++) {
      const pn = pathNodes[d], e = pathEdges[d];
      const v = pn.actor === leafActor ? leafValue : -leafValue;
      pn.N[e]++; pn.W[e] += v; pn.n++; pn.wsum += v;
    }
    done++;
  }
  const rows = [];
  let visitTotal = 0;
  for (let k = 0; k < root.idx.length; k++) {
    if (root.illegal[k]) continue;
    rows.push({ idx: root.idx[k], n: root.N[k], q: root.N[k] ? root.W[k] / root.N[k] : null, prior: root.prior[k] });
    visitTotal += root.N[k];
  }
  let bestRow = rows[0];
  for (const r of rows) {
    if (r.n > bestRow.n || (r.n === bestRow.n && (r.q ?? -2) > (bestRow.q ?? -2))) bestRow = r;
  }
  if (visitTotal === 0) for (const r of rows) if (r.prior > bestRow.prior) bestRow = r;
  return { version: AZ_SEARCH_VERSION, actor: rootActor, n, rows, best: bestRow.idx, visitTotal,
    rootValue: rootEval.value, simulations: done, nodes, illegalTried, terminalHits, maxDepth, missingPrior: missing,
    elapsedMs: clock() - started, legalCount: legalSet.size };
}

/** Choose an action index from search rows: temperature 0 = most visits, else sample N^(1/T). */
export function chooseAction(search, temperature, rng) {
  if (!temperature || search.visitTotal === 0) return search.best;
  const weights = search.rows.map(r => Math.pow(r.n, 1 / temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let u = rng() * total;
  for (let k = 0; k < weights.length; k++) { u -= weights[k]; if (u <= 0) return search.rows[k].idx; }
  return search.rows[search.rows.length - 1].idx;
}

export function applyIndex(engine, index) {
  const g = geometry(engine);
  const result = index === g.n ? engine.skipTurn() : engine.playMove(g.xy[index]);
  if (!result?.success) throw new Error(`Native rejected chosen action ${index}`);
  return result;
}
