// Bounded fixed-work equivalence only; wall time below is not a speed claim.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const EXPECTED_ASSET = '34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a';
const SOURCES = ['./MultiplayerLazyRootPriorsV1.mjs', './MultiplayerLazyRolloutV1.generated.mjs',
  './multiplayer-lazy-rollout-v1.manifest.json', './generate-multiplayer-lazy-rollout-v1.mjs',
  './MultiplayerLazyGnnArgmaxV1.mjs', './verify-multiplayer-lazy-rollout-v1.mjs',
  '../../web前端/MultiplayerRollout.js', '../../web前端/MultiplayerModel.js', '../../web前端/ResearchAI.js',
  '../../web前端/GameEngine.js', '../../web前端/MultiplayerSearch.js', '../../web前端/AIEngine.js',
  '../../web前端/AIStateProtocol.js'];
const sources = async () => Object.fromEntries(await Promise.all(SOURCES.map(async path =>
  [path, sha(await readFile(new URL(path, import.meta.url)))])));
const key = point => point === null ? 'PASS' : point.join(',');
const coordinate = (a, b) => a.point === null ? (b.point === null ? 0 : 1) : b.point === null ? -1
  : a.point[1] - b.point[1] || a.point[0] - b.point[0];
const basePolicy = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };

async function verify() {
  const [{ GameEngine }, { restoreState }, { serializeEngineState, deserializeEngineEdges },
    { createMultiplayerModel }, { isolatedSearchEngine, potentialMoves }, { MultiplayerRolloutAI: Original },
    { MultiplayerRolloutAI: Candidate }, { prepareLazyMultiplayerRootPriors }] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'), import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/MultiplayerModel.js'), import('../../web前端/MultiplayerSearch.js'),
    import('../../web前端/MultiplayerRollout.js'), import('./MultiplayerLazyRolloutV1.generated.mjs'),
    import('./MultiplayerLazyRootPriorsV1.mjs')]);
  const { pinnedInputs } = workerData;
  const probesBytes = await readFile(pinnedInputs.probesPath), fixturesBytes = await readFile(pinnedInputs.fixturesPath);
  const data = JSON.parse(probesBytes), fixtures = JSON.parse(fixturesBytes), asset = await readFile(pinnedInputs.assetPath);
  assert.deepEqual({ probes: sha(probesBytes), fixtures: sha(fixturesBytes), asset: sha(asset) }, pinnedInputs.hashes);
  assert.equal(sha(asset), EXPECTED_ASSET); assert.equal(data.spec.asset_sha256, EXPECTED_ASSET);
  assert.deepEqual(await sources(), workerData.sourceHashes);
  const model = createMultiplayerModel(data.spec, asset.buffer.slice(asset.byteOffset, asset.byteOffset + asset.byteLength));
  const record = (name, details = {}) => parentPort.postMessage({ kind: 'CASE', row: { name, pass: true, ...details } });
  const fromState = s => {
    const engine = new GameEngine({ gridSize: s.gridSize, playerCount: s.playerCount, boardShape: s.boardShape,
      startPlayer: s.startPlayer, initialPositions: s.initialPositions, rulesVersion: s.rulesVersion, deferTerritoryUpdates: true });
    engine._isReplayingBatch = true;
    restoreState(engine, { grid: new Map(s.gridEntries), edges: deserializeEngineEdges(s, engine.activePlayers),
      historyHashes: new Set(s.historyHashes), consecutiveSkips: s.consecutiveSkips,
      resignedPlayers: new Set(s.resignedPlayers ?? []), currentPlayer: s.currentPlayer, gameOver: s.gameOver,
      turnCount: s.turnCount, positionRevision: s.positionRevision ?? 0, cachedTerritories: engine.cachedTerritories });
    return engine;
  };
  const state = engine => JSON.stringify(serializeEngineState(engine));
  const snapshot = engine => ({ state: state(engine), refs: Object.entries(engine) });
  const unchanged = (engine, before) => {
    assert.equal(state(engine), before.state); assert.deepEqual(Object.keys(engine), before.refs.map(([name]) => name));
    for (const [name, value] of before.refs) assert.equal(engine[name], value);
  };
  const meaningful = stats => Object.fromEntries(Object.entries(stats).filter(([name]) =>
    !['elapsedMs', 'rootPreparationMs', 'fallbackMs'].includes(name)));
  const setup = (source, actualModel = model) => {
    const expected = actualModel.evaluate(isolatedSearchEngine(source));
    const selected = [...expected.priors].sort((a, b) => b.prior - a.prior || coordinate(a, b))[0];
    const fallbackMove = selected ? { type: 'move', point: [...selected.point], score: selected.prior, prior: selected.prior, visits: 1 }
      : { type: 'pass', point: null, score: 0, visits: 1 };
    const prepared = prepareLazyMultiplayerRootPriors(actualModel, source), rootPriors = new Map(expected.priors.map(row => [key(row.point), row.prior]));
    assert.deepEqual(prepared.move.point, fallbackMove.point);
    let captured, calls = 0;
    const rootPriorResolver = context => {
      calls++;
      const resolved = prepared.rootPriorResolver(context);
      assert.deepEqual([...resolved.rootPriors], [...rootPriors], 'Original sum order and every Float64 prior');
      assert.deepEqual(resolved.fallback, [fallbackMove]);
      captured = { roots: context.roots, expectedOrder: [...context.roots].sort((a, b) =>
        (rootPriors.get(key(b.point)) ?? 0) - (rootPriors.get(key(a.point)) ?? 0)
        || b.baseScore - a.baseScore || coordinate(a, b)).map(row => key(row.point)) };
      return resolved;
    };
    return { expected, fallbackMove, prepared, rootPriors, rootPriorResolver,
      checkResolved() { assert.equal(calls, 1); assert.deepEqual(captured.roots.map(row => key(row.point)), captured.expectedOrder); },
      get calls() { return calls; } };
  };
  const run = (name, source, options, actualModel = model) => {
    const before = snapshot(source), s = setup(source, actualModel);
    const common = { basePolicy, responsePolicies: [basePolicy], timeMs: Infinity,
      fallbackKind: s.expected.priors.length ? 'gnn-placement-argmax' : 'no-legal-placement-pass',
      publishCompletedComparisons: true, traceComparisons: true, ...options };
    const old = new Original({ ...common, fallbackMove: s.fallbackMove, rootPriors: s.rootPriors });
    const next = new Candidate({ ...common, fallbackMove: s.prepared.move, rootPriorResolver: s.rootPriorResolver });
    const expected = old.getTopMoves(source, source.currentPlayer, 10000), actual = next.getTopMoves(source, source.currentPlayer, 10000);
    assert.deepEqual(actual, expected, name); assert.deepEqual(meaningful(next.lastSearch), meaningful(old.lastSearch));
    s.checkResolved(); unchanged(source, before);
    if (!Number.isFinite(options.nodeBudget)) assert(next.lastSearch.completedPhases.length > 0);
    record(name, { players: source.playerCount, size: source.gridSize, turn: source.turnCount,
      roots: next.lastSearch.legalRoots, completedPhases: next.lastSearch.completedPhases.length,
      comparisons: next.lastSearch.completedRootComparisons, rootOrderAndPriorsExact: true });
  };
  for (const players of [3,4,5,6]) {
    const source = new GameEngine({ playerCount: players, gridSize: 5, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    source._isReplayingBatch = true;
    run(`p${players}-complete-phases-0-1`, source, { rolloutPlies: [0,1], nodeBudget: Infinity });
    run(`p${players}-fixed-work-12-24`, source, { rolloutPlies: [12,24], nodeBudget: 1500 });
    const before = snapshot(source), s = setup(source);
    const search = new Candidate({ basePolicy, timeMs: Infinity, nodeBudget: 1, rolloutPlies: [12],
      fallbackMove: s.prepared.move, rootPriorResolver: s.rootPriorResolver, publishCompletedComparisons: true });
    const result = search.getTopMoves(source, source.currentPlayer, 1);
    assert.equal(s.calls, 0); assert.deepEqual(result, [s.prepared.move]);
    assert.equal(result[0].scoreKind, 'policy-logit'); assert(!('prior' in result[0]));
    assert(search.lastSearch.timedOut); unchanged(source, before);
    record(`p${players}-partial-root-keeps-original-argmax-with-explicit-logit`);
  }
  for (const row of fixtures) {
    const source = fromState(row.state);
    run(`late-p${source.playerCount}-turn${source.turnCount}-complete-roots`, source,
      { rolloutPlies: [0], nodeBudget: potentialMoves(source).length });
  }
  // Synthetic rounded ties and underflow exercise exact normalization, including
  // prior ties whose final root order falls back to baseScore rather than logit.
  const fixedModel = scores => ({ spec: { synthetic: true }, evaluate(engine) {
    const legal = engine.getLegalMoves().map(move => engine._keyToIdx.get(key(move.point)));
    const maximum = Math.max(...legal.map(index => scores[index]));
    const exp = legal.map(index => Math.exp(scores[index] - maximum)), total = exp.reduce((a,b) => a+b,0);
    return { pointScores: scores, value: .125, passScore: -.25, priors: legal.map((actionIndex, i) => ({
      point: [...engine.validPositions[actionIndex]], actionIndex, prior: exp[i]/total, logit: scores[actionIndex] })) };
  } });
  for (const kind of ['rounded-tie', 'underflow']) {
    const source = new GameEngine({ playerCount: 4, gridSize: 5, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    source._isReplayingBatch = true;
    const legal = source.getLegalMoves().sort(coordinate), scores = new Float32Array(source.validPositions.length).fill(-1000);
    scores[source._keyToIdx.get(key(legal[0].point))] = 0;
    scores[source._keyToIdx.get(key(legal[1].point))] = kind === 'rounded-tie' ? 2 ** -149 : -1;
    run(`synthetic-${kind}-exact-complete-phase`, source, { rolloutPlies: [0], nodeBudget: Infinity }, fixedModel(scores));
  }
  for (const mutation of ['history', 'spec', 'evaluate']) {
    const source = new GameEngine({ playerCount: 3, gridSize: 5, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    const synthetic = fixedModel(new Float32Array(source.validPositions.length));
    const prepared = prepareLazyMultiplayerRootPriors(synthetic, source);
    if (mutation === 'history') source.historyHashes.add('synthetic-history-identity-change');
    if (mutation === 'spec') synthetic.spec.synthetic = 'changed';
    if (mutation === 'evaluate') synthetic.evaluate = synthetic.evaluate.bind(synthetic);
    const search = new Candidate({ basePolicy, timeMs: Infinity, rolloutPlies: [0], fallbackMove: prepared.move,
      rootPriorResolver: prepared.rootPriorResolver });
    assert.throws(() => search.getTopMoves(source), /state, complete history, or model identity changed/);
    record(`stale-${mutation}-rejected`);
  }
  parentPort.postMessage({ kind: 'DONE' });
}

if (!isMainThread) {
  try { await verify(); } catch (error) { parentPort.postMessage({ kind: 'FAIL', error: { message: error.message, stack: error.stack } }); }
} else {
  const args = process.argv.slice(2), option = (name, fallback) => { const at = args.indexOf(name); return at < 0 ? fallback : args[at+1]; };
  const output = resolve(option('--output', '')), maximumWallMs = Number(option('--max-ms', '60000'));
  assert(args.includes('--output') && !existsSync(output) && !existsSync(output+'.partial.json'), 'Fresh explicit report required');
  assert(Number.isInteger(maximumWallMs) && maximumWallMs >= 1000 && maximumWallMs <= 120000);
  const started = performance.now(), sourceHashes = await sources(), rows = [];
  const manifest = JSON.parse(await readFile(new URL('./multiplayer-lazy-rollout-v1.manifest.json', import.meta.url)));
  assert.equal(sourceHashes[manifest.original.path], manifest.original.sha256);
  assert.equal(sourceHashes[manifest.generated.path], manifest.generated.sha256);
  const probesPath = resolve('local_artifacts/multiplayer-20261022/training-rollout-v1/parity-probes.json');
  const fixturesPath = resolve('local_artifacts/multiplayer-20261022/latency/fixtures.json');
  const probes = await readFile(probesPath), fixtures = await readFile(fixturesPath), assetPath = resolve(JSON.parse(probes).asset_path);
  const pinnedInputs = { probesPath, fixturesPath, assetPath, hashes: { probes: sha(probes), fixtures: sha(fixtures), asset: sha(await readFile(assetPath)) } };
  const base = { schema: 'lifeline-lazy-rollout-equivalence-v1', maximumWallMs, sourceHashes, pinnedInputs, command: process.argv,
    limits: ['Fixed-work correctness experiment only; elapsed is not timing acceptance.',
      'Original lazy argmax, original Rollout, live runtime, training and admission unchanged.',
      'No pruning, strength, qualification, promotion or universal latency claim.'] };
  let writing = Promise.resolve(), completed;
  const worker = new Worker(new URL(import.meta.url), { workerData: { pinnedInputs, sourceHashes } });
  await new Promise(done => {
    let settled = false;
    const finish = async result => { if (settled) return; settled = true; clearTimeout(timer); completed = result; await worker.terminate(); done(); };
    const timer = setTimeout(() => finish({ status: 'TIMEOUT_LAZY_ROLLOUT_EQUIVALENCE' }), Math.max(1, maximumWallMs-(performance.now()-started)));
    worker.on('message', value => {
      if (value.kind === 'CASE') {
        rows.push(value.row); const bytes = JSON.stringify({ ...base, status: 'RUNNING', rows: [...rows] }, null,2)+'\n';
        writing = writing.then(() => writeFile(output+'.partial.json', bytes));
      } else if (value.kind === 'DONE') finish({ status: 'PASS_LAZY_ROLLOUT_EQUIVALENCE' });
      else if (value.kind === 'FAIL') finish({ status: 'FAIL_LAZY_ROLLOUT_EQUIVALENCE', error: value.error });
    });
    worker.on('error', error => finish({ status: 'FAIL_LAZY_ROLLOUT_EQUIVALENCE', error: { message: error.message, stack: error.stack } }));
    worker.on('exit', code => { if (!settled) finish({ status: 'FAIL_LAZY_ROLLOUT_EQUIVALENCE', error: { message: `Unexpected worker exit ${code}` } }); });
  });
  await writing;
  const sourceHashesUnchanged = JSON.stringify(await sources()) === JSON.stringify(sourceHashes);
  const inputHashesUnchanged = (await Promise.all(Object.entries({ probes: probesPath, fixtures: fixturesPath, asset: assetPath })
    .map(async ([name,path]) => sha(await readFile(path)) === pinnedInputs.hashes[name]))).every(Boolean);
  if (!sourceHashesUnchanged || !inputHashesUnchanged) completed = { status: 'FAIL_LAZY_ROLLOUT_EQUIVALENCE', error: { message: 'Frozen source/input drift' } };
  const report = { ...base, ...completed, sourceHashesUnchanged, inputHashesUnchanged, rows, checks: rows.length, elapsedMs: performance.now()-started };
  await writeFile(output, JSON.stringify(report,null,2)+'\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, checks: report.checks, elapsedMs: report.elapsedMs }));
  if (report.status !== 'PASS_LAZY_ROLLOUT_EQUIVALENCE') process.exitCode = 1;
}
