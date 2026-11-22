// Isolated, bounded native rule probe. No model, labels, decision or product route.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';

const check = (condition, message) => { if (!condition) throw new Error(message); };
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key = point => point.join(',');
const diff = (before, after) => ({ removed: before.filter(x => !after.includes(x)), added: after.filter(x => !before.includes(x)) });
function copy(source) {
  const e = new GameEngine({ gridSize: source.gridSize, playerCount: source.playerCount, boardShape: source.boardShape,
    startPlayer: source.startPlayer, ...(source.explicitTurnOrder ? { turnOrder: [...source.turnOrder] } : {}),
    initialPositions: source.hasCustomInitialPositions ? source.initialPositions : undefined, initialRoots: source.initialRoots,
    rootMode: source.rootMode, rootRulesVersion: source.rootRulesVersion, rulesVersion: source.rulesVersion,
    protectionRule: source.protectionRule, deferTerritoryUpdates: true });
  e._restoreReplayState(source._captureReplayState()); e._isReplayingBatch = true;
  check(hash(serializeEngineState(e)) === hash(serializeEngineState(source)), 'Clone identity mismatch');
  return e;
}
function validSource(e) {
  check(e instanceof GameEngine && !e.isTopologyBoard && e.playerCount === 2 && e.activePlayers.length === 2
    && e.boardShape === 'triangle' && e.rulesVersion === 'territory-v3'
    && e.rootMode === 'classic' && e.rootRulesVersion === 'root-v1' && !e.gameOver
    && e.resignedPlayers instanceof Set && e.resignedPlayers.size === 0 && e.activePlayers.includes(e.currentPlayer)
    && e._moveProbeUndo == null && e.grid instanceof Map && e.historyHashes instanceof Set && e.historyHashes.size > 0
    && e.activePlayers.every(p => e.edges[p] instanceof Set && Array.isArray(e.getRoots(p))), 'Unsupported or incomplete classic duel state');
}
// Read only: derive reachability along intact explicit node-to-node edges, not physical adjacency.
function material(e, player) {
  const states = e._getPlayerStates(player), nodes = [], lines = [];
  for (const point of e.validPositions) {
    const state = e._getState(point);
    if (state === states.node) nodes.push(key(point));
    else if (state === states.line) lines.push(key(point));
  }
  nodes.sort(); lines.sort();
  const edges = [...e.edges[player]].sort(), intact = [];
  for (const edge of edges) {
    const parts = edge.split('|'); check(parts.length === 2, 'Malformed logical edge');
    const points = parts.map(p => p.split(',').map(Number));
    check(points.every(p => p.length === 2 && p.every(Number.isInteger) && e.isValidPosition(p)), 'Invalid edge endpoint');
    const line = e.getLinePoints(...points);
    if (line.length && points.every(p => e._getState(p) === states.node)
      && line.every(p => [states.node,states.line].includes(e._getState(p)))) intact.push({edge, parts, line});
  }
  const reachable = new Set(e.getRoots(player).map(key).filter(k => nodes.includes(k)));
  let changed = true;
  while (changed) { changed = false; for (const item of intact) {
    if (reachable.has(item.parts[0]) && !reachable.has(item.parts[1])) { reachable.add(item.parts[1]); changed = true; }
    if (reachable.has(item.parts[1]) && !reachable.has(item.parts[0])) { reachable.add(item.parts[0]); changed = true; }
  }}
  const connectedLines = new Set();
  for (const item of intact) if (item.parts.every(k => reachable.has(k)))
    for (const p of item.line) if (e._getState(p) === states.line) connectedLines.add(key(p));
  return { nodes, lines, edges, intactEdges:intact.map(item => item.edge).sort(), rootedNodes:[...reachable].sort(), rootedLines:[...connectedLines].sort(),
    rootedEdges:intact.filter(item => item.parts.every(k => reachable.has(k))).map(item => item.edge).sort() };
}
function describe(before, after) {
  return Object.fromEntries(Object.keys(before).map(k => [k, diff(before[k], after[k])]));
}
function apply(e, action) {
  check(action && ((action.type === 'pass' && action.point === null)
    || (action.type === 'move' && Array.isArray(action.point) && action.point.length === 2 && action.point.every(Number.isInteger))), 'Invalid action');
  const result = action.type === 'pass' ? e.skipTurn() : e.playMove(action.point);
  check(result.success, 'Illegal native action');
}
function run(source, candidate, options = {}) {
  validSource(source);
  check(options && typeof options === 'object' && Object.keys(options).every(k => ['timeMs','clock','shouldCancel'].includes(k))
    && Number.isFinite(options.timeMs) && options.timeMs >= 0 && options.timeMs <= 60000
    && (options.clock === undefined || typeof options.clock === 'function')
    && (options.shouldCancel === undefined || typeof options.shouldCancel === 'function'), 'Invalid probe options');
  const beforeState = serializeEngineState(source), beforeReplay = source._captureReplayState(), beforeHash = hash(beforeState);
  const now = options.clock ?? (() => performance.now()); let last = -Infinity;
  const clock = () => { const t = now(); check(Number.isFinite(t) && t >= last, 'Invalid/nonmonotonic clock'); last = t; return t; };
  const started = clock(), end = started + options.timeMs; check(Number.isFinite(end), 'Invalid deadline');
  const result = { schema:'lifeline-native-cut-response-probe-v1', sourceHash:beforeHash, sourceActor:source.currentPlayer,
    candidate: candidate ?? null, candidateApplied:false, replyActor:null, status:null, totalLegal:null, rows:[],
    elapsedMs:null, timing:'Cooperative checks; a single clone, legality enumeration or native action may overrun timeMs.',
    scope:'Native one-action consequences only; no multi-ply safety or strength guarantee.' };
  const interrupted = () => { if (options.shouldCancel?.()) { result.status = 'CANCELLED'; return true; }
    if (clock() >= end) { result.status = 'TIMEOUT'; return true; } return false; };
  try {
    if (interrupted()) return result;
    const position = copy(source);
    if (candidate !== null) {
      apply(position, candidate); result.candidateApplied = true;
      if (interrupted()) return result;
      if (position.gameOver) {
        const winner = position.getWinner();
        result.candidateTerminal = {winner, area:Object.fromEntries(position.activePlayers.map(p => [p,position.cachedTerritories[p].area]))};
        result.status = 'CANDIDATE_TERMINAL'; return result;
      }
    }
    result.replyActor = position.currentPlayer;
    const positionHash = hash(serializeEngineState(position));
    const baseline = Object.fromEntries(position.activePlayers.map(p => [p,material(position,p)]));
    if (interrupted()) return result;
    const moves = position.getLegalMoves().map(m => ({type:'move', point:[...m.point]}));
    check(hash(serializeEngineState(position)) === positionHash, 'Legal enumeration changed state');
    moves.push({type:'pass',point:null}); result.totalLegal = moves.length;
    if (interrupted()) return result;
    for (const action of moves) {
      if (interrupted()) return result;
      const e = copy(position); apply(e, action);
      const perPlayer = Object.fromEntries(e.activePlayers.map(p => [p,describe(baseline[p],material(e,p))]));
      let terminal = null;
      if (e.gameOver) { const winner = e.getWinner(); terminal = {winner,area:Object.fromEntries(e.activePlayers.map(p => [p,e.cachedTerritories[p].area]))}; }
      result.rows.push({action, actor:result.replyActor, nextActor:e.gameOver ? null : e.currentPlayer,
        terminal, stateHash:hash(serializeEngineState(e)), perPlayer});
      if (interrupted()) return result;
    }
    result.status = 'COMPLETE'; return result;
  } finally {
    result.elapsedMs = clock() - started;
    check(hash(serializeEngineState(source)) === beforeHash && isDeepStrictEqual(source._captureReplayState(), beforeReplay), 'Caller state changed');
  }
}
export const probeCutResponses = (engine, options) => run(engine, null, options);
export const probeAfterCandidate = (engine, action, options) => run(engine, action, options);
