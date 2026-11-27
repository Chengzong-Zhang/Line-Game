// Actual emitted bundle, controlled Worker and file-backed resources.
// Compatibility and legality only: this is not a browser or strength benchmark.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { saveState, restoreState } from '../AIEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { localAIWorkerRoute } from '../LocalAIWorkerFactory.js';

const [buildName, outName] = process.argv.slice(2);
assert(buildName && outName, 'Expected accepted new build directory and new receipt path');
const sha = value => createHash('sha256').update(value).digest('hex');
const buildPath = resolve(buildName, 'build-receipt.json');
const receipt = JSON.parse(await readFile(buildPath));
const { integrity, ...body } = receipt;
assert.equal(integrity, sha(JSON.stringify(body)));
assert.equal(receipt.status, 'BUILT_NOT_VERIFIED');
const refs = [receipt.output, receipt.manifestFile, receipt.config, receipt.builder, ...receipt.inputs, ...receipt.evidence];
const verifySources = async () => {
  for (const row of refs) assert.equal(sha(await readFile(row.path)), row.sha256, `Changed build source: ${row.path}`);
};
await verifySources();
const map = JSON.parse(await readFile(resolve(buildName, 'MultiplayerHardAIWorker.bundle.mjs.map')));
assert.deepEqual(map.sourcesContent.map(sha).sort(), receipt.inputs.map(row => row.transformedSha256).sort());
assert(receipt.resolutions.some(row => row.importer === 'MultiplayerHardWorkerRuntime.js'
  && row.resolved === 'MultiplayerRuntime.js' && row.external));
for (const name of ['AIWorker.js', 'MultiplayerAIWarmup.js']) {
  assert(receipt.resolutions.some(row => row.importer === name && row.resolved === 'MultiplayerHardWorkerRuntime.js' && !row.external));
}
const rules = ['territory-v2', 'territory-v3'];
const hardId = 'multiplayer-hard-v1', mediumId = 'multiplayer-medium-v1', easyId = 'multiplayer-easy-v1';
const profile = modelId => ({ strategy: 'multiplayer', modelId });
const context = (rulesVersion, playerCount, gridSize) => ({ rulesVersion, playerCount, gridSize,
  boardShape: playerCount === 3 ? 'triangle' : 'hexagon' });
const originalFetch = globalThis.fetch, originalSelf = globalThis.self;
const messages = [], listeners = [], fetches = [], contexts = [], requests = [], checks = [];
const waiting = new Map();
let nextId = 0, failAsset = null;
const event = data => ({ data, stopImmediatePropagation() {} });
function responsePromise(requestId) {
  return new Promise((resolveResult, rejectResult) => {
    const timer = setTimeout(() => { waiting.delete(requestId); rejectResult(new Error(`Request ${requestId} did not finish`)); }, 5000);
    const done = message => { clearTimeout(timer); resolveResult(message); };
    done.cancel = () => clearTimeout(timer);
    waiting.set(requestId, done);
  });
}
const engineFor = ctx => new GameEngine({ ...ctx, deferTerritoryUpdates: true });
const early = rules.map(rulesVersion => {
  const state = serializeEngineState(engineFor(context(rulesVersion, 4, 5)));
  const requestId = ++nextId;
  return { state, requestId, result: responsePromise(requestId) };
});
globalThis.fetch = async input => {
  const url = new URL(input); assert.equal(url.protocol, 'file:'); fetches.push(url.href);
  if (failAsset && decodeURIComponent(url.pathname).endsWith(failAsset)) {
    failAsset = null; throw new Error('Injected first asset failure');
  }
  return new Response(await readFile(fileURLToPath(url)), { status: 200 });
};
globalThis.self = {
  location: { href: pathToFileURL(receipt.output.path).href }, onmessage: null,
  postMessage(message) {
    messages.push(message);
    if (['RESULT', 'ERROR'].includes(message.type) && waiting.has(message.requestId)) {
      const done = waiting.get(message.requestId); waiting.delete(message.requestId); done(message);
    }
  },
  addEventListener(type, listener) {
    assert.equal(type, 'message'); assert.equal(globalThis.self.onmessage, null); listeners.push(listener);
    for (const row of early) {
      listener(event({ type: 'WARMUP', ...profile(hardId), context: row.state }));
      listener(event({ type: 'COMPUTE', ...profile(hardId), requestId: row.requestId,
        serializedState: row.state, aiPlayer: row.state.currentPlayer, topN: 0 }));
    }
  },
};
function checkReply(reply, requestId, modelId, state) {
  assert.equal(reply.type, 'RESULT', reply.message);
  assert.equal(reply.modelInfo.id, modelId);
  assert.equal(reply.rulesVersion, state.rulesVersion);
  assert.equal(reply.currentPlayer, state.currentPlayer);
  assert.equal(reply.positionRevision, state.positionRevision);
  assert.equal(reply.startupStats.formalDispatchCount, 1);
  assert.deepEqual(messages.filter(row => row.requestId === requestId).map(row => row.type), ['READY', 'RESULT']);
  if (modelId === hardId) {
    assert.equal(reply.modelInfo.implementationId, 'multiplayer-hard-cut-resilience-v1');
    assert.equal(reply.modelInfo.terminalEvaluation, `native-${state.rulesVersion}`);
    assert.equal(reply.modelInfo.strengthPreservationClaim, false);
    assert(reply.modelInfo.compatibility.includes(state.rulesVersion));
    if (reply.searchStats?.terminalEvaluation) assert.equal(reply.searchStats.terminalEvaluation, `native-${state.rulesVersion}`);
  }
}
try {
  const bundle = await import(pathToFileURL(receipt.output.path));
  assert.equal(listeners.length, 1);
  for (const row of early) {
    const reply = await row.result;
    checkReply(reply, row.requestId, hardId, row.state);
    assert.equal(reply.startupStats.queuedBeforeHandler, true); assert.deepEqual(reply.moves, []);
  }
  assert.equal(globalThis.self.onmessage, null);
  assert(!messages.some(row => row.type === 'WARMUP_FAILED'));
  checks.push('both-rules-early-warmup-and-compute-dispatched-once');

  failAsset = '/assets/research-ai/three-player-search-v4-round12.json';
  await assert.rejects(bundle.prepareHardResources(context('territory-v3', 3, 5)), /Injected/);
  await bundle.prepareHardResources(context('territory-v3', 3, 5)); assert.equal(failAsset, null);
  const general = await import('../MultiplayerRuntime.js');
  for (const rulesVersion of rules) for (const playerCount of [3, 4, 5, 6]) for (const gridSize of [5, 7, 9, 11, 15]) {
    const ctx = context(rulesVersion, playerCount, gridSize);
    assert.equal(localAIWorkerRoute(ctx, [profile(mediumId), profile(hardId)]).kind, 'native-hard-bundle');
    assert.equal(localAIWorkerRoute(ctx, [profile(mediumId)]).kind, 'ordinary');
    const [a, b] = await Promise.all([bundle.prepareHardResources(ctx), bundle.prepareHardResources(ctx)]);
    const medium = await general.createMediumRuntime(ctx);
    assert.deepEqual(a.medium.policySpec, medium.policySpec); assert.equal(a.medium.modelInfo.id, medium.modelInfo.id);
    assert.equal(b.resourcePromiseReused, true); assert.notEqual(a.medium.policySpec, b.medium.policySpec);
    const one = await bundle.loadMultiplayerRuntime(hardId, ctx), two = await bundle.loadNativeHardRuntime(ctx);
    assert.notEqual(one.ai, two.ai); assert.notEqual(one.ai.fallbackPolicy, two.ai.fallbackPolicy);
    assert.equal(one.ai.timeMs, 650); assert.deepEqual(one.ai.rolloutPlies, [12, 24]);
    assert.deepEqual(one.ai.getTopMoves({ ...ctx, gameOver: true }, 'BLACK', 5), []);
    assert.equal(one.modelInfo.terminalEvaluation, `native-${rulesVersion}`);
    assert(one.modelInfo.compatibility.includes(rulesVersion));
    contexts.push({ ...ctx, mediumPolicyId: medium.modelInfo.id, policySha256: sha(JSON.stringify(a.medium.policySpec)) });
  }
  checks.push('40-dual-rule-native-contexts-and-original-policy-lineages', 'retryable-resources-fresh-ai-and-unchanged-hard-budget');

  // All requests share the same actual installed bundle listener. Five native
  // lineages per rule, with Easy/Medium interleaved on triangle and hexagon.
  for (const rulesVersion of rules) for (const [playerCount, gridSize] of [[3, 5], [3, 11], [4, 5], [5, 5], [6, 5]]) {
    const ctx = context(rulesVersion, playerCount, gridSize);
    const ids = (playerCount === 3 && gridSize === 5) || playerCount === 6 ? [easyId, mediumId, hardId] : [hardId];
    const engine = engineFor(ctx), state = serializeEngineState(engine);
    for (const modelId of ids) {
      const requestId = ++nextId, pending = responsePromise(requestId);
      listeners[0](event({ type: 'COMPUTE', ...profile(modelId), requestId,
        serializedState: state, aiPlayer: state.currentPlayer, topN: 1 }));
      const reply = await pending; checkReply(reply, requestId, modelId, state);
      assert(reply.moves.length > 0 && reply.moves.length <= 1);
      for (const move of reply.moves) {
        const trial = engineFor(ctx); restoreState(trial, saveState(engine)); trial._isReplayingBatch = true;
        assert.equal((move.point === null ? trial.skipTurn() : trial.playMove(move.point)).success, true);
      }
      assert.deepEqual(serializeEngineState(engine), state);
      requests.push({ ...ctx, modelId, requestId, moves: reply.moves, modelInfo: reply.modelInfo,
        searchStats: reply.searchStats, startupStats: reply.startupStats });
    }
  }
  assert.equal(requests.length, 18);
  checks.push('18-nonzero-topN-requests-same-worker-mixed-difficulties-and-rule-echo', 'native-legality-and-source-state-preservation');

  // Exercise a real strategic PASS through the emitted production bundle.
  // BLACK still has a legal placement, but the complete native reply domain
  // proves that PASS preserves one more coverage point than that placement.
  const strategicPassPrefix = [[0,2], [2,2], [3,1], [1,2], [2,1], [2,0]];
  const strategicPassContext = context('territory-v3', 3, 5);
  const strategicPassEngine = engineFor(strategicPassContext);
  strategicPassEngine._isReplayingBatch = true;
  for (const point of strategicPassPrefix) assert.equal(strategicPassEngine.playMove(point).success, true);
  strategicPassEngine._isReplayingBatch = false;
  assert.equal(strategicPassEngine.currentPlayer, 'BLACK');
  assert(strategicPassEngine.getLegalMoves().length > 0);
  const strategicPassState = serializeEngineState(strategicPassEngine);
  const strategicPassRequestId = ++nextId, strategicPassPending = responsePromise(strategicPassRequestId);
  listeners[0](event({ type: 'COMPUTE', ...profile(hardId), requestId: strategicPassRequestId,
    serializedState: strategicPassState, aiPlayer: strategicPassState.currentPlayer, topN: 5 }));
  const strategicPassReply = await strategicPassPending;
  checkReply(strategicPassReply, strategicPassRequestId, hardId, strategicPassState);
  assert.equal(strategicPassReply.moves[0]?.type, 'pass');
  assert.equal(strategicPassReply.moves[0]?.point, null);
  assert.equal(strategicPassReply.searchStats?.selectedEvaluation, 'complete-next-opponent-resilience');
  assert.equal(strategicPassReply.searchStats?.tacticalSearch?.completeRootDomain, true);
  assert.equal(new Set(strategicPassReply.moves.map(move => JSON.stringify(move.point))).size,
    strategicPassReply.moves.length);
  const strategicPassTrial = engineFor(strategicPassContext);
  restoreState(strategicPassTrial, saveState(strategicPassEngine)); strategicPassTrial._isReplayingBatch = true;
  assert.equal(strategicPassTrial.skipTurn().success, true);
  const strategicPass = { requestId: strategicPassRequestId, prefix: strategicPassPrefix,
    legalPlacementsAtRoot: strategicPassEngine.getLegalMoves().length,
    selected: strategicPassReply.moves[0], returnedMoves: strategicPassReply.moves.length,
    selectedEvaluation: strategicPassReply.searchStats.selectedEvaluation,
    completeRootDomain: strategicPassReply.searchStats.tacticalSearch.completeRootDomain };
  checks.push('emitted-bundle-native-strategic-pass-with-legal-placement');
  for (const rulesVersion of rules) {
    const ctx = context(rulesVersion, 3, 5);
    await assert.rejects(bundle.loadMultiplayerRuntime('multiplayer-ultimate-v1', ctx), error => error.code === 'ULTIMATE_NOT_QUALIFIED');
    const generic = { ...ctx, boardShape: 'hexagon' };
    assert.equal(localAIWorkerRoute(generic, [profile(hardId)]).kind, 'ordinary');
    assert.equal((await bundle.loadMultiplayerRuntime(hardId, generic)).modelInfo.id, hardId);
    assert.notEqual(localAIWorkerRoute(ctx, [profile(hardId)]).identity,
      localAIWorkerRoute({ ...ctx, rulesVersion: rulesVersion === rules[0] ? rules[1] : rules[0] }, [profile(hardId)]).identity);
  }
  assert.equal(localAIWorkerRoute(context('territory-v1', 4, 5), [profile(hardId)]).kind, 'ordinary');
  checks.push('ultimate-denial-generic-route-and-rule-specific-worker-identity');
  await verifySources();
  const report = { schema: 'lifeline-hard-dual-rules-bundle-contract-v1', status: 'PASS_DUAL_RULES_BUNDLE_CONTRACT',
    buildReceipt: { path: buildPath, sha256: sha(await readFile(buildPath)), integrity }, bundleSha256: receipt.output.sha256,
    rules, checks, contexts, requests, strategicPass, earlyMessages: messages.filter(row => row.requestId <= 2), fetches,
    command: process.argv, verifierSha256: sha(await readFile(fileURLToPath(import.meta.url))),
    limits: ['Controlled Node Worker and file-backed assets; no browser latency, large-position strength, browser cancellation or universal subsecond claim.',
      'Existing V2-trained policies are reused without relabeling their training provenance. Ultimate remains unqualified.'] };
  await writeFile(resolve(outName), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, contexts: contexts.length, nonzeroRequests: requests.length }));
} finally {
  for (const done of waiting.values()) done.cancel();
  waiting.clear();
  globalThis.fetch = originalFetch;
  if (originalSelf === undefined) delete globalThis.self; else globalThis.self = originalSelf;
}
