// Run against this checkout or pass another checkout's web frontend directory.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const frontend = process.argv[2]
  ? pathToFileURL(resolve(process.argv[2]) + '/')
  : new URL('../web前端/', import.meta.url);
await import(new URL('TopologyGameEngine.js', frontend));
const { GameEngine } = await import(new URL('GameEngine.js', frontend));
const { createProductSurfacePreset } = await import(new URL('ProductSurfacePresets.js', frontend));
const { createTopologyLocalGameSession, appendTopologyLocalGameAction, persistTopologyLocalGameSession } =
  await import(new URL('LocalGameSession.js', frontend));

function timed(fn, samples) {
  const start = performance.now();
  const result = fn();
  samples.push(performance.now() - start);
  return result;
}

function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { median: +median.toFixed(1), max: +sorted.at(-1).toFixed(1) };
}

function run(shape, gridSize, playerCount) {
  const options = { gridSize, playerCount };
  // The product controller defers classic large-board territory to a worker.
  if (shape === 'triangle') Object.assign(options, { boardShape: shape, rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
  else {
    options.boardDefinition = createProductSurfacePreset(shape, { gridSize });
    options.boardDefinition.topology.movementStrategy = 'simple-rays-v6';
  }
  const game = new GameEngine(options);
  const moveMs = [], snapshotMs = [], saveMs = [];
  const storage = new Map();
  const storageAdapter = { setItem: (key, value) => storage.set(key, value) };
  let session = game.isTopologyBoard ? createTopologyLocalGameSession(game.encodeTopologyState()) : null;
  const trace = createHash('sha256');
  let snapshot = game.getSnapshot();
  let seed = 20261129;
  for (let turn = 0; turn < 12; turn++) {
    assert.ok(snapshot.legalMoves.length && !game.gameOver);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const { point } = snapshot.legalMoves[seed % snapshot.legalMoves.length];
    // playMove returns the updated snapshot, including the next legal moves.
    const result = timed(() => game.playMove(point), moveMs);
    assert.ok(result.success);
    snapshot = timed(() => game.getSnapshot(), snapshotMs);
    assert.deepEqual(snapshot, result.snapshot);
    trace.update(JSON.stringify(snapshot));
    if (game.isTopologyBoard) {
      timed(() => {
        const encoded = game.encodeTopologyState();
        session = appendTopologyLocalGameAction(session, { type: 'player_move', vertexId: point }, encoded);
        assert.ok(session && persistTopologyLocalGameSession(session, storageAdapter));
      }, saveMs);
      trace.update(JSON.stringify(session.topologyState));
    }
  }
  console.log(JSON.stringify({ shape, gridSize, playerCount, vertices: game.validPositions.length,
    turns: moveMs.length, moveMs: summarize(moveMs), repeatSnapshotMs: summarize(snapshotMs),
    ...(saveMs.length ? { localSaveMs: summarize(saveMs) } : {}),
    traceSha256: trace.digest('hex') }));
}

run('triangle', 15, 2);
run('torus', 9, 2);
run('torus', 15, 2);
run('cylinder', 15, 4);
