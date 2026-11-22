// G5 native rules and mock transport; no model scoring or actual search.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { resolve } from 'node:path';
import { mkdtemp, readFile, writeFile, unlink, rmdir } from 'node:fs/promises';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { createNativePvAdapterSessionV2, verifyNativePvReplayV2 } from './native-pv-arena-adapter-v2.mjs';
import { createNativePvV8Sessions, sources, main } from './run-native-pv-arena-v8.mjs';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { root, unseal, sealed, lease } from './neural-posttraining-data.mjs';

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

const mock = mockFactory(), game = metadataGame(), before = serializeEngineState(game);
const profiles = [structuredClone(originalProfile), structuredClone(originalProfile)];
const assets = { byProfile: { 0: selected, 1: selected } };
const pool = createNativePvV8Sessions(profiles, assets, {
  sessionFactory: (profile, pin) => createNativePvAdapterSessionV2(profile, pin, { workerFactory: mock.factory })
});
assert.equal(mock.stats.created, 0);
const a = await pool.decide(game, 0, 'game-0', { started: performance.now(), timeoutMs: 1000 });
const b = await pool.decide(game, 0, 'game-1', { started: performance.now(), timeoutMs: 1000 });
const c = await pool.decide(game, 1, 'game-2', { started: performance.now(), timeoutMs: 1000 });
assert.equal(a.status, 'action'); assert.equal(b.status, 'action'); assert.equal(c.status, 'action');
assert(a.transport.coldRequest && !b.transport.coldRequest && c.transport.coldRequest);
assert.equal(a.transport.sessionId, b.transport.sessionId);
assert.notEqual(a.transport.sessionId, c.transport.sessionId);
assert.equal(mock.stats.created, 2); assert.equal(mock.stats.requests, 3);
const restored = structuredClone(a); // checkpoint serialization must retain V2 evidence
verifyNativePvReplayV2(game, restored, 'game-0', 0, originalProfile, assets);
restored.transport.candidateSha256 = 'd'.repeat(64);
assert.throws(() => verifyNativePvReplayV2(game, restored, 'game-0', 0, originalProfile, assets), /Corrupt persistent transport/);
assert.deepEqual(serializeEngineState(game), before);
await pool.close(); assert.equal(mock.stats.terminated, 2);
await assert.rejects(pool.decide(game, 0, 'closed', { started: performance.now(), timeoutMs: 1000 }), /Invalid v8/);

const broken = mockFactory({ corrupt: true });
const retry = createNativePvV8Sessions(profiles, assets, {
  sessionFactory: (profile, pin) => createNativePvAdapterSessionV2(profile, pin, { workerFactory: broken.factory })
});
assert.equal((await retry.decide(game, 0, 'bad-1', { started: performance.now(), timeoutMs: 1000 })).status, 'identity-error');
assert.equal((await retry.decide(game, 0, 'bad-2', { started: performance.now(), timeoutMs: 1000 })).status, 'identity-error');
assert.equal(broken.stats.created, 2); assert.equal(broken.stats.terminated, 2);
await retry.close();

// Closure lookup uses only mock metadata; it must bind the distinct V8 runner and worker.
const config = { schema: 'lifeline-baseline-arena-v8-native-selfplay', profiles };
const pins = await sources(config, { sourceHashes: {} }, { sourceHashes: {} });
for (const file of ['run-native-pv-arena-v8.mjs', 'native-pv-arena-worker-v2.mjs',
  'native-pv-arena-adapter-v2.mjs', 'native-policy-value-trained-inference-v2.mjs'])
  assert(Object.keys(pins).some(path => path.endsWith(file)), `Missing ${file}`);
assert(!Object.keys(pins).some(path => path.endsWith('run-ai-baseline-arena-20261117.mjs')));
const evalPins = await sources({ ...config, schema: 'lifeline-baseline-arena-v8-native-evaluation' },
  { sourceHashes: {} }, { sourceHashes: {} });
assert.deepEqual(evalPins, pins);
await assert.rejects(sources({ ...config, schema: 'lifeline-baseline-arena-v7-native-selfplay' }), /v8 arena/);

// Full G5 runner interruption/resume fixture: native rules, entirely fake search
// evidence and transport, no model or actual worker. Fixture-only hooks cannot be
// activated by the CLI and production configs reject testOnly/fixture.
function recoveryWorkerFactory(_url, { workerData: pin }) {
  const worker = new EventEmitter(); worker.terminate = async () => {};
  worker.postMessage = request => {
    const engine = engineFromTrainingState(request.state);
    const n = engine.validPositions.length, mask = Array(n + 1).fill(false);
    for (const move of engine.getLegalMoves()) mask[engine._keyToIdx.get(move.point.join(','))] = true;
    mask[n] = true;
    const roots = mask.flatMap((legal, index) => legal ? [{ index,
      action: index === n ? { type: 'pass', point: null } : { type: 'move', point: engine.validPositions[index] },
      prior: 1 / mask.filter(Boolean).length, visits: 1, valueSum: 0,
      network_leaves: 1, terminal_leaves: 0, proven_leaves: 0 }] : []);
    const s = request.search, first = roots[0];
    const search = { schema: 'lifeline-native-policy-value-search-v1', root_state_sha256: request.stateHash,
      root_player: request.actor, test_only: true, runtime_admitted: false, policy_mask: false, policy_target: null,
      legal_mask: mask, selected_index: first.index, selected_action: first.action,
      decision_source: 'PUCT_APPROX_VISITS', roots, budget: { simulations: roots.length,
        maxSimulations: s.maxSimulations, maxNodes: s.maxNodes, maxDepth: s.maxDepth, cPuct: s.cPuct,
        priorMix: s.priorMix, timeMs: s.searchTimeMs, proofTimeMs: 0, forceRootCoverage: true,
        proveLeafPassWins: true, rootLegalActions: roots.length, rootVisitedActions: roots.length,
        rootCoverageComplete: true, nodes: 1, depthLimited: 0, nodeLimited: 0, elapsedMs: 0,
        timedOut: false, clock: 'performance.now', deadline: 'cooperative; native operations can overrun' } };
    queueMicrotask(() => worker.emit('message', { type: 'result', sessionId: pin.sessionId,
      requestId: request.requestId, stateHash: request.stateHash, actor: request.actor,
      candidateSha256: pin.candidateSha256, candidateIdentity: pin.identity, testOnly: pin.testOnly,
      embeddedBodySha256: selected.embeddedBodySha256, searchSpec: s, search, times: { totalMs: 0 } }));
  };
  queueMicrotask(() => worker.emit('message', { type: 'ready', sessionId: pin.sessionId,
    candidateSha256: pin.candidateSha256, candidateIdentity: pin.identity, testOnly: pin.testOnly,
    embeddedBodySha256: selected.embeddedBodySha256, times: { initMs: 0 } }));
  return worker;
}
const fixturePath = await mkdtemp(resolve(root, 'working/tmp/v8-recovery-fixture-'));
const runPath = resolve(fixturePath, 'run'), configPath = resolve(fixturePath, 'config.json');
const fixtureProfile = { ...originalProfile, timeLimitMs: 10000, searchTimeMs: 7500,
  maxSimulations: 64, maxNodes: 128, maxDepth: 4 };
const fixtureConfig = { schema: 'lifeline-baseline-arena-v8-native-selfplay', fixture: true,
  settings: { gridSize: 5, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
    rootMode: 'classic', deferTerritoryUpdates: true, protectionRule: 'duel-first-unprotected-v1' },
  profiles: [fixtureProfile, fixtureProfile], timeoutMs: 10000, maxPlies: 3,
  dataPolicy: { selection: 'root-visits-temperature-1', seed: 42 },
  openings: [{ id: 'fixture', actions: [] }],
  schedule: [{ id: 'opening-fixture-black-0-white-1', openingId: 'fixture', blackProfileIndex: 0, whiteProfileIndex: 1 }] };
await writeFile(configPath, JSON.stringify(fixtureConfig));
const hooks = { assets: { ...assets, sourceHashes: {} },
  sessionFactory: (profile, pin) => createNativePvAdapterSessionV2(profile, pin, { workerFactory: recoveryWorkerFactory }) };
const args = ['--config', configPath, '--run-root', runPath, '--fixture', '--max-new-units', '1'];
await assert.rejects(main(args), /Invalid arena configuration/); // CLI cannot use mock hooks.
assert.equal(await main(args, hooks), 75);
const checkpointPath = resolve(runPath, 'checkpoint.json'), checkpointRaw = await readFile(checkpointPath, 'utf8');
const checkpoint = unseal(JSON.parse(checkpointRaw));
assert.equal(checkpoint.units, 1); assert.equal(checkpoint.games[0].actions.length, 1);
assert(checkpoint.games[0].actions[0].transport && checkpoint.games[0].actions[0].searchSampling);
const corrupt = structuredClone(checkpoint); corrupt.games[0].actions[0].transport.actor = 'INVALID';
await writeFile(checkpointPath, JSON.stringify(sealed(corrupt)));
await assert.rejects(main(args, hooks), /Corrupt persistent transport/);
await writeFile(checkpointPath, checkpointRaw);
await writeFile(resolve(runPath, 'PAUSE'), '');
assert.equal(await main(args, hooks), 75);
assert.equal(unseal(JSON.parse(await readFile(checkpointPath, 'utf8'))).units, 1);
await unlink(resolve(runPath, 'PAUSE'));
const guard = await lease(runPath);
try { await assert.rejects(main(args, hooks), e => e.code === 'EADDRINUSE'); }
finally { await new Promise(done => guard.close(done)); }
let resultCode = 75;
for (let i = 0; i < 6 && resultCode === 75; i++) resultCode = await main(args, hooks);
assert.equal(resultCode, 0);
const done = unseal(JSON.parse(await readFile(checkpointPath, 'utf8')));
assert.equal(done.games.length, 1); assert(done.games[0].result);
assert.equal(done.units, done.games[0].actions.length + 1);
assert(done.games[0].actions.every(action => action.transport && action.searchSampling));
for (const file of ['checkpoint.json', 'progress.json', 'summary.json']) await unlink(resolve(runPath, file));
await rmdir(runPath); await unlink(configPath); await rmdir(fixturePath);
console.log(JSON.stringify({ status: 'PASS_MOCK_TRANSPORT_AND_G5_RECOVERY', model_scores: 0, actual_workers: 0,
  limitation: 'G5 rules and fake search transport only; no actual model parity or strength.' }));
