// Plain metadata and mock transport only. No GameEngine, model scoring, or search.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { resolve } from 'node:path';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { createNativePvAdapterSessionV2, verifyNativePvReplayV2 } from './native-pv-arena-adapter-v2.mjs';

const originalProfile = { strategy: 'native-pv-puct-v1', candidatePath: resolve('mock-only-candidate.json'),
  candidateSha256: 'a'.repeat(64), testOnly: true, timeLimitMs: 1000, searchTimeMs: 0,
  maxSimulations: 0, maxNodes: 8, maxDepth: 2, cPuct: 1, priorMix: 0, proofTimeMs: 0 };
const selected = { candidatePath: originalProfile.candidatePath, candidateSha256: originalProfile.candidateSha256,
  identity: 'b'.repeat(64), embeddedBodySha256: 'c'.repeat(64), size: 5, testOnly: true, step: 1, mode: 'joint' };
function metadataGame() {
  const game = { gridSize: 5, playerCount: 2, boardShape: 'triangle', startPlayer: 'BLACK', currentPlayer: 'BLACK',
    activePlayers: ['BLACK', 'WHITE'], initialRoots: { BLACK: [[0, 0]], WHITE: [[4, 0]] },
    rootMode: 'classic', rootRulesVersion: 'root-v1', rootActionsRemaining: {}, rulesVersion: 'territory-v3',
    protectionRule: 'duel-first-unprotected-v1', positionRevision: 0, consecutiveSkips: 0,
    grid: new Map(), edges: { BLACK: new Set(), WHITE: new Set() }, historyHashes: new Set(['mock-history']),
    resignedPlayers: new Set(), gameOver: false, turnCount: 0,
    validPositions: Array.from({ length: 15 }, (_, i) => [i, 0]),
    _keyToIdx: new Map(Array.from({ length: 15 }, (_, i) => [`${i},0`, i])) };
  game.getRoots = actor => structuredClone(game.initialRoots[actor]);
  game.getLegalMoves = () => [{ point: [0, 0] }]; // Fixed mock, no rules calculation.
  game._captureReplayState = () => serializeEngineState(game);
  return game;
}
function mockSearch(request) {
  const s = request.search;
  return { schema: 'lifeline-native-policy-value-search-v1', root_state_sha256: request.stateHash,
    root_player: request.actor, test_only: true, runtime_admitted: false, policy_mask: false, policy_target: null,
    legal_mask: [true, ...Array(14).fill(false), true], selected_index: 0,
    selected_action: { type: 'move', point: [0, 0] }, decision_source: 'LEGAL_FALLBACK',
    roots: [0, 15].map(index => ({ index, action: index === 15 ? { type: 'pass', point: null }
      : { type: 'move', point: [0, 0] }, prior: null, visits: 0, valueSum: 0,
      network_leaves: 0, terminal_leaves: 0, proven_leaves: 0 })),
    budget: { simulations: 0, maxSimulations: s.maxSimulations, maxNodes: s.maxNodes, maxDepth: s.maxDepth,
      cPuct: s.cPuct, priorMix: s.priorMix, timeMs: 0, proofTimeMs: 0,
      forceRootCoverage: false, proveLeafPassWins: false, rootLegalActions: 2, rootVisitedActions: 0,
      rootCoverageComplete: false, nodes: 1, depthLimited: 0, nodeLimited: 0, elapsedMs: 0,
      timedOut: false, clock: 'performance.now', deadline: 'cooperative; native operations can overrun' } };
}
function mockFactory({ corrupt = false, readyDelay = 0 } = {}) {
  const stats = { created: 0, terminated: 0, requests: 0 };
  const factory = (_url, { workerData: pin }) => {
    stats.created++;
    const worker = new EventEmitter();
    worker.terminate = async () => { stats.terminated++; };
    worker.postMessage = request => {
      stats.requests++;
      const result = { type: 'result', sessionId: pin.sessionId, requestId: request.requestId,
        stateHash: request.stateHash, actor: request.actor, candidateSha256: pin.candidateSha256,
        candidateIdentity: pin.identity, testOnly: pin.testOnly, embeddedBodySha256: selected.embeddedBodySha256,
        searchSpec: request.search, search: mockSearch(request), times: { totalMs: 0 } };
      if (corrupt) result.search.roots[0].visits = 1;
      queueMicrotask(() => worker.emit('message', result));
    };
    const ready = () => worker.emit('message', { type: 'ready', sessionId: pin.sessionId,
      candidateSha256: pin.candidateSha256, candidateIdentity: pin.identity, testOnly: pin.testOnly,
      embeddedBodySha256: selected.embeddedBodySha256, times: { initMs: 0 } });
    if (readyDelay) setTimeout(ready, readyDelay).unref(); else queueMicrotask(ready);
    return worker;
  };
  return { stats, factory };
}

const mock = mockFactory(), profile = structuredClone(originalProfile), game = metadataGame();
const before = serializeEngineState(game);
const adapter = createNativePvAdapterSessionV2(profile, selected, { workerFactory: mock.factory });
assert.equal(mock.stats.created, 0, 'Factory must not prewarm');
profile.maxDepth = 100; // A caller mutation must not alter the frozen request specification.
const a = await adapter.decide(game, 'mock-1');
assert.equal(a.status, 'action');
assert.equal(a.workerEvidence.searchSpec.maxDepth, 2);
assert.equal(a.transport.coldRequest, true);
const b = await adapter.decide(game, 'mock-2');
assert.equal(b.status, 'action');
assert.equal(b.transport.coldRequest, false);
assert.equal(a.transport.sessionId, b.transport.sessionId);
assert.equal(mock.stats.created, 1);
assert.equal(mock.stats.requests, 2);
assert.equal(mock.stats.terminated, 0);
verifyNativePvReplayV2(game, a, 'mock-1', 0, originalProfile, { byProfile: { 0: selected } });
const bad = structuredClone(a); bad.transport.actor = 'WHITE';
assert.throws(() => verifyNativePvReplayV2(game, bad, 'mock-1', 0, originalProfile,
  { byProfile: { 0: selected } }), /Corrupt persistent transport/);
await adapter.close();
assert.equal(mock.stats.terminated, 1);
await assert.rejects(adapter.decide(game, 'closed'), /closed/);

const broken = mockFactory({ corrupt: true });
const rejected = createNativePvAdapterSessionV2(originalProfile, selected, { workerFactory: broken.factory });
assert.equal((await rejected.decide(game, 'corrupt-root')).status, 'identity-error');
assert.equal(broken.stats.terminated, 1);

const expiredMock = mockFactory();
const expired = createNativePvAdapterSessionV2(originalProfile, selected, { workerFactory: expiredMock.factory });
assert.equal((await expired.decide(game, 'expired', { started: performance.now() - 1001 })).status, 'timeout');
assert.equal(expiredMock.stats.created, 0);

const slowMock = mockFactory({ readyDelay: 100 });
const slow = createNativePvAdapterSessionV2({ ...originalProfile, timeLimitMs: 25 }, selected,
  { workerFactory: slowMock.factory });
assert.equal((await slow.decide(game, 'slow-init')).status, 'timeout');
assert.equal(slowMock.stats.requests, 0, 'Expired initialization must not trigger search');
assert.equal(slowMock.stats.terminated, 1);
assert.deepEqual(serializeEngineState(game), before);
assert.throws(() => createNativePvAdapterSessionV2({ ...originalProfile, testOnly: false },
  { ...selected, testOnly: false, size: 11 }, { workerFactory: mock.factory }), /testOnly/);
console.log(JSON.stringify({ status: 'PASS_MOCK_METADATA_ONLY', checks: 8, real_engine_runs: 0,
  model_scores: 0, actual_worker_runs: 0, limitation: 'No numerical parity, speed or strength claim.' }));
