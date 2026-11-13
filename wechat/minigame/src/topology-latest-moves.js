import { PLAYER_ORDER } from './core.js';

// Display history belongs to a replayed engine, alongside its rule state.
// It is deliberately excluded from the topology state codec and rule hashes.
const trackedEngines = new WeakMap();
const capturedMarkers = new WeakMap();
const nodeState = player => PLAYER_ORDER.indexOf(player) * 2 + 1;

function removeMissingMarkers(engine, latest) {
  for (const [player, id] of Object.entries(latest)) {
    if (!engine.activePlayers.includes(player) || engine.resignedPlayers.has(player)
      || engine.getStateAt(id) !== nodeState(player)) delete latest[player];
  }
}

export function trackTopologyLatestMoves(engine, initial = {}) {
  if (!engine.isTopologyBoard) return;
  const existing = trackedEngines.get(engine);
  if (existing) return;
  const metadata = { latest: { ...initial } };
  trackedEngines.set(engine, metadata);
  const captureState = engine._captureTopologyState, restoreState = engine._restoreTopologyState;
  engine._captureTopologyState = function () {
    const state = captureState.call(this);
    capturedMarkers.set(state, { ...metadata.latest });
    return state;
  };
  engine._restoreTopologyState = function (state) {
    const result = restoreState.call(this, state);
    const latest = capturedMarkers.get(state);
    if (latest) metadata.latest = { ...latest };
    return result;
  };
  const replayBatch = engine.replayBatch;
  engine.replayBatch = function (callback) {
    if (typeof callback !== 'function' || Object.prototype.toString.call(callback) === '[object AsyncFunction]')
      return replayBatch.call(this, callback);
    let transactionLatest;
    const result = replayBatch.call(this, transaction => {
      trackTopologyLatestMoves(transaction, metadata.latest);
      const outcome = callback(transaction);
      transactionLatest = topologyLatestMoves(transaction);
      return outcome;
    });
    if (result?.success) metadata.latest = transactionLatest;
    return result;
  };
  const hasValidMoves = engine._hasValidMoves;
  engine._hasValidMoves = function (player) {
    const available = hasValidMoves.call(this, player);
    if (!available) delete metadata.latest[player];
    return available;
  };
  for (const [method, type] of [['playMove', 'move'], ['skipTurn', 'skip'], ['resignPlayer', 'resign']]) {
    const operation = engine[method];
    engine[method] = function (...args) {
      const previous = metadata.latest;
      metadata.latest = { ...previous };
      try {
        const player = type === 'resign' ? args[0] ?? this.currentPlayer : this.currentPlayer;
        if (type === 'move') metadata.latest[player] = this._canonicalId(args[0]);
        else delete metadata.latest[player];
        const result = operation.apply(this, args);
        if (!result?.success) metadata.latest = previous;
        else removeMissingMarkers(this, metadata.latest);
        return result;
      } catch (error) { metadata.latest = previous; throw error; }
    };
  }
}

export function restoreTopologyLatestMoves(engine, latest = {}) {
  trackTopologyLatestMoves(engine);
  const metadata = trackedEngines.get(engine);
  if (metadata) {
    metadata.latest = { ...latest };
    removeMissingMarkers(engine, metadata.latest);
  }
}

export function topologyLatestMoves(engine) {
  const metadata = trackedEngines.get(engine);
  if (!metadata) return undefined;
  removeMissingMarkers(engine, metadata.latest);
  return { ...metadata.latest };
}
