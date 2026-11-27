// Append-only supplementary PASS coverage for the frozen 29-check proof.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const proofPath = new URL('../../../docs/verification/multiplayer-20261022/lazy-rollout-v1.json', import.meta.url);
if (!isMainThread) {
  try {
    const [{ GameEngine }, { serializeEngineState }, { isolatedSearchEngine },
      { MultiplayerRolloutAI: Original }, { MultiplayerRolloutAI: Candidate }, { prepareLazyMultiplayerRootPriors }] = await Promise.all([
      import('../../web前端/GameEngine.js'), import('../../web前端/AIStateProtocol.js'), import('../../web前端/MultiplayerSearch.js'),
      import('../../web前端/MultiplayerRollout.js'), import('./MultiplayerLazyRolloutV1.generated.mjs'), import('./MultiplayerLazyRootPriorsV1.mjs')]);
    const engine = new GameEngine({ playerCount: 4, gridSize: 5, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    for (const move of engine.getLegalMoves()) {
      const native = engine._computeStateHash, own = Object.getOwnPropertyDescriptor(engine, '_computeStateHash');
      let hash;
      engine._computeStateHash = function (...args) { hash = native.apply(this, args); return hash; };
      try { assert(engine._evaluateMove(move.point).legal); }
      finally { if (own) Object.defineProperty(engine, '_computeStateHash', own); else delete engine._computeStateHash; }
      assert.equal(typeof hash, 'string'); engine.historyHashes.add(hash);
    }
    const before = JSON.stringify(serializeEngineState(engine)), refs = Object.entries(engine);
    assert.equal(engine.getLegalMoves().length, 0);
    const scores = new Float32Array(engine.validPositions.length);
    const synthetic = { spec: { synthetic: 'empty-legal-integration' }, evaluate(view) {
      assert.equal(view.getLegalMoves().length, 0);
      return { pointScores: scores, passScore: -.25, value: .125, priors: [] };
    } };
    const prepared = prepareLazyMultiplayerRootPriors(synthetic, engine);
    assert.equal(prepared.move.type, 'pass'); assert.equal(prepared.move.scoreKind, 'no-legal-placement');
    assert.equal(prepared.stats.nativeLegalProbes, engine.validPositions.length);
    const basePolicy = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
    const options = { basePolicy, timeMs: Infinity, rolloutPlies: [0], publishCompletedComparisons: true, traceComparisons: true };
    const old = new Original({ ...options, fallbackMove: { type: 'pass', point: null, score: 0, visits: 1 }, rootPriors: new Map() });
    let resolved = 0;
    const next = new Candidate({ ...options, fallbackMove: prepared.move, rootPriorResolver(context) {
      resolved++; assert.deepEqual(context.roots.map(row => row.point), [null]);
      const result = prepared.rootPriorResolver(context);
      assert.equal(result.rootPriors.size, 0); assert.deepEqual(result.fallback, [{ type: 'pass', point: null, score: 0, visits: 1 }]);
      return result;
    } });
    const expected = old.getTopMoves(engine), actual = next.getTopMoves(engine);
    assert.deepEqual(actual, expected); assert.equal(resolved, 1); assert.equal(next.lastSearch.completedPhases.length, 1);
    const meaningful = value => Object.fromEntries(Object.entries(value).filter(([name]) => !['elapsedMs','fallbackMs','rootPreparationMs'].includes(name)));
    assert.deepEqual(meaningful(next.lastSearch), meaningful(old.lastSearch));
    assert.equal(JSON.stringify(serializeEngineState(engine)), before); assert.deepEqual(Object.keys(engine), refs.map(([name]) => name));
    for (const [name, value] of refs) assert.equal(engine[name], value);
    assert(isolatedSearchEngine(engine).skipTurn().success);
    parentPort.postMessage({ status: 'PASS_LAZY_ROLLOUT_EMPTY_LEGAL_INTEGRATION', checks: 1,
      legalPlacements: 0, roots: 1, completePhases: 1, originalResultExact: true, originalWorkExact: true, sourcePreserved: true });
  } catch (error) { parentPort.postMessage({ status: 'FAIL_LAZY_ROLLOUT_EMPTY_LEGAL_INTEGRATION', error: { message: error.message, stack: error.stack } }); }
} else {
  assert(process.argv[2], 'New explicit receipt required');
  const started = performance.now(), bytes = await readFile(proofPath), proof = JSON.parse(bytes);
  assert.equal(proof.status, 'PASS_LAZY_ROLLOUT_EQUIVALENCE'); assert.equal(proof.checks, 29);
  const getHashes = async () => Object.fromEntries(await Promise.all([...Object.keys(proof.sourceHashes), './verify-multiplayer-lazy-rollout-pass-v1.mjs']
    .map(async path => [path, sha(await readFile(new URL(path, import.meta.url)))])));
  const sourceHashes = await getHashes();
  for (const [path, expected] of Object.entries(proof.sourceHashes)) assert.equal(sourceHashes[path], expected);
  const worker = new Worker(new URL(import.meta.url));
  let result;
  await new Promise(done => {
    let settled = false;
    const finish = async value => { if (settled) return; settled = true; clearTimeout(timer); result = value; await worker.terminate(); done(); };
    const timer = setTimeout(() => finish({ status: 'TIMEOUT_LAZY_ROLLOUT_EMPTY_LEGAL_INTEGRATION' }), 15000);
    worker.on('message', finish);
    worker.on('error', error => finish({ status: 'FAIL_LAZY_ROLLOUT_EMPTY_LEGAL_INTEGRATION', error: { message: error.message } }));
    worker.on('exit', code => { if (!settled) finish({ status: 'FAIL_LAZY_ROLLOUT_EMPTY_LEGAL_INTEGRATION', error: { message: `Unexpected exit ${code}` } }); });
  });
  assert.deepEqual(await getHashes(), sourceHashes); assert.equal(sha(await readFile(proofPath)), sha(bytes));
  const report = { schema: 'lifeline-lazy-rollout-pass-supplement-v1', ...result, sourceHashes,
    predecessorRef: { path: proofPath.href, sha256: sha(bytes) }, elapsedMs: performance.now()-started,
    command: process.argv, syntheticLogits: true, nativeCompleteSuperko: true,
    limits: ['One supplementary correctness case; no speed or playing-strength claim.'] };
  await writeFile(process.argv[2], JSON.stringify(report,null,2)+'\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, elapsedMs: report.elapsedMs }));
  if (report.status !== 'PASS_LAZY_ROLLOUT_EMPTY_LEGAL_INTEGRATION') process.exitCode = 1;
}
