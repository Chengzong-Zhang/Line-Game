// Bounded composition correctness. Synthetic cases cannot authorize real games.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { sha, createReader, writeNew } from '../multiplayer-conditional-io-v2.mjs';
import { runtimeFiles, loadCandidatePackage, ALGORITHM, FLAGS } from './heuristic-strength-v2.mjs';
import { deriveHeuristicCandidateRollout } from './generate-multiplayer-heuristic-candidate-rollout-v2.mjs';

const option = (name, fallback) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback;
const key = point => point === null ? 'PASS' : point.join(',');
const order = (a, b) => a.point === null ? (b.point === null ? 0 : 1) : b.point === null ? -1
  : a.point[1] - b.point[1] || a.point[0] - b.point[0];
const basePolicy = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
const EXTRA = ['./verify-multiplayer-heuristic-candidate-runtime-v2.mjs',
  './generate-multiplayer-heuristic-candidate-rollout-v2.mjs', './multiplayer-heuristic-candidate-rollout-v2.manifest.json',
  './MultiplayerLazyRolloutV1.generated.mjs', './multiplayer-lazy-rollout-v1.manifest.json',
  './heuristic-strength-v2.mjs', '../multiplayer-conditional-io-v2.mjs'];
async function sources() {
  const runtimeSourceHashes = await runtimeFiles(), sourceHashes = { ...runtimeSourceHashes };
  for (const name of EXTRA) { const path = fileURLToPath(new URL(name, import.meta.url)); sourceHashes[path] = sha(await readFile(path)); }
  return { runtimeSourceHashes, sourceHashes };
}

async function verify() {
  const [{ GameEngine }, { restoreState }, { serializeEngineState, deserializeEngineEdges },
    { createMultiplayerModel }, { isolatedSearchEngine, potentialMoves },
    { MultiplayerRolloutAI: Hard }, { MultiplayerRolloutAI: Candidate },
    { MultiplayerRolloutAI: Canonical }, { MultiplayerRolloutAI: LazyCanonical },
    { prepareLazyMultiplayerRootPriors }, { loadHeuristicCandidateRuntime, CandidateInferenceDeadlineError }] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'), import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/MultiplayerModel.js'), import('../../web前端/MultiplayerSearch.js'),
    import('../../web前端/MultiplayerHardRollout.js'), import('./MultiplayerHeuristicCandidateRolloutV2.mjs'),
    import('../../web前端/MultiplayerRollout.js'), import('./MultiplayerLazyRolloutV1.generated.mjs'),
    import('./MultiplayerLazyRootPriorsV1.mjs'), import('./MultiplayerHeuristicCandidateRuntimeV2.mjs')]);
  assert.deepEqual(await sources(), workerData.sources);
  const record = (name, details = {}) => parentPort.postMessage({ kind: 'CASE', row: { name, pass: true, ...details } });
  const sourceBytes = await readFile(new URL('../../web前端/MultiplayerHardRollout.js', import.meta.url));
  const generatedBytes = await readFile(new URL('./MultiplayerHeuristicCandidateRolloutV2.mjs', import.meta.url));
  const mapping = JSON.parse(await readFile(new URL('./multiplayer-heuristic-candidate-rollout-v2.manifest.json', import.meta.url)));
  assert.equal(deriveHeuristicCandidateRollout(sourceBytes), generatedBytes.toString());
  assert.equal(mapping.original.sha256, sha(sourceBytes)); assert.equal(mapping.generated.sha256, sha(generatedBytes));
  record('derived-hard-rollout-only-import-and-complete-root-resolver-hook');
  const fresh = players => { const e = new GameEngine({ playerCount: players, gridSize: 5, rulesVersion: 'territory-v2', deferTerritoryUpdates: true }); e._isReplayingBatch = true; return e; };
  const fromState = s => {
    const e = new GameEngine({ gridSize: s.gridSize, playerCount: s.playerCount, boardShape: s.boardShape,
      startPlayer: s.startPlayer, initialPositions: s.initialPositions, rulesVersion: s.rulesVersion, deferTerritoryUpdates: true });
    e._isReplayingBatch = true;
    restoreState(e, { grid: new Map(s.gridEntries), edges: deserializeEngineEdges(s, e.activePlayers),
      historyHashes: new Set(s.historyHashes), consecutiveSkips: s.consecutiveSkips, resignedPlayers: new Set(s.resignedPlayers ?? []),
      currentPlayer: s.currentPlayer, gameOver: s.gameOver, turnCount: s.turnCount, positionRevision: s.positionRevision ?? 0,
      cachedTerritories: e.cachedTerritories }); return e;
  };
  const state = e => JSON.stringify(serializeEngineState(e));
  const snapshot = e => ({ state: state(e), refs: Object.entries(e) });
  const unchanged = (e, before) => {
    assert.equal(state(e), before.state); assert.deepEqual(Object.keys(e), before.refs.map(([name]) => name));
    for (const [name, value] of before.refs) assert.equal(e[name], value, `Source reference ${name}`);
  };
  const meaningful = stats => Object.fromEntries(Object.entries(stats).filter(([name]) => !['elapsedMs','rootPreparationMs','fallbackMs'].includes(name)));
  const synthetic = scores => ({ spec: { synthetic: true }, evaluate(engine) {
    const legal = engine.getLegalMoves().map(move => engine._keyToIdx.get(key(move.point)));
    const maximum = Math.max(...legal.map(i => scores[i]));
    const exp = legal.map(i => Math.exp(scores[i] - maximum)), total = exp.reduce((a,b) => a+b,0);
    return { pointScores: scores, value: .125, passScore: -.25, priors: legal.map((actionIndex, i) => ({
      point: [...engine.validPositions[actionIndex]], actionIndex, prior: exp[i]/total, logit: scores[actionIndex] })) };
  } });
  let model = null;
  if (!workerData.fixture) {
    const pkg = await loadCandidatePackage(workerData.candidateDirectory); assert.deepEqual(pkg, workerData.candidate);
    const manifest = await createReader().readPath(pkg.packageFiles['candidate/manifest.json']), spec = manifest.models[0];
    const bytes = await readFile(pkg.packageFiles[`candidate/${spec.asset}`]);
    model = createMultiplayerModel(spec, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    record('real-numerically-verified-candidate-package-and-source-identity');
  }
  const actualModel = source => model ?? synthetic(Float32Array.from(source.validPositions, (_, index) => index / 10));
  const setup = (source, selectedModel) => {
    const expected = selectedModel.evaluate(isolatedSearchEngine(source));
    const best = [...expected.priors].sort((a,b) => b.prior-a.prior || order(a,b))[0];
    const fallbackMove = best ? { type: 'move', point: [...best.point], score: best.prior, prior: best.prior, visits: 1 }
      : { type: 'pass', point: null, score: 0, visits: 1 };
    const prepared = prepareLazyMultiplayerRootPriors(selectedModel, source);
    assert.deepEqual(prepared.pointScores, expected.pointScores); assert.equal(prepared.value, expected.value); assert.equal(prepared.passScore, expected.passScore);
    assert.deepEqual(prepared.move.point, fallbackMove.point); assert.equal(prepared.distribution, 'not-returned');
    const rootPriors = new Map(expected.priors.map(row => [key(row.point), row.prior]));
    let calls = 0, captured;
    return { expected, fallbackMove, prepared, rootPriors, get calls() { return calls; },
      resolver(context) {
        calls++; const resolved = prepared.rootPriorResolver(context);
        assert.deepEqual([...resolved.rootPriors], [...rootPriors]); assert.deepEqual(resolved.fallback, [fallbackMove]);
        captured = { roots: context.roots, order: [...context.roots].sort((a,b) => (rootPriors.get(key(b.point)) ?? 0)
          - (rootPriors.get(key(a.point)) ?? 0) || b.baseScore-a.baseScore || order(a,b)).map(row => key(row.point)) };
        return resolved;
      }, resolved() { assert.equal(calls, 1); assert.deepEqual(captured.roots.map(row => key(row.point)), captured.order); } };
  };
  const compare = (name, source, options, selectedModel = actualModel(source), canonical = false) => {
    const before = snapshot(source), s = setup(source, selectedModel);
    const common = { basePolicy, responsePolicies: [basePolicy], timeMs: Infinity, publishCompletedComparisons: true,
      traceComparisons: true, fallbackKind: s.expected.priors.length ? 'gnn-placement-argmax' : 'no-legal-placement-pass', ...options };
    const original = new (canonical ? Canonical : Hard)({ ...common, fallbackMove: s.fallbackMove, rootPriors: s.rootPriors });
    const lazy = new (canonical ? LazyCanonical : Candidate)({ ...common, fallbackMove: s.prepared.move, rootPriorResolver: s.resolver });
    assert.deepEqual(lazy.getTopMoves(source, source.currentPlayer, 10000), original.getTopMoves(source, source.currentPlayer, 10000));
    assert.deepEqual(meaningful(lazy.lastSearch), meaningful(original.lastSearch)); s.resolved(); unchanged(source, before);
    if (!Number.isFinite(options.nodeBudget)) assert(lazy.lastSearch.completedPhases.length > 0);
    record(name, { players: source.playerCount, size: source.gridSize, turn: source.turnCount,
      canonicalControl: canonical, roots: lazy.lastSearch.legalRoots, comparisons: lazy.lastSearch.completedRootComparisons,
      completedPhases: lazy.lastSearch.completedPhases.length, fullPriorAndWorkExact: true });
    return lazy.lastSearch;
  };
  for (const players of [3,4,5,6]) {
    const source = fresh(players);
    compare(`p${players}-heuristic-complete-0-1`, source, { rolloutPlies: [0,1], nodeBudget: Infinity });
    compare(`p${players}-heuristic-fixed-work-12-24-36`, source, { rolloutPlies: [12,24,36], nodeBudget: 1500 });
    compare(`p${players}-same-weight-canonical-lazy-fixed-work-control`, source, { rolloutPlies: [12,24,36], nodeBudget: 1500 }, actualModel(source), true);
    const before = snapshot(source), s = setup(source, actualModel(source));
    const lazy = new Candidate({ basePolicy, timeMs: Infinity, nodeBudget: 1, rolloutPlies: [12,24,36],
      fallbackMove: s.prepared.move, rootPriorResolver: s.resolver, publishCompletedComparisons: true });
    assert.deepEqual(lazy.getTopMoves(source, source.currentPlayer, 1), [s.prepared.move]); assert.equal(s.calls, 0);
    assert.equal(lazy.lastSearch.selectedEvaluation, 'fallback-only'); assert.equal(s.prepared.move.scoreKind, 'policy-logit');
    assert(!Object.hasOwn(s.prepared.move, 'prior')); unchanged(source, before);
    record(`p${players}-partial-root-retains-exact-logit-fallback-without-fake-priors`);
  }
  const fixtureBytes = await readFile(workerData.fixturesPath); assert.equal(sha(fixtureBytes), workerData.fixtureSha256);
  const fixtureDocument = JSON.parse(fixtureBytes);
  if (!workerData.fixture) assert.equal(fixtureDocument.spec.asset_sha256, workerData.candidate.candidateIdentity.assetSha256);
  for (const row of Array.isArray(fixtureDocument) ? fixtureDocument : fixtureDocument.probes) {
    const source = fromState(row.state);
    compare(`late-p${source.playerCount}-turn${source.turnCount}-complete-native-roots`, source,
      { rolloutPlies: [0], nodeBudget: Math.max(1, potentialMoves(source).length) });
  }
  for (const kind of ['rounded-tie','underflow']) {
    const source = fresh(4), legal = source.getLegalMoves().sort(order), scores = new Float32Array(source.validPositions.length).fill(-1000);
    scores[source._keyToIdx.get(key(legal[0].point))] = 0;
    scores[source._keyToIdx.get(key(legal[1].point))] = kind === 'rounded-tie' ? 2 ** -149 : -1;
    compare(`synthetic-${kind}-complete-prior-and-heuristic-equivalence`, source, { rolloutPlies: [0], nodeBudget: Infinity }, synthetic(scores));
  }
  for (const mutation of ['history','spec','evaluate']) {
    const source = fresh(3), m = synthetic(new Float32Array(source.validPositions.length));
    const p = prepareLazyMultiplayerRootPriors(m, source);
    if (mutation === 'history') source.historyHashes.add('synthetic-history-identity-change');
    if (mutation === 'spec') m.spec.synthetic = 'changed';
    if (mutation === 'evaluate') m.evaluate = m.evaluate.bind(m);
    const lazy = new Candidate({ basePolicy, timeMs: Infinity, rolloutPlies: [0], fallbackMove: p.move, rootPriorResolver: p.rootPriorResolver });
    assert.throws(() => lazy.getTopMoves(source), /state, complete history, or model identity changed/);
    record(`stale-${mutation}-resolver-rejected`);
  }
  {
    const source = fresh(3);
    for (let count = 0; count < source.playerCount - 1; count++) assert(source.skipTurn().success);
    assert(!source.gameOver);
    const stats = compare('natural-terminal-pass-retains-native-area-and-heuristic-nonterminal-leaves', source,
      { rolloutPlies: [0], nodeBudget: Infinity });
    assert(stats.terminalLeaves > 0 && stats.heuristicLeaves > 0);
    assert.equal(stats.nonterminalEvaluation, 'multiplayer-heuristic-value-v2'); assert.equal(stats.terminalEvaluation, 'native-territory-v2');
  }
  {
    const source = fresh(4);
    for (const move of source.getLegalMoves()) {
      const native = source._computeStateHash, descriptor = Object.getOwnPropertyDescriptor(source, '_computeStateHash'); let hash;
      source._computeStateHash = function (...args) { hash = native.apply(this,args); return hash; };
      try { assert(source._evaluateMove(move.point).legal); }
      finally { if (descriptor) Object.defineProperty(source, '_computeStateHash', descriptor); else delete source._computeStateHash; }
      assert.equal(typeof hash, 'string'); source.historyHashes.add(hash);
    }
    assert.equal(source.getLegalMoves().length, 0);
    compare('native-complete-superko-no-placement-pass', source, { rolloutPlies: [0], nodeBudget: Infinity }, actualModel(source));
  }
  if (!workerData.fixture) {
    globalThis.fetch = async input => {
      const url = new URL(input); url.search = ''; assert.equal(url.protocol, 'file:'); const path = fileURLToPath(url);
      assert(path.replaceAll('\\','/').includes('/assets/research-ai/') && workerData.sources.runtimeSourceHashes[path], 'Unexpected model fetch');
      const bytes = await readFile(path); assert.equal(sha(bytes), workerData.sources.runtimeSourceHashes[path]); return new Response(bytes, { status: 200 });
    };
    const identity = workerData.candidate.candidateIdentity, options = { model, candidateIdentity: identity,
      experimentIdentity: workerData.experimentIdentity, variant: 'heuristic' };
    for (const players of [3,4,5,6]) {
      const source = fresh(players), before = snapshot(source), runtime = await loadHeuristicCandidateRuntime(source, options);
      assert.deepEqual(runtime.modelInfo.candidateIdentity, identity); assert.deepEqual(runtime.modelInfo.sourceModelSpec, model.spec);
      assert.equal(runtime.modelInfo.admission.code, 'ISOLATED_RESEARCH_CANDIDATE_ONLY');
      assert.equal(runtime.modelInfo.admission.persistAsProductChoice, false);
      const result = runtime.ai.getTopMoves(source, source.currentPlayer, 1); assert.equal(result.length, 1);
      assert(result[0].point === null || isolatedSearchEngine(source)._evaluateMove(result[0].point).legal);
      assert.equal(runtime.ai.lastSearch.algorithm, ALGORITHM); assert.equal(runtime.ai.lastSearch.commonBudgetMs, 650);
      assert.equal(runtime.ai.lastSearch.exactFallbackCompleted, true); unchanged(source, before);
      record(`real-runtime-p${players}-legal-shared-budget-and-source-preservation`, { elapsedMs: runtime.ai.lastSearch.elapsedMs,
        comparisons: runtime.ai.lastSearch.completedRootComparisons, selectedEvaluation: runtime.ai.lastSearch.selectedEvaluation });
      assert.throws(() => runtime.ai.getTopMoves(fresh(players === 6 ? 3 : players + 1)), /board or acting player changed/);
    }
    for (const name of Object.keys(FLAGS)) {
      await assert.rejects(loadHeuristicCandidateRuntime(fresh(3), { ...options, candidateIdentity: { ...identity, [name]: !FLAGS[name] } }), /candidate flag/);
      record(`runtime-rejects-changed-${name}`);
    }
    await assert.rejects(loadHeuristicCandidateRuntime(fresh(3), { ...options, variant: 'canonical' }), /explicit heuristic/);
    await assert.rejects(loadHeuristicCandidateRuntime(fresh(3), { ...options, experimentIdentity: 'fixture' }), /experiment identity/);
    await assert.rejects(loadHeuristicCandidateRuntime(fresh(3), { ...options, candidateIdentity: { ...identity, selectedStep: identity.selectedStep + 1 } }), /training or asset/);
    record('runtime-rejects-unbound-variant-experiment-and-training-step');
    {
      const source = fresh(3), m = { ...model, spec: structuredClone(model.spec) };
      const runtime = await loadHeuristicCandidateRuntime(source, { ...options, model: m });
      m.spec.training.updates++;
      assert.throws(() => runtime.ai.getTopMoves(source), /model identity changed/);
      m.spec.training.updates--; m.evaluate = m.evaluate.bind(m);
      assert.throws(() => runtime.ai.getTopMoves(source), /model identity changed/);
      record('runtime-rejects-post-bind-spec-and-evaluator-drift');
    }
    {
      // Deterministic clock injection crosses the original deadline during the
      // real evaluator. No sleep, approximate inference, or fake numerics proof.
      const source = fresh(3), before = snapshot(source); let now = 0;
      const m = { ...model, evaluate(view) { const result = model.evaluate(view); now = 651; return result; } };
      const runtime = await loadHeuristicCandidateRuntime(source, { ...options, model: m });
      const descriptor = Object.getOwnPropertyDescriptor(performance, 'now');
      Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
      try {
        assert.throws(() => runtime.ai.getTopMoves(source), error => error instanceof CandidateInferenceDeadlineError && error.code === 'CANDIDATE_INFERENCE_DEADLINE');
        assert.equal(runtime.ai.lastSearch.exactFallbackCompleted, false); assert.equal(runtime.ai.lastSearch.selectedEvaluation, 'none');
      } finally { if (descriptor) Object.defineProperty(performance, 'now', descriptor); else delete performance.now; }
      unchanged(source, before); record('real-inference-deadline-fails-closed-without-pass-or-extra-budget');
    }
    {
      // Measure only the helper's clock checkpoints, then advance the injected
      // clock immediately after its exact fallback has completed. This tests
      // the integration boundary without adding a test hook to the runtime.
      const source = fresh(3), before = snapshot(source); let helperReads = 0;
      const prepared = prepareLazyMultiplayerRootPriors(model, source, { check() { helperReads++; } });
      const runtime = await loadHeuristicCandidateRuntime(source, options);
      const descriptor = Object.getOwnPropertyDescriptor(performance, 'now'); let reads = 0;
      Object.defineProperty(performance, 'now', { configurable: true, value: () => ++reads > helperReads + 2 ? 651 : 0 });
      try {
        const result = runtime.ai.getTopMoves(source, source.currentPlayer, 1);
        assert.deepEqual(result, [prepared.move]); assert.equal(runtime.ai.lastSearch.exactFallbackCompleted, true);
        assert.equal(runtime.ai.lastSearch.selectedEvaluation, 'fallback-only'); assert.equal(runtime.ai.lastSearch.timedOut, true);
        assert.equal(runtime.ai.lastSearch.legalRoots, 0); assert.equal(runtime.ai.lastSearch.completedRootComparisons, 0);
        assert.equal(runtime.ai.lastSearch.elapsedMs, 651);
      } finally { if (descriptor) Object.defineProperty(performance, 'now', descriptor); else delete performance.now; }
      unchanged(source, before); record('real-exact-argmax-before-deadline-root-expiry-retains-identical-legal-fallback');
    }
  }
  parentPort.postMessage({ kind: 'DONE' });
}

if (!isMainThread) {
  try { await verify(); } catch (error) { parentPort.postMessage({ kind: 'FAIL', error: { message: error.message, stack: error.stack } }); }
} else {
  const started = performance.now(), output = resolve(option('--output', '')), fixture = process.argv.includes('--fixture');
  const candidateDirectory = option('--candidate-output'), maxMs = Number(option('--max-ms', '120000'));
  assert(process.argv.includes('--output') && !existsSync(output) && !existsSync(output + '.partial.json'), 'Fresh explicit output required');
  assert(fixture !== Boolean(candidateDirectory), 'Choose synthetic --fixture or real --candidate-output');
  assert(Number.isInteger(maxMs) && maxMs >= 1000 && maxMs <= 120000, 'Bounded execution requires 1000..120000 ms');
  const candidate = fixture ? null : await loadCandidatePackage(candidateDirectory);
  const pinned = await sources(), fixturesPath = resolve(option('--fixtures', fixture
    ? 'local_artifacts/multiplayer-20261022/latency/fixtures.json' : resolve(candidateDirectory, 'parity-probes.json')));
  const fixtureSha256 = sha(await readFile(fixturesPath));
  const experimentIdentity = sha(JSON.stringify({ sourceHashes: pinned.sourceHashes, candidateIdentity: candidate?.candidateIdentity ?? null, fixtureSha256 }));
  const base = { schema: 'lifeline-heuristic-candidate-runtime-verification-v2', fixture, ...FLAGS,
    candidateIdentity: candidate?.candidateIdentity ?? null, algorithmVersion: ALGORITHM, runtimeSourceHashes: pinned.runtimeSourceHashes,
    sourceHashes: pinned.sourceHashes, candidateFiles: candidate?.files ?? {}, fixturesPath, fixtureSha256, experimentIdentity,
    nodeVersion: process.version, command: process.argv, maximumWallMs: maxMs,
    limits: ['Composition correctness and fixed-work equivalence only; elapsed is not a universal latency claim.',
      'Heuristic leaves are a new algorithm. Canonical-lazy is only a same-weight fixed-work control, not another arena.',
      'No pruning, strength, teacher qualification, product promotion or admission claim.',
      'Synthetic cases never satisfy the numerically verified candidate arena gate.'] };
  const rows = []; let writing = Promise.resolve(), completed;
  const worker = new Worker(new URL(import.meta.url), { workerData: { fixture, candidateDirectory, candidate,
    sources: pinned, fixturesPath, fixtureSha256, experimentIdentity } });
  await new Promise(done => {
    let settled = false;
    const finish = async result => { if (settled) return; settled = true; clearTimeout(timer); completed = result; await worker.terminate(); done(); };
    const timer = setTimeout(() => finish({ status: 'TIMEOUT_HEURISTIC_CANDIDATE_RUNTIME_V2' }), Math.max(1,maxMs-(performance.now()-started)));
    worker.on('message', message => {
      if (message.kind === 'CASE') {
        rows.push(message.row); const partial = JSON.stringify({ ...base, status: 'RUNNING', rows: [...rows] }, null, 2) + '\n';
        writing = writing.then(() => writeFile(output + '.partial.json', partial));
      } else if (message.kind === 'DONE') finish({ status: 'PASS_HEURISTIC_CANDIDATE_RUNTIME_V2' });
      else if (message.kind === 'FAIL') finish({ status: 'FAIL_HEURISTIC_CANDIDATE_RUNTIME_V2', error: message.error });
    });
    worker.on('error', error => finish({ status: 'FAIL_HEURISTIC_CANDIDATE_RUNTIME_V2', error: { message: error.message, stack: error.stack } }));
    worker.on('exit', code => { if (!settled) finish({ status: 'FAIL_HEURISTIC_CANDIDATE_RUNTIME_V2', error: { message: `Unexpected worker exit ${code}` } }); });
  });
  await writing;
  const sourceHashesUnchanged = JSON.stringify(await sources()) === JSON.stringify(pinned);
  const inputHashesUnchanged = sha(await readFile(fixturesPath)) === fixtureSha256
    && (await Promise.all(Object.entries(candidate?.files ?? {}).map(async ([path, hash]) => sha(await readFile(path)) === hash))).every(Boolean);
  if (!sourceHashesUnchanged || !inputHashesUnchanged) completed = { status: 'FAIL_HEURISTIC_CANDIDATE_RUNTIME_V2', error: { message: 'Source or input drift' } };
  const elapsedMs = performance.now() - started;
  if (elapsedMs > maxMs && completed.status === 'PASS_HEURISTIC_CANDIDATE_RUNTIME_V2')
    completed = { status: 'TIMEOUT_HEURISTIC_CANDIDATE_RUNTIME_V2', error: { message: 'Verification exceeded its original outer budget' } };
  const report = { ...base, ...completed, sourceHashesUnchanged, inputHashesUnchanged, rows, checks: rows.length, elapsedMs };
  await writeNew(output, report);
  console.log(JSON.stringify({ status: report.status, fixture, checks: report.checks, elapsedMs: report.elapsedMs }));
  if (report.status !== 'PASS_HEURISTIC_CANDIDATE_RUNTIME_V2') process.exitCode = 1;
}
