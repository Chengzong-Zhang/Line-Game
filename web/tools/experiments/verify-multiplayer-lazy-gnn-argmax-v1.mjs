// Bounded correctness experiment. No training, live runtime, or strength claim.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const EXPECTED_ASSET = '34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a';
const SOURCES = ['./MultiplayerLazyGnnArgmaxV1.mjs', './verify-multiplayer-lazy-gnn-argmax-v1.mjs',
  '../../web前端/MultiplayerModel.js', '../../web前端/ResearchAI.js', '../../web前端/GameEngine.js',
  '../../web前端/MultiplayerSearch.js', '../../web前端/AIEngine.js', '../../web前端/AIStateProtocol.js'];
const sourceHashes = async () => Object.fromEntries(await Promise.all(SOURCES.map(async path =>
  [path, sha(await readFile(new URL(path, import.meta.url)))])));

async function verify() {
  const [{ GameEngine }, { restoreState }, { serializeEngineState, deserializeEngineEdges },
    { createMultiplayerModel, encodeMultiplayerPosition }, { isolatedSearchEngine }, lazy] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'), import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/MultiplayerModel.js'), import('../../web前端/MultiplayerSearch.js'), import('./MultiplayerLazyGnnArgmaxV1.mjs')
  ]);
  const { probesPath, fixturesPath, scope, pinnedInputs } = workerData;
  const probesBytes = await readFile(probesPath), fixturesBytes = await readFile(fixturesPath);
  const data = JSON.parse(probesBytes), fixtures = JSON.parse(fixturesBytes);
  assert.equal(sha(probesBytes), pinnedInputs.hashes.probes); assert.equal(sha(fixturesBytes), pinnedInputs.hashes.fixtures);
  assert.equal(resolve(data.asset_path), pinnedInputs.assetPath);
  const asset = await readFile(data.asset_path);
  assert.equal(sha(asset), pinnedInputs.hashes.asset);
  assert.equal(sha(asset), EXPECTED_ASSET); assert.equal(data.spec.asset_sha256, EXPECTED_ASSET);
  assert.equal(data.probes.length, 88);
  const model = createMultiplayerModel(data.spec, asset.buffer.slice(asset.byteOffset, asset.byteOffset + asset.byteLength));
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
  const create = players => {
    const engine = new GameEngine({ gridSize: 5, playerCount: players, rulesVersion: 'territory-v2',
      boardShape: players === 3 ? 'triangle' : 'hexagon', deferTerritoryUpdates: true });
    engine._isReplayingBatch = true; return engine;
  };
  const order = (a, b) => a.point[1] - b.point[1] || a.point[0] - b.point[0];
  const best = output => [...output.priors].sort((a, b) => b.prior - a.prior || order(a, b))[0] ?? null;
  const snapshot = engine => JSON.stringify(serializeEngineState(engine));
  const floatBits = values => new Uint32Array(values.buffer, values.byteOffset, values.length);
  const record = (name, details = {}) => parentPort.postMessage({ kind: 'CASE', row: { name, pass: true, ...details } });
  const assertSource = (engine, before, refs) => {
    assert.equal(snapshot(engine), before, 'All rule-state fields, including history, must be preserved');
    assert.deepEqual(Object.keys(engine), refs.map(([name]) => name));
    for (const [name, value] of refs) assert.equal(engine[name], value, `Caller reference ${name}`);
  };
  const verifyCase = (name, actualModel, engine, extra = {}) => {
    const before = snapshot(engine), refs = Object.entries(engine);
    const expected = actualModel.evaluate(isolatedSearchEngine(engine)), expectedBest = best(expected), maskSizes = [];
    const tracked = { evaluate(source) {
      const view = Object.create(source);
      Object.defineProperty(view, 'getLegalMoves', { value(...args) {
        const moves = source.getLegalMoves(...args); maskSizes.push(moves.length); return moves;
      } });
      return actualModel.evaluate(view);
    } };
    const result = lazy.selectLazyMultiplayerArgmax(tracked, engine);
    assert.deepEqual(result.move.point, expectedBest?.point ?? null, `${name}: original prior argmax`);
    assert.deepEqual(floatBits(result.pointScores), floatBits(expected.pointScores), `${name}: every Float32 logit bit`);
    assert(Object.is(result.value, expected.value)); assert(Object.is(result.passScore, expected.passScore));
    assert.equal(result.distribution, 'not-returned'); assert(!('priors' in result)); assert(!('prior' in result.move));
    assert.equal(result.move.scoreKind, expectedBest ? 'policy-logit' : 'no-legal-placement');
    if (expectedBest) assert(Object.is(result.move.score, expectedBest.logit));
    assert.deepEqual(maskSizes, result.stats.ambiguousLogitFallback ? [0, expected.priors.length] : [0]);
    assert.equal(result.stats.originalFullEvaluations, Number(result.stats.ambiguousLogitFallback));
    assertSource(engine, before, refs);
    for (const [field, value] of Object.entries(extra)) assert.equal(result.stats[field], value, field);
    record(name, { players: engine.playerCount, size: engine.gridSize, turn: engine.turnCount,
      legalPlacements: expected.priors.length, ...result.stats });
    return { result, expected };
  };
  const selected = scope === 'all' ? data.probes : [3, 4, 5, 6].flatMap(players => [5, 15].map(size =>
    data.probes.find(row => row.state.playerCount === players && row.state.gridSize === size)));
  assert(selected.every(Boolean));
  for (const probe of selected) {
    const engine = fromState(probe.state), view = Object.create(engine);
    view.getLegalMoves = () => [];
    const encoded = encodeMultiplayerPosition(view);
    assert.equal(encoded.legal.length, 0); assert.equal(encoded.features.length, probe.features.length);
    assert(encoded.features.every((value, index) => Math.abs(value - probe.features[index]) < 1e-6));
    verifyCase(`real-${probe.id}`, model, engine);
  }
  const large = fixtures.filter(row => scope === 'all' || row.state.turnCount === 128);
  assert.equal(large.length, scope === 'all' ? 12 : 4);
  for (const row of large) verifyCase(`late-p${row.state.playerCount}-turn${row.state.turnCount}`, model, fromState(row.state));

  // Synthetic logits isolate floating-point/legality edge cases; they are never
  // described as trained weights or used for timing/strength measurements.
  const fixedModel = scores => ({ evaluate(engine) {
    const legal = engine.getLegalMoves().map(move => engine._keyToIdx.get(move.point.join(',')));
    const maximum = Math.max(...legal.map(index => scores[index]));
    const exp = legal.map(index => Math.exp(scores[index] - maximum)), total = exp.reduce((a, b) => a + b, 0);
    return { pointScores: scores, value: .125, passScore: -.25,
      priors: legal.map((actionIndex, i) => ({ point: [...engine.validPositions[actionIndex]], actionIndex,
        logit: scores[actionIndex], prior: exp[i] / total })) };
  } });
  const sealMove = (engine, point) => {
    const saved = engine._computeStateHash, own = Object.getOwnPropertyDescriptor(engine, '_computeStateHash');
    let observed;
    engine._computeStateHash = function (...args) { observed = saved.apply(this, args); return observed; };
    try { assert(engine._evaluateMove(point).legal); }
    finally { if (own) Object.defineProperty(engine, '_computeStateHash', own); else delete engine._computeStateHash; }
    assert.equal(typeof observed, 'string'); engine.historyHashes.add(observed);
  };
  for (const players of [3, 4, 5, 6]) {
    const engine = create(players), legal = engine.getLegalMoves().sort(order);
    assert(legal.length >= 2);
    const index = point => engine._keyToIdx.get(point.join(','));
    const uniform = new Float32Array(engine.validPositions.length);
    verifyCase(`p${players}-equal-logits-coordinate-tie`, fixedModel(uniform), engine, { ambiguousLogitFallback: false });
    const near = new Float32Array(engine.validPositions.length).fill(-10);
    near[index(legal[0].point)] = 0; near[index(legal[1].point)] = 2 ** -149;
    const close = verifyCase(`p${players}-distinct-float32-rounded-prior-tie`, fixedModel(near), engine, { ambiguousLogitFallback: true });
    assert.deepEqual(close.result.move.point, legal[0].point);
    const separated = new Float32Array(engine.validPositions.length).fill(-1000);
    separated[index(legal[0].point)] = 10; separated[index(legal[1].point)] = 0;
    sealMove(engine, legal[0].point);
    const rejected = verifyCase(`p${players}-highest-logit-superko-rejected`, fixedModel(separated), engine,
      { ambiguousLogitFallback: false, superkoRejected: 1 });
    assert.deepEqual(rejected.result.move.point, legal[1].point);
    for (const move of engine.getLegalMoves()) sealMove(engine, move.point);
    const passed = verifyCase(`p${players}-all-placement-hashes-forbidden`, fixedModel(separated), engine,
      { ambiguousLogitFallback: false });
    assert.equal(passed.result.move.type, 'pass');
    assert.equal(passed.result.stats.nativeLegalProbes, engine.validPositions.length);
  }
  const interrupted = create(3), before = snapshot(interrupted), refs = Object.entries(interrupted), sentinel = new Error('cancel lazy probe');
  let checks = 0;
  assert.throws(() => lazy.selectLazyMultiplayerArgmax(fixedModel(new Float32Array(interrupted.validPositions.length)), interrupted,
    { check() { if (++checks === 3) throw sentinel; } }), error => error === sentinel);
  assertSource(interrupted, before, refs);
  record('interruption-throws-without-pass-or-caller-mutation');
  const invalidModel = { evaluate(view) { const result = fixedModel(new Float32Array(view.validPositions.length)).evaluate(view);
    result.pointScores[0] = NaN; return result; } };
  assert.throws(() => lazy.selectLazyMultiplayerArgmax(invalidModel, interrupted), /unmasked-forward contract/);
  assertSource(interrupted, before, refs); record('nonfinite-logit-rejected');
  parentPort.postMessage({ kind: 'DONE', detail: { inputHashes: { probes: sha(probesBytes), fixtures: sha(fixturesBytes), asset: sha(asset) },
    modelAssetSha256: EXPECTED_ASSET, realProbes: selected.length, lateFixtures: large.length, syntheticChecks: 18 } });
}

if (!isMainThread) {
  try { await verify(); } catch (error) { parentPort.postMessage({ kind: 'FAIL', error: { message: error.message, stack: error.stack } }); }
} else {
  const args = process.argv.slice(2), option = (name, fallback) => { const at = args.indexOf(name); return at < 0 ? fallback : args[at + 1]; };
  const output = resolve(option('--output', '')), scope = option('--scope', 'quick'), maximumWallMs = Number(option('--max-ms', '60000'));
  assert(args.includes('--output') && !existsSync(output) && !existsSync(output + '.partial.json'), 'Fresh explicit output required');
  assert(['quick', 'all'].includes(scope)); assert(Number.isInteger(maximumWallMs) && maximumWallMs >= 1000 && maximumWallMs <= 120000);
  const probesPath = resolve(option('--probes', 'local_artifacts/multiplayer-20261022/training-rollout-v1/parity-probes.json'));
  const fixturesPath = resolve(option('--fixtures', 'local_artifacts/multiplayer-20261022/latency/fixtures.json'));
  const started = performance.now(), sources = await sourceHashes(), rows = [];
  const probesBytes = await readFile(probesPath), fixturesBytes = await readFile(fixturesPath);
  const assetPath = resolve(JSON.parse(probesBytes).asset_path), assetBytes = await readFile(assetPath);
  const pinnedInputs = { probesPath, fixturesPath, assetPath,
    hashes: { probes: sha(probesBytes), fixtures: sha(fixturesBytes), asset: sha(assetBytes) } };
  let writing = Promise.resolve(), completed;
  const base = { schema: 'lifeline-lazy-gnn-argmax-correctness-v1', scope, maximumWallMs, sourceHashes: sources, pinnedInputs,
    command: process.argv, node: process.version, cpu: cpus()[0]?.model,
    limits: ['Isolated experimental helper; live model, runtime, training and admission unchanged.',
      'Correctness only; elapsed time is not a performance comparison or a one-second guarantee.',
      'Returns policy logits and no legal-normalized prior. Near distinct-logit ties reuse the original evaluator.',
      'No training, heldout games, strength, release or promotion claim.'] };
  const partial = () => { const bytes = JSON.stringify({ ...base, status: 'RUNNING', rows: [...rows] }, null, 2) + '\n';
    writing = writing.then(() => writeFile(output + '.partial.json', bytes)); };
  const worker = new Worker(new URL(import.meta.url), { workerData: { probesPath, fixturesPath, scope, pinnedInputs } });
  await new Promise(done => {
    let settled = false;
    const finish = async value => { if (settled) return; settled = true; clearTimeout(timer); completed = value; await worker.terminate(); done(); };
    const timer = setTimeout(() => finish({ status: 'TIMEOUT_LAZY_GNN_ARGMAX_CORRECTNESS' }), Math.max(1, maximumWallMs - (performance.now() - started)));
    worker.on('message', value => {
      if (value.kind === 'CASE') { rows.push(value.row); partial(); }
      else if (value.kind === 'DONE') finish({ status: 'PASS_LAZY_GNN_ARGMAX_CORRECTNESS', ...value.detail });
      else if (value.kind === 'FAIL') finish({ status: 'FAIL_LAZY_GNN_ARGMAX_CORRECTNESS', error: value.error });
    });
    worker.on('error', error => finish({ status: 'FAIL_LAZY_GNN_ARGMAX_CORRECTNESS', error: { message: error.message, stack: error.stack } }));
    worker.on('exit', code => { if (!settled) finish({ status: 'FAIL_LAZY_GNN_ARGMAX_CORRECTNESS', error: { message: `Unexpected worker exit ${code}` } }); });
  });
  await writing;
  const after = await sourceHashes(), unchanged = JSON.stringify(after) === JSON.stringify(sources);
  if (!unchanged) completed = { status: 'FAIL_LAZY_GNN_ARGMAX_CORRECTNESS', error: { message: 'Source changed during verification' } };
  const inputHashesUnchanged = (await Promise.all(Object.entries({ probes: probesPath, fixtures: fixturesPath, asset: assetPath })
    .map(async ([name, path]) => sha(await readFile(path)) === pinnedInputs.hashes[name]))).every(Boolean);
  if (!inputHashesUnchanged) completed = { status: 'FAIL_LAZY_GNN_ARGMAX_CORRECTNESS', error: { message: 'Input changed during verification' } };
  const report = { ...base, ...completed, sourceHashesUnchanged: unchanged, inputHashesUnchanged,
    rows, checks: rows.length, elapsedMs: performance.now() - started };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, scope, checks: rows.length, elapsedMs: report.elapsedMs }));
  if (report.status !== 'PASS_LAZY_GNN_ARGMAX_CORRECTNESS') process.exitCode = 1;
}
