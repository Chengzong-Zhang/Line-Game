// Compact independently replayed evidence for the actual UI-generated requests.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { GameEngine } from '../web前端/GameEngine.js';
import { restoreState } from '../web前端/AIEngine.js';
import { deserializeEngineEdges, serializeEngineState } from '../web前端/AIStateProtocol.js';
const [input, output] = process.argv.slice(2); assert(input && output);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = await readFile(input), report = JSON.parse(bytes), frontend = resolve('web/web前端');
assert.equal(report.harness, 'multiplayer-warmup-game-v1');
assert.equal(report.status, 'PASS_INTERACTIVE_PREWARMED_WORKER_IDENTITY_AND_NATIVE_CANDIDATES');
assert.deepEqual(report.errors, []); assert.deepEqual(report.sourceHashes, report.endSourceHashes);
async function verifySources() {
  for (const [name, expected] of Object.entries(report.sourceHashes)) {
    const file = resolve(frontend, name), local = relative(frontend, file);
    assert(local !== '..' && !local.startsWith('..' + sep) && !local.includes(':'));
    assert.equal(sha(await readFile(file)), expected, 'Current source drift: ' + name);
  }
}
await verifySources();
const restore = state => {
  const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
  restoreState(engine, { ...state, grid: new Map(state.gridEntries), edges: deserializeEngineEdges(state, engine.activePlayers),
    historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers), cachedTerritories: engine.cachedTerritories });
  engine._isReplayingBatch = true; assert.deepEqual(serializeEngineState(engine), state); return engine;
};
const unique = new Set(), rows = []; let transitions = 0;
for (const [index, row] of report.rows.entries()) {
  const request = row.request, state = request.serializedState, result = row.result;
  assert.equal(request.strategy, 'multiplayer'); assert.equal(request.topN, 5);
  assert(!unique.has(request.requestId)); unique.add(request.requestId);
  assert(row.ready && result && !row.error);
  for (const reply of [row.ready, result]) {
    assert.equal(reply.requestId, request.requestId); assert.equal(reply.strategy, request.strategy);
    assert.equal(reply.modelInfo.id, request.modelId);
    for (const field of ['positionRevision', 'rulesVersion', 'currentPlayer']) assert.equal(reply[field], state[field]);
  }
  assert(Number.isFinite(row.elapsedMs) && row.elapsedMs >= row.readyMs && row.readyMs >= 0);
  const worker = report.workers.find(item => item.id === row.workerId); assert(worker);
  const warm = worker.warmups.find(item => item.atMs < row.sentMs && item.message.modelId === request.modelId
    && ['playerCount', 'gridSize', 'boardShape', 'rulesVersion'].every(key => item.message.context[key] === state[key]));
  assert(warm, 'Formal request must reuse an earlier matching prewarm');
  assert.deepEqual(Object.keys(warm.message.context).sort(), ['boardShape', 'gridSize', 'playerCount', 'rulesVersion']);
  const messages = worker.messages.filter(item => item.requestId === request.requestId);
  assert.deepEqual(messages.map(item => item.type), ['READY', 'RESULT']);
  assert.equal(messages[1].atMs - row.sentMs, row.elapsedMs);
  assert(result.moves.length > 0 && result.moves.length <= 5);
  const seen = new Set(); let selectedState;
  for (const [moveIndex, move] of result.moves.entries()) {
    const key = JSON.stringify(move.point); assert(!seen.has(key)); seen.add(key);
    const engine = restore(state);
    if (move.point === null) { assert.equal(move.type, 'pass'); assert(engine.skipTurn().success); }
    else { assert(Array.isArray(move.point) && move.point.length === 2 && move.point.every(Number.isInteger)); assert(engine.playMove(move.point).success); }
    if (moveIndex === 0) selectedState = serializeEngineState(engine);
  }
  const next = report.rows[index + 1];
  if (next && next.workerId === row.workerId) {
    // The interactive script used consecutive AI seats; no human action lies
    // between these requests. This independently checks actual app application.
    assert.deepEqual(selectedState, next.request.serializedState, 'Next actual UI request does not follow the selected move'); transitions++;
  }
  rows.push({ workerId: row.workerId, modelId: request.modelId, playerCount: state.playerCount, gridSize: state.gridSize,
    currentPlayer: state.currentPlayer, positionRevision: state.positionRevision, selectedPoint: result.moves[0].point,
    returnedCandidates: result.moves.length, readyMs: row.readyMs, elapsedMs: row.elapsedMs,
    warmupLeadMs: row.sentMs - warm.atMs });
}
assert.deepEqual(report.validated.map(row => row.requestId), report.rows.map(row => row.request.requestId));
await verifySources();
const result = { schema: 'lifeline-interactive-prewarm-replay-summary-v1', status: 'PASS_ACTUAL_UI_REQUESTS_NATIVE_REPLAY_AND_PREWARM_IDENTITY',
  command: process.argv, verifierSha256: sha(await readFile(new URL(import.meta.url))), input: { path: input, sha256: sha(bytes) },
  sourceHashes: report.sourceHashes, requests: rows.length, candidates: rows.reduce((sum, row) => sum + row.returnedCandidates, 0),
  consecutiveApplicationTransitionsVerified: transitions, maximumMs: Math.max(...rows.map(row => row.elapsedMs)),
  allObservedUnder1000Ms: rows.every(row => row.elapsedMs < 1000), rows,
  limits: ['Only recorded 3/6-player size15 opening states and actual selected AI seats, not all topologies or hardware.',
    'Latency runs from formal Worker request to result reception and excludes UI scheduling/application/animation.',
    'Prewarm lead time is recorded; immediate moves and fresh network cache are not established here.',
    'Final AI move in each match needs separate visible UI/replay evidence; this script links only consecutive recorded requests.',
    'No playing-strength, Ultimate promotion, universal subsecond or production-release claim.'] };
await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: result.status, requests: result.requests, candidates: result.candidates,
  transitions, maximumMs: result.maximumMs }));
