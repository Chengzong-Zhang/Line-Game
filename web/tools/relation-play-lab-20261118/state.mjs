// Browser-only, isolated relation-play lab state restoration. No training imports.
import { GameEngine } from '../../web前端/GameEngine.js';
import { deserializeEngineEdges, getRootStateIdentity, restoreEngineRootState,
  serializeEngineState } from '../../web前端/AIStateProtocol.js';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const same = (a, b) => {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b)
    && a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (!record(a) || !record(b)) return false;
  const ak = Object.keys(a).sort(), bk = Object.keys(b).sort();
  return same(ak, bk) && ak.every(k => same(a[k], b[k]));
};
const unique = list => new Set(list).size === list.length;
const playersRecord = (value, players) => record(value)
  && same(Object.keys(value).sort(), [...players].sort());

export function engineFromRelationState(state) {
  check(record(state) && state.gridSize === 11 && state.boardShape === 'triangle'
    && state.playerCount === 2 && state.rulesVersion === 'territory-v3'
    && state.rootMode === 'classic' && state.rootRulesVersion === 'root-v1'
    && state.protectionRule === 'duel-first-unprotected-v1' && !state.isTopologyBoard,
  'Unsupported relation lab state scope');
  check(Array.isArray(state.activePlayers) && Array.isArray(state.gridEntries)
    && Array.isArray(state.historyHashes) && state.historyHashes.length > 0
    && state.historyHashes.every(h => typeof h === 'string' && h.length > 0) && unique(state.historyHashes)
    && Array.isArray(state.resignedPlayers) && unique(state.resignedPlayers)
    && Number.isInteger(state.consecutiveSkips) && state.consecutiveSkips >= 0 && state.consecutiveSkips < 2
    && Number.isInteger(state.turnCount) && state.turnCount >= 0
    && Number.isInteger(state.positionRevision) && state.positionRevision >= 0
    && state.gameOver === false, 'Invalid full or live state');

  const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
  const players = engine.activePlayers;
  check(same(players, state.activePlayers) && players.includes(state.startPlayer)
    && players.includes(state.currentPlayer) && state.resignedPlayers.length === 0
    && playersRecord(state.edges, players) && playersRecord(state.initialRoots, players)
    && playersRecord(state.roots, players) && playersRecord(state.rootActionsRemaining, players),
  'Invalid actors, roots, edges or resignation state');
  const validValues = new Set([0, ...players.flatMap(p => Object.values(engine._getPlayerStates(p)))]);
  check(state.gridEntries.length === engine.validPositions.length
    && state.gridEntries.every(entry => Array.isArray(entry) && entry.length === 2
      && typeof entry[0] === 'string' && engine._keyToIdx.has(entry[0]) && validValues.has(entry[1]))
    && unique(state.gridEntries.map(entry => entry[0])), 'Invalid grid entries');
  for (const player of players) {
    const roots = state.roots[player], quota = state.rootActionsRemaining[player];
    check(Array.isArray(roots) && same(roots, engine.initialRoots[player]) && record(quota)
      && same(Object.keys(quota).sort(), ['add', 'relocate']) && quota.add === 0 && quota.relocate === 0,
    'Invalid classic roots or quotas');
    const edges = state.edges[player];
    check(Array.isArray(edges) && unique(edges) && edges.every(edge => {
      if (typeof edge !== 'string') return false;
      const parts = edge.split('|');
      return parts.length === 2 && parts[0] < parts[1]
        && engine._keyToIdx.has(parts[0]) && engine._keyToIdx.has(parts[1]);
    }), 'Invalid logical edges');
  }
  engine.grid = new Map(state.gridEntries);
  engine.edges = deserializeEngineEdges(state, players);
  engine.historyHashes = new Set(state.historyHashes);
  engine.resignedPlayers = new Set(state.resignedPlayers);
  engine.currentPlayer = state.currentPlayer;
  restoreEngineRootState(engine, state);
  engine.consecutiveSkips = state.consecutiveSkips;
  engine.gameOver = state.gameOver;
  engine.turnCount = state.turnCount;
  engine.positionRevision = state.positionRevision;
  engine._territoryStateRevision = state.positionRevision;
  engine._territoryCacheRevision = -1;
  engine._isReplayingBatch = true;
  check(typeof state.rootStateIdentity === 'string' && state.rootStateIdentity === getRootStateIdentity(engine),
    'Root state identity mismatch');
  check(same(serializeEngineState(engine), state), 'State failed complete serialization round trip');
  return engine;
}
