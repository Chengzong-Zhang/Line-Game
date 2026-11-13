import './TopologyGameEngine.js?v=20261029-unified-r1';
import GameEngine from './GameEngine.js?v=20261029-unified-r1';
import { decodeTopologyState } from './TopologyStateCodec.js?v=20261029-unified-r1';
import { createTopologyReplayDocument, validateTopologyReplayDocument } from './ReplayCodec.js?v=20261113-player-feedback-r1';

const CACHE_BUDGET = 4 * 1024 * 1024;
const encodedBytes = value => JSON.stringify(value, (_key, item) => item instanceof Map ? [...item]
  : item instanceof Set ? [...item] : item).length * 2;
let document = null, engine = null, settings = null;
let checkpointBytes = 0, metadataBytes = 0;
const checkpoints = new Map();
let effects = [], lastAction = null, lastMoves = {}, previous = null;
let historyPool = [], historyPoolBytes = 4, effectsBytes = 4, eventCount = 0;
let cacheDisabled = false;

function trimCheckpoints() {
  while (checkpointBytes + metadataBytes > CACHE_BUDGET && checkpoints.size) {
    const oldest = [...checkpoints.keys()].find(value => value !== 0) ?? checkpoints.keys().next().value;
    checkpointBytes -= checkpoints.get(oldest).bytes; checkpoints.delete(oldest);
  }
}

function retainHistory(source) {
  if (cacheDisabled) return;
  // Accepted moves append immutable Superko keys. Checkpoints share that
  // verified prefix once, then reconstruct the complete Set when restored.
  if (source.historyHashes.size > historyPool.length) {
    for (const key of [...source.historyHashes].slice(historyPool.length)) {
      historyPool.push(key);
      historyPoolBytes += encodedBytes(key) + (historyPool.length > 1 ? 2 : 0);
    }
  }
  metadataBytes = historyPoolBytes + effectsBytes;
  if (metadataBytes > CACHE_BUDGET) {
    cacheDisabled = true;
    checkpoints.clear(); historyPool = []; effects = [];
    checkpointBytes = 0; metadataBytes = 0;
    return;
  }
  trimCheckpoints();
}

function displayState(source) {
  return { players: source.activePlayers, grid: new Map(source.grid), gameOver: source.gameOver, consecutiveSkips: source.consecutiveSkips,
    edges: Object.fromEntries(source.activePlayers.map(player => [player, [...source.edges[player]]])),
    areas: Object.fromEntries(source.activePlayers.map(player => [player, source.cachedTerritories[player].area])) };
}

function updateMarkers(source, event, previousSkips = 0) {
  if (!event) return;
  lastAction = { type: event.type, player: event.actor, point: event.vertexId ?? null };
  if (event.type === 'move') lastMoves[event.actor] = event.vertexId;
  else delete lastMoves[event.actor];
  const explicitSkips = event.type === 'skip' ? previousSkips + 1 : 0;
  const automaticSkips = Math.max(0, source.consecutiveSkips - explicitSkips);
  let skipped = event.actor;
  for (let index = 0; index < automaticSkips; index++) { skipped = source._getNextPlayer(skipped); delete lastMoves[skipped]; }
  for (const [player, point] of Object.entries(lastMoves)) {
    if (source.resignedPlayers.has(player) || source.grid.get(point) !== source._getPlayerStates(player).node) delete lastMoves[player];
  }
}

function retain(source, cursor) {
  retainHistory(source);
  if (cacheDisabled) return;
  const state = { cursor, ruleState: source._captureTopologyState(), lastAction: structuredClone(lastAction),
    lastMoves: { ...lastMoves }, historyCount: source.historyHashes.size };
  state.ruleState.historyHashes = null;
  state.bytes = encodedBytes(state);
  if (state.bytes + metadataBytes > CACHE_BUDGET) return;
  checkpointBytes -= checkpoints.get(cursor)?.bytes ?? 0;
  checkpoints.set(cursor, state); checkpointBytes += state.bytes;
  trimCheckpoints();
}

function displayEffect(before, current) {
  return {
      capturedPoints: [...before.grid].filter(([point, state]) => state > 0 && state % 2 === 1 && current.grid.get(point) !== state).map(([point]) => point),
      addedEdgesByPlayer: Object.fromEntries(current.players.map(player => {
        const edges = new Set(before.edges[player]); return [player, current.edges[player].filter(edge => !edges.has(edge))];
      })),
      territoryDelta: Object.fromEntries(current.players.map(player => [player, current.areas[player] - before.areas[player]])),
      gameEnded: current.gameOver && !before.gameOver,
  };
}

function validatedState(source, cursor, event) {
  engine = source;
  const current = displayState(source);
  if (event && previous && !cacheDisabled) {
    effects.push(displayEffect(previous, current));
    effectsBytes += encodedBytes(effects[effects.length - 1]) + (effects.length > 1 ? 2 : 0);
  }
  updateMarkers(source, event, previous?.consecutiveSkips ?? 0);
  previous = current;
  retainHistory(source);
  if (cursor % 16 === 0 || cursor >= eventCount - 1) retain(source, cursor);
}

function reviewState(cursor) {
  return { cursor, settings, ruleState: engine._captureTopologyState(), snapshot: engine.getSnapshot(),
    lastAction: structuredClone(lastAction), lastMoves: { ...lastMoves } };
}

async function seek(cursor, progress) {
  if (!document || !Number.isInteger(cursor) || cursor < 0 || cursor > document.actions.length) throw new Error('REPLAY_WORKER_UNVERIFIED');
  let checkpoint = null;
  for (const state of checkpoints.values()) if (state.cursor <= cursor && (!checkpoint || state.cursor > checkpoint.cursor)) checkpoint = state;
  if (checkpoint) {
    engine._restoreTopologyState({ ...checkpoint.ruleState,
      historyHashes: new Set(historyPool.slice(0, checkpoint.historyCount)) });
    lastAction = structuredClone(checkpoint.lastAction); lastMoves = { ...checkpoint.lastMoves };
  } else {
    const decoded = decodeTopologyState(document.initialState.topologyState);
    engine = new GameEngine({ ...settings, compiledBoard: decoded.board, deferTerritoryUpdates: false });
    engine.restoreTopologyState(document.initialState.topologyState);
    lastAction = null; lastMoves = {};
  }
  let currentEffect = effects[cursor - 1] ?? null;
  const previousBatch = engine._isReplayingBatch;
  engine._isReplayingBatch = true;
  try {
    for (let index = checkpoint?.cursor ?? 0; index < cursor; index++) {
      progress({ completed: index, total: cursor });
      await new Promise(resolve => setTimeout(resolve, 0));
      const event = document.actions[index];
      const previousSkips = engine.consecutiveSkips;
      const before = index === cursor - 1 && !currentEffect ? displayState(engine) : null;
      const result = event.type === 'move' ? engine.playMove(event.vertexId)
        : event.type === 'skip' ? engine.skipTurn() : engine.resignPlayer(event.actor);
      if (!result.success) throw new Error('REPLAY_SEEK_FAILED');
      updateMarkers(engine, event, previousSkips);
      if (before) currentEffect = displayEffect(before, displayState(engine));
      if ((index + 1) % 16 === 0) retain(engine, index + 1);
    }
    retain(engine, cursor);
  } finally { engine._isReplayingBatch = previousBatch; }
  progress({ completed: cursor, total: cursor });
  return { reviewState: reviewState(cursor), effect: currentEffect, cacheBytes: checkpointBytes + metadataBytes };
}

async function execute(message) {
  const progress = value => self.postMessage({ type: 'PROGRESS', requestId: message.requestId, progress: value });
  if (message.type === 'SEEK') return seek(message.cursor, progress);
  if (!['VERIFY', 'BUILD'].includes(message.type)) throw new Error('REPLAY_WORKER_INVALID_REQUEST');
  document = null; engine = null; settings = null; checkpoints.clear(); effects = [];
  checkpointBytes = 0; metadataBytes = 0; lastAction = null; lastMoves = {}; previous = null;
  historyPool = []; historyPoolBytes = 4; effectsBytes = 4;
  cacheDisabled = false;
  eventCount = message.type === 'BUILD' ? message.actions.length : message.document?.actions?.length ?? 0;
  const options = { onProgress: progress, onValidatedState: validatedState };
  const result = message.type === 'BUILD'
    ? { success: true, document: await createTopologyReplayDocument({ ...message.settings, ...options }, message.actions) }
    : await validateTopologyReplayDocument(message.document, options);
  if (!result.success) { checkpoints.clear(); engine = null; return result; }
  document = result.document;
  const decoded = decodeTopologyState(document.initialState.topologyState);
  settings = { boardDefinition: decoded.board.definition, boardHash: decoded.boardHash, boardShape: 'custom', rulesVersion: 'surface-v1',
    playerCount: Object.keys(decoded.ruleState.startingVertices).length,
    startPlayer: decoded.ruleState.turnOrder?.[0] ?? decoded.ruleState.currentPlayer,
    ...(decoded.ruleState.turnOrder ? { turnOrder: decoded.ruleState.turnOrder } : {}) };
  retain(engine, document.actions.length);
  return { ...result, effects: cacheDisabled ? null : effects, cacheBytes: checkpointBytes + metadataBytes,
    cacheDiagnostics: { cursors: [...checkpoints.keys()], historyBytes: [...engine.historyHashes].reduce((sum, value) => sum + value.length * 2, 0) } };
}

let queue = Promise.resolve();
self.onmessage = event => {
  const message = event.data;
  queue = queue.then(async () => {
    try { self.postMessage({ type: 'RESULT', requestId: message.requestId, result: await execute(message) }); }
    catch (_error) { self.postMessage({ type: 'ERROR', requestId: message.requestId, code: 'REPLAY_WORKER_FAILED' }); }
  });
};
