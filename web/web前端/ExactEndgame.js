import { GameEngine } from './GameEngine.js?v=20261029-unified-r1';

const INTERRUPTED = Symbol('exact endgame budget');

// A bounded, terminal-only search. It never mutates the caller's engine and
// returns no partial root ranking when a budget interrupts the search.
export function solveExactEndgame(source, {
  player = source?.currentPlayer, deadline = Infinity, timeMs = 100,
  maxNodes = 5000, maxRootActions = 4, now = () => performance.now(),
} = {}) {
  const started = now();
  let nodes = 0, cutoffs = 0, reason = null, end = Infinity;
  const budget = { timeMs, deadline, maxNodes, maxRootActions };
  const result = (status, extra = {}) => {
    const finished = now();
    if (status === 'complete' && finished >= end) {
      status = 'incomplete'; reason = 'time'; extra = {};
    }
    return { status, roots: [], bestValue: null, nodes, cutoffs,
      elapsedMs: Math.max(0, finished - started), budget, reason, ...extra };
  };
  const supported = source && !source.isTopologyBoard && source.playerCount === 2
    && source.boardShape === 'triangle' && source.rulesVersion === 'territory-v3'
    && source.rootMode === 'classic' && source.rootRulesVersion === 'root-v1'
    && Array.isArray(source.validPositions) && source.validPositions.length <= 55
    && source.resignedPlayers instanceof Set && source.resignedPlayers.size === 0
    && source.activePlayers?.length === 2 && source.activePlayers.includes(source.currentPlayer)
    && player === source.currentPlayer && !source.gameOver;
  if (!supported) { reason = 'unsupported-state'; return result('not-applicable'); }
  if (!Number.isFinite(started) || !(Number.isFinite(deadline) || deadline === Infinity)
    || !Number.isFinite(timeMs) || timeMs <= 0 || !Number.isSafeInteger(maxNodes) || maxNodes <= 0
    || !Number.isSafeInteger(maxRootActions) || maxRootActions <= 0) {
    reason = 'invalid-budget'; return result('incomplete');
  }
  end = Math.min(deadline, started + timeMs);
  const check = () => { if (now() >= end) { reason = 'time'; throw INTERRUPTED; } };
  const native = fn => { check(); const value = fn(); check(); return value; };
  const enter = () => { check(); if (nodes >= maxNodes) { reason = 'nodes'; throw INTERRUPTED; } nodes++; };
  let engine;
  const actions = () => {
    const moves = native(() => engine.getLegalMoves(engine.currentPlayer));
    return [...moves.map(({ point }) => ({ type: 'move', point: [...point] })),
      { type: 'pass', point: null }];
  };
  const apply = action => {
    const applied = native(() => action.type === 'pass' ? engine.skipTurn() : engine.playMove(action.point));
    if (!applied.success) throw new Error(`Native legal action failed: ${applied.reason}`);
  };
  const visit = (alpha, beta) => {
    enter();
    if (engine.gameOver) {
      native(() => engine._updateTerritories());
      const other = engine.activePlayers.find(p => p !== player);
      const a = engine.cachedTerritories[player].area, b = engine.cachedTerritories[other].area;
      if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('Invalid native terminal area');
      return Math.sign(a - b);
    }
    if (!engine.activePlayers.includes(engine.currentPlayer)) throw new Error('Invalid current actor');
    const maximizing = engine.currentPlayer === player;
    let best = maximizing ? -Infinity : Infinity;
    for (const action of actions()) {
      const snapshot = native(() => engine._captureReplayState());
      try {
        apply(action);
        const value = visit(alpha, beta);
        best = maximizing ? Math.max(best, value) : Math.min(best, value);
        if (maximizing) alpha = Math.max(alpha, best); else beta = Math.min(beta, best);
      } finally { engine._restoreReplayState(snapshot); }
      check();
      if (alpha >= beta) { cutoffs++; break; }
    }
    return best;
  };
  try {
    engine = native(() => {
      const clone = new GameEngine({ gridSize: source.gridSize, playerCount: source.playerCount,
        boardShape: source.boardShape, rulesVersion: source.rulesVersion,
        rootMode: source.rootMode, rootRulesVersion: source.rootRulesVersion,
        protectionRule: source.protectionRule, startPlayer: source.startPlayer,
        ...(source.explicitTurnOrder ? { turnOrder: [...source.turnOrder] } : {}),
        ...(source.hasCustomInitialPositions ? { initialPositions: source.initialPositions } : {}),
        ...(source.hasCustomInitialRoots ? { initialRoots: source.initialRoots } : {}),
        deferTerritoryUpdates: source.deferTerritoryUpdates });
      clone._restoreReplayState(source._captureReplayState());
      clone._isReplayingBatch = true;
      return clone;
    });
    const rootActions = actions();
    if (rootActions.length > Math.min(4, maxRootActions)) {
      reason = 'too-many-root-actions'; return result('not-applicable');
    }
    const roots = [];
    for (const action of rootActions) {
      const snapshot = native(() => engine._captureReplayState());
      let value;
      try { apply(action); value = visit(-Infinity, Infinity); }
      finally { engine._restoreReplayState(snapshot); }
      check();
      roots.push({ ...action, value });
    }
    check();
    return result('complete', { roots, bestValue: Math.max(...roots.map(root => root.value)) });
  } catch (error) {
    if (error === INTERRUPTED) return result('incomplete');
    if (error instanceof RangeError && /call stack/i.test(error.message)) {
      reason = 'stack-limit'; return result('incomplete');
    }
    throw error;
  }
}
