// Independent fixed or actual-reply-extended horizon audit. This does not decide label eligibility or
// calculate minimax values. Every reported complete result traverses all roots.
import { GameEngine } from "./GameEngine.js?v=20261029-unified-r1";
import { saveState, restoreState } from "./AIEngine.js?v=20261029-unified-r1";
import { installNativeEdgeGeometry } from "./MultiplayerNativeGeometry.js";

const NODE_BUDGET = Symbol("reply coverage node budget exhausted");
const TIME_BUDGET = Symbol("reply coverage time budget exhausted");
const PLY_LIMIT = Symbol("reply coverage ply limit reached");
const actionKey = point => point === null ? "PASS" : point.join(",");

function eligibleValueGeometry(engine) {
  return !engine.isTopologyBoard && engine.gridSize === 11 && engine.playerCount === 2
    && engine.boardShape === "triangle" && engine.rulesVersion === "territory-v3"
    && (engine.rootMode ?? "classic") === "classic" && (engine.rootRulesVersion ?? "root-v1") === "root-v1"
    && engine.activePlayers.length === 2 && engine.activePlayers.every(player => {
      const roots = engine._getRoots(player), initial = engine._getInitialPosition(player);
      return roots.length === 1 && roots[0][0] === initial[0] && roots[0][1] === initial[1];
    });
}

export function nativeReplySearchEngine(source, { valueGeometry = false } = {}) {
  const engine = new GameEngine({ gridSize: source.gridSize, playerCount: source.playerCount,
    boardShape: source.boardShape,
    ...(source.hasCustomInitialPositions ? { initialPositions: source.initialPositions } : {}),
    ...(source.hasCustomInitialRoots ? { initialRoots: source.initialRoots } : {}),
    startPlayer: source.startPlayer, ...(source.explicitTurnOrder ? { turnOrder: [...source.turnOrder] } : {}),
    rulesVersion: source.rulesVersion, protectionRule: source.protectionRule, deferTerritoryUpdates: true });
  restoreState(engine, saveState(source));
  engine._isReplayingBatch = true;
  if (valueGeometry && eligibleValueGeometry(source) && eligibleValueGeometry(engine)
      && JSON.stringify(source.activePlayers) === JSON.stringify(engine.activePlayers)
      && source.activePlayers.every(player => JSON.stringify(source._getRoots(player)) === JSON.stringify(engine._getRoots(player)))
      && ["_cleanupBrokenEdges", "_getOpponentConnectedPieces", "_getState", "getLinePoints", "canConnect", "isValidPosition"]
        .every(name => engine[name] === GameEngine.prototype[name])) {
    // The clone owns a fixed coordinate topology: its positionKeys contents are
    // constructed once and must never be mutated by value search or restore.
    // Reference and size checks catch common drift, not same-size Set mutation.
    const positionKeys = engine.positionKeys, positionCount = positionKeys.size;
    const players = [...engine.activePlayers];
    const roots = Object.fromEntries(players.map(player => [player, [...engine._getRoots(player)[0]]]));
    installNativeEdgeGeometry(engine);
    const cleanup = engine._cleanupBrokenEdges, connected = engine._getOpponentConnectedPieces;
    const guard = () => {
      if (engine.positionKeys !== positionKeys || positionKeys.size !== positionCount
          || !eligibleValueGeometry(engine) || engine.activePlayers.some((player, i) => player !== players[i])
          || players.some(player => engine._getRoots(player)[0].some((coordinate, i) => coordinate !== roots[player][i]))) {
        throw new Error("Defensive value geometry contract changed");
      }
    };
    engine._cleanupBrokenEdges = function(player) { guard(); return cleanup.call(this, player); };
    engine._getOpponentConnectedPieces = function(player) { guard(); return connected.call(this, player); };
  }
  return engine;
}

/**
 * Audit every native legal action through `depth` active actions, optionally
 * extending nonterminal leaves until the reply threshold, or until a native
 * terminal state. PASS counts for its actual actor; auto-skips do not.
 * Minima on an incomplete traversal are observed only, never a certificate.
 * Time is checked between native operations and is therefore a soft deadline.
 */
export function auditDefensiveReplyCoverage(source, { depth, minimumReplies = 2,
  extendUntilReplies = false, maxPly = 256, maxNodes = 100000,
  timeMs = 10000, now = () => performance.now() } = {}) {
  if (!source || source.gameOver || source.isTopologyBoard
      || (source.rootMode ?? "classic") !== "classic"
      || (source.rootRulesVersion ?? "root-v1") !== "root-v1") {
    throw new Error("Reply coverage supports nonterminal classic root-v1 coordinate boards only");
  }
  if (!Number.isInteger(depth) || depth < 1 || depth > 64
      || !Number.isInteger(minimumReplies) || minimumReplies < 0
      || typeof extendUntilReplies !== "boolean" || !Number.isInteger(maxPly) || maxPly < depth || maxPly > 256
      || !Number.isInteger(maxNodes) || maxNodes < 0
      || !Number.isFinite(timeMs) || timeMs < 0 || typeof now !== "function") {
    throw new Error("Invalid reply coverage depth, threshold or budget");
  }
  const survivors = source.activePlayers.filter(player => !source.resignedPlayers.has(player));
  const rootActor = source.currentPlayer;
  if (survivors.length < 2 || !survivors.includes(rootActor)) throw new Error("Invalid surviving actors");
  // Use the original engine's legal-move generator and native transitions,
  // without relying on the teacher's alpha-beta search or its optimizations.
  const engine = nativeReplySearchEngine(source);
  const started = now(), deadline = started + timeMs;
  const result = { status: "UNKNOWN_BUDGET", unknownReason: null, complete: false, depth, minimumReplies, extendUntilReplies, maxPly,
    rootActor, survivingPlayers: survivors, nodes: 0, rootActionKeys: null, rootsCompleted: 0,
    observed: { nonterminalLeaves: 0, terminalLeaves: 0, nonterminalInsufficientLeaves: 0,
      maxReachedPly: 0, minTerminalPly: null,
      nonterminalMinActions: null, terminalMinActions: null,
      insufficientWitness: null, terminalWitness: null }, elapsedMs: 0 };
  const observed = result.observed;
  const budget = () => { if (result.nodes >= maxNodes) throw NODE_BUDGET; if (now() >= deadline) throw TIME_BUDGET; };
  const checkTime = () => { if (now() >= deadline) throw TIME_BUDGET; };
  const actions = () => {
    checkTime();
    const moves = engine.getLegalMoves(engine.currentPlayer).map(move => [...move.point]);
    checkTime();
    return [...moves, null];
  };
  const counts = Object.fromEntries(survivors.map(player => [player, 0]));
  const path = [];
  function record(terminal, ply) {
    const name = terminal ? "terminal" : "nonterminal";
    observed[`${name}Leaves`]++;
    if (terminal) observed.minTerminalPly = observed.minTerminalPly === null ? ply : Math.min(observed.minTerminalPly, ply);
    const field = `${name}MinActions`;
    if (observed[field] === null) observed[field] = { ...counts };
    else for (const player of survivors) observed[field][player] = Math.min(observed[field][player], counts[player]);
    const witness = () => ({ actions: path.map(step => ({ actor: step.actor,
      point: step.point === null ? null : [...step.point] })), counts: { ...counts } });
    if (terminal && !observed.terminalWitness) observed.terminalWitness = witness();
    if (!terminal && survivors.some(player => player !== rootActor && counts[player] < minimumReplies)) {
      observed.nonterminalInsufficientLeaves++;
      if (!observed.insufficientWitness) observed.insufficientWitness = witness();
    }
  }
  function visit(ply) {
    budget();
    result.nodes++;
    observed.maxReachedPly = Math.max(observed.maxReachedPly, ply);
    const repliesMet = survivors.every(player => player === rootActor || counts[player] >= minimumReplies);
    if (engine.gameOver || (ply >= depth && (!extendUntilReplies || repliesMet))) {
      record(engine.gameOver, ply); return;
    }
    if (ply >= maxPly) throw PLY_LIMIT;
    for (const point of actions()) {
      const state = saveState(engine), actor = engine.currentPlayer;
      try {
        checkTime();
        const outcome = point === null ? engine.skipTurn() : engine.playMove(point);
        if (!outcome.success) throw new Error(`Native legal transition failed: ${outcome.reason}`);
        if (!(actor in counts)) throw new Error("Native transition used an unexpected actor");
        counts[actor]++;
        path.push({ actor, point });
        try { visit(ply + 1); } finally { path.pop(); counts[actor]--; }
      } finally { restoreState(engine, state); }
      if (ply === 0) result.rootsCompleted++;
    }
  }
  try {
    budget();
    result.rootActionKeys = actions().map(actionKey);
    visit(0);
    result.complete = true;
    result.status = "COMPLETE_COVERAGE";
  } catch (error) {
    if (error !== NODE_BUDGET && error !== TIME_BUDGET && error !== PLY_LIMIT) throw error;
    result.unknownReason = error === NODE_BUDGET ? "NODE_BUDGET" : error === TIME_BUDGET ? "TIME_BUDGET" : "PLY_LIMIT";
  } finally { result.elapsedMs = now() - started; }
  return result;
}
