// Isolated approximate terminal-rollout search. No teacher, model or training.
import { createHash } from 'node:crypto';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const emptyStats = () => ({ attempts: 0, completed: 0, unknown: { deadline: 0, rollout_cap: 0 },
  valueSum: 0, wdl: { win: 0, draw: 0, loss: 0 } });
const copyAction = action => ({ type: action.type, point: action.point === null ? null : [...action.point] });

// clock is injectable only for deterministic tests; the caller must record any
// non-default clock and must not interpret this cooperative deadline as hard.
export function searchNativeTerminalPolicy(engine, options) {
  check(engine instanceof GameEngine && engine._moveProbeUndo == null, 'Search requires an idle engine without an active move probe');
  check(engine instanceof GameEngine && !engine.isTopologyBoard && [5, 11].includes(engine.gridSize)
    && engine.boardShape === 'triangle' && engine.playerCount === 2 && engine.rulesVersion === 'territory-v3'
    && engine.rootMode === 'classic' && engine.rootRulesVersion === 'root-v1'
    && engine.protectionRule === 'duel-first-unprotected-v1' && !engine.gameOver
    && engine.resignedPlayers.size === 0 && engine.activePlayers.includes(engine.currentPlayer), 'Unsupported search state');
  check(engine.activePlayers.length === 2 && engine.validPositions.length === engine.gridSize * (engine.gridSize + 1) / 2
    && engine.grid instanceof Map && engine.grid.size === engine.validPositions.length
    && engine.validPositions.every(point => engine.grid.has(point.join(',')))
    && engine.historyHashes instanceof Set && engine.historyHashes.size > 0
    && [...engine.historyHashes].every(hash => typeof hash === 'string' && hash.length > 0)
    && Number.isInteger(engine.positionRevision) && engine.positionRevision >= 0
    && Number.isInteger(engine.turnCount) && engine.turnCount >= 0
    && Number.isInteger(engine.consecutiveSkips) && engine.consecutiveSkips >= 0 && engine.consecutiveSkips < 2
    && engine.activePlayers.every(player => engine.edges[player] instanceof Set
      && Array.isArray(engine.getRoots(player)) && engine.rootActionsRemaining[player]?.add === 0
      && engine.rootActionsRemaining[player]?.relocate === 0), 'Invalid complete search identity');
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(k => ['seed', 'maxAttempts', 'maxRolloutSteps', 'timeMs', 'exploration', 'clock'].includes(k))
    && Number.isInteger(options.seed) && options.seed >= 0 && options.seed <= 0xffffffff
    && Number.isInteger(options.maxAttempts) && options.maxAttempts >= 0 && options.maxAttempts <= 10000
    && Number.isInteger(options.maxRolloutSteps) && options.maxRolloutSteps >= 1 && options.maxRolloutSteps <= 10000
    && Number.isFinite(options.timeMs) && options.timeMs >= 0 && options.timeMs <= 60000
    && Number.isFinite(options.exploration) && options.exploration >= 0 && options.exploration <= 100
    && (options.clock === undefined || typeof options.clock === 'function'), 'Invalid bounded search config');

  const snapshot = engine._captureReplayState();
  const batch = engine._isReplayingBatch;
  // Native replay snapshots cover rule state and deep-copy the territory cache.
  // Preserve mutable BFS scratch arrays/epoch and optional ephemeral properties too.
  const scratchNames = ['_bfsQueue', '_bfsWall', '_bfsWater', '_bfsRequired'];
  const scratch = scratchNames.map(name => ({ name, value: engine[name], data: engine[name]?.slice() }));
  const ephemeralNames = ['_bfsEpoch', '_snapshotLegalCache', '_moveProbeUndo'];
  const ephemeral = ephemeralNames.map(name => ({ name, has: Object.hasOwn(engine, name), value: engine[name] }));
  const startState = serializeEngineState(engine), rootHash = digest(startState), rootActor = engine.currentPlayer;
  let seed = options.seed >>> 0, lastTime = -Infinity;
  const clock = options.clock ?? (() => performance.now());
  const time = () => { const current = clock(); check(Number.isFinite(current) && current >= lastTime, 'Invalid/nonmonotonic clock');
    lastTime = current; return current; };
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000; };
  const nodes = [];
  const actionList = () => {
    const stateHash = digest(serializeEngineState(engine)), seen = new Set(), actions = [];
    for (const move of engine.getLegalMoves()) {
      const point = move.point, index = engine._keyToIdx.get(point?.join(','));
      check(Array.isArray(point) && point.length === 2 && point.every(Number.isInteger)
        && Number.isInteger(index) && index >= 0 && index < engine.validPositions.length && !seen.has(index), 'Invalid native legal move');
      seen.add(index); actions.push({ index, action: { type: 'move', point: [...point] } });
    }
    check(digest(serializeEngineState(engine)) === stateHash, 'Legal enumeration changed state');
    actions.sort((a, b) => a.index - b.index);
    actions.push({ index: engine.validPositions.length, action: { type: 'pass', point: null } });
    return actions;
  };
  const makeNode = () => {
    check(!engine.gameOver && engine.activePlayers.includes(engine.currentPlayer), 'Invalid search node');
    const node = { id: nodes.length, stateHash: digest(serializeEngineState(engine)), playerToAct: engine.currentPlayer,
      ...emptyStats(), edges: actionList().map(item => ({ ...item, ...emptyStats(), child: null })) };
    nodes.push(node); return node;
  };
  const update = (stats, result) => {
    stats.attempts++;
    if (result.kind === 'unknown') { stats.unknown[result.reason]++; return; }
    stats.completed++; stats.valueSum += result.value;
    stats.wdl[result.value > 0 ? 'win' : result.value < 0 ? 'loss' : 'draw']++;
  };
  const select = node => {
    const firstUnattempted = node.edges.find(edge => edge.attempts === 0);
    if (firstUnattempted) return firstUnattempted;
    let best = null, bestScore = -Infinity;
    for (const edge of node.edges) {
      const q = edge.completed ? edge.valueSum / edge.completed : 0;
      const score = (node.playerToAct === rootActor ? q : -q)
        + options.exploration * Math.sqrt(Math.log(node.attempts + 1) / edge.attempts);
      if (score > bestScore) { best = edge; bestScore = score; }
    }
    check(best, 'No search action'); return best;
  };
  const apply = action => {
    const applied = action.type === 'pass' ? engine.skipTurn() : engine.playMove(action.point);
    check(applied?.success, 'Native search action rejected');
  };

  try {
    engine._isReplayingBatch = true;
    const started = time(), deadline = started + options.timeMs;
    check(Number.isFinite(deadline), 'Invalid deadline');
    const root = makeNode(), mask = Array(engine.validPositions.length + 1).fill(false);
    for (const edge of root.edges) mask[edge.index] = true;
    check(root.stateHash === rootHash && root.playerToAct === rootActor && mask.at(-1), 'Root identity mismatch');
    let timedOut = false, steps = 0;
    while (root.attempts < options.maxAttempts) {
      engine._restoreReplayState(snapshot);
      check(digest(serializeEngineState(engine)) === rootHash && engine.currentPlayer === rootActor, 'Root restore mismatch');
      if (time() >= deadline) { timedOut = true; break; }
      let node = root, rollout = false, moves = 0, result = null;
      const visitedNodes = [root], visitedEdges = [];
      while (!result) {
        if (time() >= deadline) { timedOut = true; result = { kind: 'unknown', reason: 'deadline' }; break; }
        if (engine.gameOver) {
          const winner = engine.getWinner();
          check(winner === 'DRAW' || engine.activePlayers.includes(winner), 'Invalid native winner');
          if (time() >= deadline) { timedOut = true; result = { kind: 'unknown', reason: 'deadline' }; }
          else result = { kind: 'terminal', value: winner === 'DRAW' ? 0 : winner === rootActor ? 1 : -1 };
          break;
        }
        if (moves >= options.maxRolloutSteps) { result = { kind: 'unknown', reason: 'rollout_cap' }; break; }
        let action;
        if (!rollout) {
          check(node.stateHash === digest(serializeEngineState(engine)) && node.playerToAct === engine.currentPlayer,
            'Search node identity mismatch');
          const edge = select(node); visitedEdges.push(edge); action = edge.action;
          apply(action); moves++; steps++;
          if (!engine.gameOver) {
            if (edge.child === null) { edge.child = makeNode(); rollout = true; }
            else check(edge.child.stateHash === digest(serializeEngineState(engine))
              && edge.child.playerToAct === engine.currentPlayer, 'Search child identity mismatch');
            node = edge.child; visitedNodes.push(node);
          }
        } else {
          const actions = actionList(); action = actions[Math.floor(random() * actions.length)].action;
          apply(action); moves++; steps++;
        }
      }
      // An attempt may expire during legal enumeration before the first root
      // action; do not invent a root attempt without an associated root edge.
      if (!visitedEdges.length) { check(result.kind === 'unknown' && result.reason === 'deadline', 'Unattributed attempt'); break; }
      for (const item of visitedNodes) update(item, result);
      for (const item of visitedEdges) update(item, result);
      if (result.kind === 'unknown' && result.reason === 'deadline') break;
    }
    const finished = time(), completed = root.completed;
    const policy = completed ? Array(mask.length).fill(0) : null;
    if (policy) for (const edge of root.edges) policy[edge.index] = edge.completed / completed;
    let best = null;
    if (completed) for (const edge of root.edges)
      if (!best || edge.completed > best.completed) best = edge;
    const summarize = item => ({ attempts: item.attempts, completed: item.completed,
      unknown: { ...item.unknown }, valueSum: item.valueSum, wdl: { ...item.wdl } });
    return { schema: 'lifeline-native-terminal-search-policy-v1', status: completed ? 'POLICY_APPROX' : 'NO_POLICY_UNKNOWN',
      policy_mask: Boolean(completed), policy_target: policy,
      selected_action: best ? copyAction(best.action) : null, selected_index: best?.index ?? null,
      root_state_sha256: rootHash, root_player: rootActor, legal_mask: mask,
      initial_seed: options.seed, final_seed: seed, stats: summarize(root),
      roots: root.edges.map(edge => ({ index: edge.index, action: copyAction(edge.action), ...summarize(edge) })),
      nodes: nodes.map(item => ({ id: item.id, state_sha256: item.stateHash, player_to_act: item.playerToAct,
        ...summarize(item), edges: item.edges.map(edge => ({ index: edge.index, action: copyAction(edge.action),
          child_id: edge.child?.id ?? null, ...summarize(edge) })) })),
      budget: { maxAttempts: options.maxAttempts, maxRolloutSteps: options.maxRolloutSteps, timeMs: options.timeMs,
        exploration: options.exploration, attempts: root.attempts, transitionSteps: steps,
        elapsedMs: finished - started, timedOut, clock: options.clock ? 'caller-supplied' : 'performance.now',
        deadline: 'cooperative; one native operation can overrun' },
      semantics: 'approximate biased attempt-exploration; Q and WDL use completed natural terminals from root actor perspective',
    };
  } finally {
    engine._restoreReplayState(snapshot);
    engine._isReplayingBatch = batch;
    for (const item of scratch) { engine[item.name] = item.value; if (item.value && item.data) item.value.set(item.data); }
    for (const item of ephemeral) { if (item.has) engine[item.name] = item.value; else delete engine[item.name]; }
    check(digest(serializeEngineState(engine)) === rootHash, 'Search failed to restore complete root state');
  }
}
