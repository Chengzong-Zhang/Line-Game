import { createHash } from 'node:crypto';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// One native transition per legal root, not search visits or teacher labels.
// A supplied clock is for tests; deadlines are cooperative, not hard limits.
export function proveNativeTerminalRoots(engine, options) {
  check(engine instanceof GameEngine && engine._moveProbeUndo == null, 'Proof requires an idle engine without an active move probe');
  check(!engine.isTopologyBoard && [5, 11].includes(engine.gridSize) && engine.boardShape === 'triangle'
    && engine.playerCount === 2 && engine.rulesVersion === 'territory-v3'
    && engine.rootMode === 'classic' && engine.rootRulesVersion === 'root-v1'
    && engine.protectionRule === 'duel-first-unprotected-v1' && !engine.gameOver
    && engine.resignedPlayers instanceof Set && engine.resignedPlayers.size === 0
    && engine.activePlayers.length === 2 && engine.activePlayers.includes(engine.currentPlayer)
    && engine.validPositions.length === engine.gridSize * (engine.gridSize + 1) / 2
    && engine.grid instanceof Map && engine.grid.size === engine.validPositions.length
    && engine.validPositions.every(point => engine.grid.has(point.join(',')))
    && engine.historyHashes instanceof Set && engine.historyHashes.size > 0
    && [...engine.historyHashes].every(hash => typeof hash === 'string' && hash.length > 0)
    && Number.isInteger(engine.positionRevision) && engine.positionRevision >= 0
    && Number.isInteger(engine.turnCount) && engine.turnCount >= 0
    && Number.isInteger(engine.consecutiveSkips) && engine.consecutiveSkips >= 0 && engine.consecutiveSkips < 2
    && engine.activePlayers.every(player => engine.edges[player] instanceof Set && Array.isArray(engine.getRoots(player))
      && engine.rootActionsRemaining[player]?.add === 0 && engine.rootActionsRemaining[player]?.relocate === 0),
  'Unsupported or incomplete proof state');
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(key => ['timeMs', 'clock'].includes(key))
    && Number.isFinite(options.timeMs) && options.timeMs >= 0 && options.timeMs <= 60000
    && (options.clock === undefined || typeof options.clock === 'function'), 'Invalid proof budget');

  const snapshot = engine._captureReplayState(), batch = engine._isReplayingBatch;
  const scratch = ['_bfsQueue', '_bfsWall', '_bfsWater', '_bfsRequired']
    .map(name => ({ name, value: engine[name], data: engine[name]?.slice() }));
  const ephemeral = ['_bfsEpoch', '_snapshotLegalCache', '_moveProbeUndo']
    .map(name => ({ name, has: Object.hasOwn(engine, name), value: engine[name] }));
  const rootHash = digest(serializeEngineState(engine)), rootActor = engine.currentPlayer;
  let lastTime = -Infinity;
  const clock = options.clock ?? (() => performance.now());
  const time = () => { const now = clock(); check(Number.isFinite(now) && now >= lastTime, 'Invalid/nonmonotonic clock');
    lastTime = now; return now; };
  try {
    engine._isReplayingBatch = true;
    const started = time(), deadline = started + options.timeMs;
    check(Number.isFinite(deadline), 'Invalid deadline');
    const seen = new Set(), roots = [];
    for (const move of engine.getLegalMoves()) {
      const point = move.point, index = engine._keyToIdx.get(point?.join(','));
      check(Array.isArray(point) && point.length === 2 && point.every(Number.isInteger)
        && Number.isInteger(index) && index >= 0 && index < engine.validPositions.length && !seen.has(index), 'Invalid legal root');
      seen.add(index);
      roots.push({ index, action: { type: 'move', point: [...point] }, before_sha256: rootHash,
        after_sha256: null, status: 'UNKNOWN', reason: 'not_checked' });
    }
    check(digest(serializeEngineState(engine)) === rootHash, 'Legal enumeration changed state');
    roots.sort((a, b) => a.index - b.index);
    roots.push({ index: engine.validPositions.length, action: { type: 'pass', point: null },
      before_sha256: rootHash, after_sha256: null, status: 'UNKNOWN', reason: 'not_checked' });
    const mask = Array(engine.validPositions.length + 1).fill(false);
    for (const row of roots) mask[row.index] = true;
    // PASS first for evidence availability; output remains native-index ordered.
    const order = [roots.at(-1), ...roots.slice(0, -1)];
    let timedOut = false;
    for (const row of order) {
      engine._restoreReplayState(snapshot);
      check(digest(serializeEngineState(engine)) === rootHash && engine.currentPlayer === rootActor, 'Root restore mismatch');
      if (time() >= deadline) { timedOut = true; break; }
      const applied = row.action.type === 'pass' ? engine.skipTurn() : engine.playMove(row.action.point);
      check(applied?.success, 'Native root action rejected');
      row.after_sha256 = digest(serializeEngineState(engine));
      if (time() >= deadline) { row.reason = 'deadline'; timedOut = true; break; }
      if (!engine.gameOver) {
        row.reason = 'nonterminal';
      } else {
        const winner = engine.getWinner();
        const area = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
        check(Object.values(area).every(Number.isFinite), 'Invalid terminal area');
        const maximum = Math.max(...Object.values(area)), leaders = engine.activePlayers.filter(player => area[player] === maximum);
        check(winner === (leaders.length === 1 ? leaders[0] : 'DRAW')
          && digest(serializeEngineState(engine)) === row.after_sha256, 'Inconsistent native terminal result');
        if (time() >= deadline) { row.reason = 'deadline'; timedOut = true; break; }
        row.status = 'TERMINAL'; row.reason = null; row.area = area; row.leaders = leaders; row.winner = winner;
        row.value = winner === 'DRAW' ? 0 : winner === rootActor ? 1 : -1;
        row.wdl = row.value > 0 ? 'win' : row.value < 0 ? 'loss' : 'draw';
      }
    }
    const winning = roots.find(row => row.status === 'TERMINAL' && row.value === 1);
    const finished = time();
    return { schema: 'lifeline-native-terminal-root-proof-v1', root_state_sha256: rootHash,
      root_player: rootActor, legal_mask: mask, roots,
      proof_kind: winning ? 'IMMEDIATE_NATURAL_WIN' : 'NO_IMMEDIATE_WIN_PROVED',
      proven_winning_action: winning ? { type: winning.action.type,
        point: winning.action.point === null ? null : [...winning.action.point] } : null,
      proven_winning_index: winning?.index ?? null,
      budget: { timeMs: options.timeMs, elapsedMs: finished - started, timedOut,
        clock: options.clock ? 'caller-supplied' : 'performance.now', deadline: 'cooperative, not a hard timeout' },
      limitations: 'One-step same-native-engine proof only; UNKNOWN is not a draw, absence of a proof is not a loss, and an immediate win is not asserted unique.',
    };
  } finally {
    engine._restoreReplayState(snapshot); engine._isReplayingBatch = batch;
    for (const item of scratch) { engine[item.name] = item.value; if (item.value && item.data) item.value.set(item.data); }
    for (const item of ephemeral) { if (item.has) engine[item.name] = item.value; else delete engine[item.name]; }
    check(digest(serializeEngineState(engine)) === rootHash, 'Proof failed to restore root state');
  }
}
