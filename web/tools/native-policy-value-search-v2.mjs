// Isolated v2 based on native-policy-value-search-v1.mjs SHA-256 fca9b78602a9351c1ce7e1e95ca3fd18c7e796ada3dbecbfe5ba338035f8a6b8.
// Opponent reply coverage is optional and makes no strength or admission claim.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { proveNativeTerminalRoots } from './native-terminal-root-proof-v1.mjs';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const copyAction = action => ({ type: action.type, point: action.point === null ? null : [...action.point] });
const stats = () => ({ visits: 0, valueSum: 0, network_leaves: 0, terminal_leaves: 0, proven_leaves: 0 });

// Native fresh transaction, including roots, complete history, cache and revisions.
function cloneEngine(source) {
  const clone = new GameEngine({ gridSize: source.gridSize, playerCount: source.playerCount, boardShape: source.boardShape,
    startPlayer: source.startPlayer, ...(source.explicitTurnOrder ? { turnOrder: [...source.turnOrder] } : {}),
    initialPositions: source.hasCustomInitialPositions ? source.initialPositions : undefined, initialRoots: source.initialRoots,
    rootMode: source.rootMode, rootRulesVersion: source.rootRulesVersion, rulesVersion: source.rulesVersion,
    protectionRule: source.protectionRule, deferTerritoryUpdates: true });
  clone._restoreReplayState(source._captureReplayState()); clone._isReplayingBatch = true;
  check(digest(serializeEngineState(clone)) === digest(serializeEngineState(source)), 'Isolated engine identity mismatch');
  return clone;
}

// Node-only isolated prototype: policy/value evaluator is synchronous and pure.
// No model, fitting, teacher label, product route or strength claim.
export function searchNativePolicyValueV2(engine, evaluator, options) {
  check(engine instanceof GameEngine && engine._moveProbeUndo == null, 'Search requires idle engine without active move probe');
  check(!engine.isTopologyBoard && [5, 11].includes(engine.gridSize) && engine.playerCount === 2
    && engine.boardShape === 'triangle' && engine.rulesVersion === 'territory-v3' && engine.rootMode === 'classic'
    && engine.rootRulesVersion === 'root-v1' && engine.protectionRule === 'duel-first-unprotected-v1'
    && !engine.gameOver && engine.resignedPlayers instanceof Set && engine.resignedPlayers.size === 0
    && engine.activePlayers.length === 2 && engine.activePlayers.includes(engine.currentPlayer)
    && engine.validPositions.length === engine.gridSize * (engine.gridSize + 1) / 2
    && engine.grid instanceof Map && engine.grid.size === engine.validPositions.length
    && engine.validPositions.every(point => engine.grid.has(point.join(',')))
    && engine.historyHashes instanceof Set && engine.historyHashes.size > 0
    && [...engine.historyHashes].every(x => typeof x === 'string' && x.length > 0)
    && Number.isInteger(engine.positionRevision) && engine.positionRevision >= 0
    && Number.isInteger(engine.turnCount) && engine.turnCount >= 0
    && Number.isInteger(engine.consecutiveSkips) && engine.consecutiveSkips >= 0 && engine.consecutiveSkips < 2
    && engine.activePlayers.every(p => engine.edges[p] instanceof Set && Array.isArray(engine.getRoots(p))
      && engine.rootActionsRemaining[p]?.add === 0 && engine.rootActionsRemaining[p]?.relocate === 0),
  'Unsupported or incomplete search state');
  check(typeof evaluator === 'function' && options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(k => ['testOnly','maxSimulations','maxNodes','maxDepth','timeMs','cPuct','priorMix','proofTimeMs','clock',
      'forceRootCoverage','proveLeafPassWins','forceOpponentReplyCoverage'].includes(k))
    && typeof options.testOnly === 'boolean' && (options.testOnly ? engine.gridSize === 5 : engine.gridSize === 11)
    && Number.isInteger(options.maxSimulations) && options.maxSimulations >= 0 && options.maxSimulations <= 10000
    && Number.isInteger(options.maxNodes) && options.maxNodes >= 1 && options.maxNodes <= 10000
    && Number.isInteger(options.maxDepth) && options.maxDepth >= 1 && options.maxDepth <= 1000
    && Number.isFinite(options.timeMs) && options.timeMs >= 0 && options.timeMs <= 60000
    && Number.isFinite(options.proofTimeMs) && options.proofTimeMs >= 0 && options.proofTimeMs <= options.timeMs
    && Number.isFinite(options.cPuct) && options.cPuct > 0 && options.cPuct <= 100
    && Number.isFinite(options.priorMix) && options.priorMix >= 0 && options.priorMix <= 1
    && (options.clock === undefined || typeof options.clock === 'function')
    && (options.forceRootCoverage === undefined || typeof options.forceRootCoverage === 'boolean')
    && (options.proveLeafPassWins === undefined || typeof options.proveLeafPassWins === 'boolean')
    && (options.forceOpponentReplyCoverage === undefined || typeof options.forceOpponentReplyCoverage === 'boolean'), 'Invalid bounded search configuration');
  // Capture primitives now; callback cannot change a live options object.
  const config = { forceRootCoverage: false, proveLeafPassWins: false, forceOpponentReplyCoverage: false, ...options };
  const original = engine._captureReplayState(), originalBatch = engine._isReplayingBatch;
  const scratch = ['_bfsQueue','_bfsWall','_bfsWater','_bfsRequired'].map(name => ({ name, value: engine[name], data: engine[name]?.slice() }));
  const ephemeral = ['_bfsEpoch','_snapshotLegalCache','_moveProbeUndo'].map(name => ({ name, has: Object.hasOwn(engine,name), value: engine[name] }));
  const rootHash = digest(serializeEngineState(engine)), rootActor = engine.currentPlayer;
  let last = -Infinity;
  const time = () => { const t = (config.clock ?? (() => performance.now()))();
    check(Number.isFinite(t) && t >= last, 'Invalid/nonmonotonic clock'); last = t; return t; };
  try {
    const started = time(), deadline = started + config.timeMs;
    check(Number.isFinite(deadline), 'Invalid deadline');
    const work = cloneEngine(engine);
    function legal() {
      const before = digest(serializeEngineState(work)), seen = new Set(), actions = [];
      for (const move of work.getLegalMoves()) {
        const point = move.point, index = work._keyToIdx.get(point?.join(','));
        check(Array.isArray(point) && point.length === 2 && point.every(Number.isInteger)
          && Number.isInteger(index) && index >= 0 && index < work.validPositions.length && !seen.has(index), 'Invalid native legal action');
        seen.add(index); actions.push({ index, action: { type: 'move', point: [...point] } });
      }
      check(digest(serializeEngineState(work)) === before, 'Legal enumeration changed rule state');
      actions.sort((a,b) => a.index - b.index);
      actions.push({ index: work.validPositions.length, action: { type: 'pass', point: null } });
      const mask = Array(work.validPositions.length + 1).fill(false);
      for (const action of actions) mask[action.index] = true;
      return { actions, mask };
    }
    const rootLegal = legal();
    const roots = rootLegal.actions.map(item => ({ ...item, prior: null, ...stats(), child: null }));
    let timedOut = false, proof = null, nodes = 1, simulations = 0, depthLimited = 0, nodeLimited = 0;
    let selected = null, source = 'LEGAL_FALLBACK';
    if (config.proofTimeMs > 0 && time() < deadline) {
      const remaining = Math.max(0, deadline - time());
      if (remaining > 0) proof = proveNativeTerminalRoots(work, { timeMs: Math.min(config.proofTimeMs, remaining), clock: time });
      if (time() >= deadline) timedOut = true;
      else if (proof?.proof_kind === 'IMMEDIATE_NATURAL_WIN') {
        selected = roots.find(row => row.index === proof.proven_winning_index);
        check(selected, 'Proven root not legal'); source = 'IMMEDIATE_NATURAL_WIN';
      }
    }
    function evaluate(state, expectedLegal) {
      const clone = cloneEngine(state), before = serializeEngineState(clone), replay = clone._captureReplayState(), flag = clone._isReplayingBatch;
      const cacheOwn = Object.hasOwn(clone, '_snapshotLegalCache'), cache = structuredClone(clone._snapshotLegalCache);
      const result = evaluator(clone);
      if (result && typeof result.then === 'function') {
        Promise.resolve(result).catch(() => {});
        throw new Error('Evaluator must be synchronous');
      }
      check(isDeepStrictEqual(serializeEngineState(clone), before) && isDeepStrictEqual(clone._captureReplayState(), replay)
        && clone._isReplayingBatch === flag && clone._moveProbeUndo == null
        && Object.hasOwn(clone, '_snapshotLegalCache') === cacheOwn && isDeepStrictEqual(clone._snapshotLegalCache, cache),
      'Evaluator mutated native state or cache');
      check(result && typeof result === 'object' && !Array.isArray(result) && result.actor === before.currentPlayer
        && result.state_sha256 === digest(before) && result.source === 'NETWORK_PREDICTION'
        && Number.isFinite(result.value) && result.value >= -1 && result.value <= 1
        && isDeepStrictEqual(result.legal_mask, expectedLegal.mask)
        && Array.isArray(result.probabilities) && result.probabilities.length === expectedLegal.mask.length, 'Invalid evaluator result');
      let total = 0;
      for (let i = 0; i < result.probabilities.length; i++) {
        const p = result.probabilities[i];
        check(Number.isFinite(p) && p >= 0 && p <= 1 && (expectedLegal.mask[i] || p === 0), 'Invalid evaluator policy');
        total += p;
      }
      check(Math.abs(total - 1) <= 1e-6, 'Evaluator policy must sum to one');
      const actor = before.currentPlayer, value = actor === rootActor ? result.value : -result.value;
      const prior = result.probabilities.map((p,i) => expectedLegal.mask[i]
        ? (1 - config.priorMix) * (p / total) + config.priorMix / expectedLegal.actions.length : 0);
      return { value, prior };
    }
    let root = null;
    // Zero simulations still supports a genuine network-prior control.
    if (!selected && !timedOut && time() < deadline) {
      const initial = evaluate(work, rootLegal);
      if (time() >= deadline) timedOut = true;
      else {
        for (const edge of roots) edge.prior = initial.prior[edge.index];
        root = { stateHash: rootHash, actor: rootActor, ...stats(), edges: roots };
      }
    } else if (!selected && !timedOut && time() >= deadline) timedOut = true;
    while (root && simulations < config.maxSimulations && !timedOut) {
      work._restoreReplayState(original);
      check(digest(serializeEngineState(work)) === rootHash && work.currentPlayer === rootActor, 'Root replay mismatch');
      if (time() >= deadline) { timedOut = true; break; }
      let node = root, depth = 0, result = null, pending = null, limit = null;
      const visitedNodes = [root], visitedEdges = [];
      while (!result && !timedOut) {
        if (time() >= deadline) { timedOut = true; break; }
        check(node.actor === work.currentPlayer && node.stateHash === digest(serializeEngineState(work)), 'Node actor/state mismatch');
        let edge = null, best = -Infinity;
        if ((config.forceRootCoverage && node === root)
            || (config.forceOpponentReplyCoverage && depth === 1 && node.actor !== rootActor)) {
          for (const candidate of node.edges) {
            if (candidate.visits === 0 && candidate.prior > best) { best = candidate.prior; edge = candidate; }
          }
        }
        if (!edge) for (const candidate of node.edges) {
          const q = candidate.visits ? candidate.valueSum / candidate.visits : 0;
          const score = (node.actor === rootActor ? q : -q)
            + config.cPuct * candidate.prior * Math.sqrt(Math.max(1, node.visits)) / (1 + candidate.visits);
          if (score > best) { best = score; edge = candidate; }
        }
        check(edge, 'Missing PUCT edge'); visitedEdges.push(edge);
        const applied = edge.action.type === 'pass' ? work.skipTurn() : work.playMove(edge.action.point);
        check(applied?.success, 'Native PUCT action rejected'); depth++;
        if (time() >= deadline) { timedOut = true; break; }
        if (work.gameOver) {
          const winner = work.getWinner();
          check(winner === 'DRAW' || work.activePlayers.includes(winner), 'Invalid native terminal winner');
          if (time() >= deadline) { timedOut = true; break; }
          result = { kind: 'terminal', value: winner === 'DRAW' ? 0 : winner === rootActor ? 1 : -1 };
          break;
        }
        const hash = digest(serializeEngineState(work));
        if (edge.child) {
          check(edge.child.stateHash === hash && edge.child.actor === work.currentPlayer, 'Child identity mismatch');
          node = edge.child; visitedNodes.push(node);
          if (depth < config.maxDepth) continue;
        }
        if (config.proveLeafPassWins) {
          // Probe on an isolated full-state clone, preserving history, actor and caches.
          const leafActor = work.currentPlayer, probe = cloneEngine(work);
          if (time() >= deadline) { timedOut = true; break; }
          check(probe.skipTurn()?.success, 'Native leaf PASS rejected');
          if (time() >= deadline) { timedOut = true; break; }
          if (probe.gameOver) {
            const winner = probe.getWinner();
            check(winner === 'DRAW' || probe.activePlayers.includes(winner), 'Invalid leaf PASS terminal winner');
            if (time() >= deadline) { timedOut = true; break; }
            if (winner === leafActor) {
              result = { kind: 'proven', value: leafActor === rootActor ? 1 : -1 };
              break;
            }
          }
        }
        const leafLegal = legal(), leaf = evaluate(work, leafLegal);
        if (time() >= deadline) { timedOut = true; break; }
        result = { kind: 'network', value: leaf.value };
        if (!edge.child && depth < config.maxDepth && nodes < config.maxNodes) {
          pending = { edge, node: { stateHash: hash, actor: work.currentPlayer, ...stats(),
            edges: leafLegal.actions.map(item => ({ ...item, prior: leaf.prior[item.index], ...stats(), child: null })) } };
        } else if (depth >= config.maxDepth) limit = 'depth';
        else if (!edge.child && nodes >= config.maxNodes) limit = 'nodes';
      }
      if (timedOut) break;
      check(result && visitedEdges.length > 0, 'Unattributed simulation');
      if (time() >= deadline) { timedOut = true; break; }
      if (pending) { pending.edge.child = pending.node; visitedNodes.push(pending.node); nodes++; }
      if (limit === 'depth') depthLimited++;
      if (limit === 'nodes') nodeLimited++;
      for (const item of [...visitedNodes, ...visitedEdges]) {
        item.visits++; item.valueSum += result.value;
        if (result.kind === 'terminal') item.terminal_leaves++;
        else if (result.kind === 'proven') item.proven_leaves++;
        else item.network_leaves++;
      }
      simulations++;
    }
    if (!selected && simulations) {
      selected = roots.reduce((best, row) => row.visits > best.visits ? row : best, roots[0]);
      source = 'PUCT_APPROX_VISITS';
    }
    if (!selected && root) {
      selected = roots.reduce((best, row) => row.prior > best.prior ? row : best, roots[0]);
      source = 'PRIORS_FALLBACK';
    }
    if (!selected) selected = roots[0];
    const finished = time();
    return { schema: 'lifeline-native-policy-value-search-v2', root_state_sha256: rootHash, root_player: rootActor,
      legal_mask: rootLegal.mask, selected_index: selected.index, selected_action: copyAction(selected.action),
      decision_source: source, proof: proof ? { kind: proof.proof_kind, winning_index: proof.proven_winning_index } : null,
      policy_mask: false, policy_target: null, test_only: config.testOnly, runtime_admitted: false,
      roots: roots.map(row => ({ index: row.index, action: copyAction(row.action), prior: row.prior,
        visits: row.visits, valueSum: row.valueSum, network_leaves: row.network_leaves,
        terminal_leaves: row.terminal_leaves, proven_leaves: row.proven_leaves })),
      // Child statistics contain committed simulations only. A missing child is not a covered reply set.
      opponent_replies: roots.map(row => {
        const child = row.child;
        const isOpponent = child && child.actor !== rootActor;
        const edges = isOpponent ? child.edges : [];
        const visited = edges.filter(reply => reply.visits > 0).length;
        return { root_index: row.index, child_actor: child?.actor ?? null,
          status: !child ? 'NOT_EXPANDED' : !isOpponent ? 'SAME_ACTOR' : visited === edges.length ? 'COMPLETE' : 'PARTIAL',
          legal_replies: isOpponent ? edges.length : null, visited_replies: isOpponent ? visited : null,
          replies: edges.map(reply => ({ index: reply.index, action: copyAction(reply.action), prior: reply.prior,
            visits: reply.visits, valueSum: reply.valueSum, network_leaves: reply.network_leaves,
            terminal_leaves: reply.terminal_leaves, proven_leaves: reply.proven_leaves })) };
      }),
      budget: { maxSimulations: config.maxSimulations, maxNodes: config.maxNodes, maxDepth: config.maxDepth,
        timeMs: config.timeMs, proofTimeMs: config.proofTimeMs, cPuct: config.cPuct, priorMix: config.priorMix,
        simulations, nodes, depthLimited, nodeLimited, elapsedMs: finished - started, timedOut,
        forceRootCoverage: config.forceRootCoverage, proveLeafPassWins: config.proveLeafPassWins,
        forceOpponentReplyCoverage: config.forceOpponentReplyCoverage,
        rootLegalActions: roots.length, rootVisitedActions: roots.filter(row => row.visits > 0).length,
        rootCoverageComplete: roots.every(row => row.visits > 0),
        clock: config.clock ? 'caller-supplied' : 'performance.now', deadline: 'cooperative; native operations can overrun' },
      limitations: 'Unadmitted approximate PUCT; neural value is a prediction, not a true win probability; visits are not teacher labels. One-step proof is not a uniqueness claim.' };
  } finally {
    engine._restoreReplayState(original); engine._isReplayingBatch = originalBatch;
    for (const item of scratch) { engine[item.name] = item.value; if (item.value && item.data) item.value.set(item.data); }
    for (const item of ephemeral) { if (item.has) engine[item.name] = item.value; else delete engine[item.name]; }
    check(digest(serializeEngineState(engine)) === rootHash, 'Search failed to restore original state');
  }
}
