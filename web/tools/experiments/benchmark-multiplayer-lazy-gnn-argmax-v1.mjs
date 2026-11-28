// Prepared paired experiment. Run only in an assigned exclusive timing window.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const assetSha256 = '34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a';

async function measure() {
  const [{ GameEngine }, { restoreState }, { serializeEngineState, deserializeEngineEdges }, { createMultiplayerModel },
    { isolatedSearchEngine }, { selectLazyMultiplayerArgmax }] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'), import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/MultiplayerModel.js'), import('../../web前端/MultiplayerSearch.js'), import('./MultiplayerLazyGnnArgmaxV1.mjs')
  ]);
  const { pinned } = workerData;
  const probeBytes = await readFile(pinned.probesPath), fixtureBytes = await readFile(pinned.fixturesPath), asset = await readFile(pinned.assetPath);
  assert.equal(sha(probeBytes), pinned.hashes.probes); assert.equal(sha(fixtureBytes), pinned.hashes.fixtures);
  assert.equal(sha(asset), assetSha256); assert.equal(sha(asset), pinned.hashes.asset);
  const data = JSON.parse(probeBytes), fixtures = JSON.parse(fixtureBytes);
  assert.equal(data.spec.asset_sha256, assetSha256); assert.equal(resolve(data.asset_path), pinned.assetPath);
  assert.equal(fixtures.length, 12);
  const model = createMultiplayerModel(data.spec, asset.buffer.slice(asset.byteOffset, asset.byteOffset + asset.byteLength));
  const best = output => {
    let choice = null;
    for (const candidate of output.priors) if (!choice || candidate.prior > choice.prior
        || candidate.prior === choice.prior && (candidate.point[1] < choice.point[1]
        || candidate.point[1] === choice.point[1] && candidate.point[0] < choice.point[0])) choice = candidate;
    return choice;
  };
  const original = source => {
    const engine = isolatedSearchEngine(source), output = model.evaluate(engine);
    return { output, move: best(output) };
  };
  const equivalent = (old, lazy) => {
    assert.deepEqual(lazy.move.point, old.move?.point ?? null);
    assert.deepEqual(new Uint32Array(lazy.pointScores.buffer, lazy.pointScores.byteOffset, lazy.pointScores.length),
      new Uint32Array(old.output.pointScores.buffer, old.output.pointScores.byteOffset, old.output.pointScores.length));
    assert(Object.is(lazy.value, old.output.value)); assert(Object.is(lazy.passScore, old.output.passScore));
    if (old.move) assert(Object.is(lazy.move.policyLogit, old.move.logit));
    assert(!('prior' in lazy.move) && !('priors' in lazy));
  };
  for (const [positionIndex, fixture] of fixtures.entries()) {
    const s = fixture.state;
    const source = new GameEngine({ gridSize: s.gridSize, playerCount: s.playerCount, boardShape: s.boardShape,
      startPlayer: s.startPlayer, initialPositions: s.initialPositions, rulesVersion: s.rulesVersion, deferTerritoryUpdates: true });
    source._isReplayingBatch = true;
    restoreState(source, { grid: new Map(s.gridEntries), edges: deserializeEngineEdges(s, source.activePlayers),
      historyHashes: new Set(s.historyHashes), consecutiveSkips: s.consecutiveSkips,
      resignedPlayers: new Set(s.resignedPlayers ?? []), currentPlayer: s.currentPlayer, gameOver: s.gameOver,
      turnCount: s.turnCount, positionRevision: s.positionRevision ?? 0, cachedTerritories: source.cachedTerritories });
    const before = JSON.stringify(serializeEngineState(source)), refs = Object.entries(source);
    // Untimed diagnostic enumeration. Timed original runs below have no probe
    // wrapper, so instrumentation cannot manufacture a baseline slowdown.
    const counted = isolatedSearchEngine(source), native = counted._evaluateMove;
    let originalNativeProbes = 0;
    counted._evaluateMove = function (...args) { originalNativeProbes++; return native.apply(this, args); };
    const countedOutput = model.evaluate(counted);
    // One untimed warm-up pair per state, with the first algorithm alternating.
    let warmOld, warmLazy;
    if (positionIndex % 2) { warmLazy = selectLazyMultiplayerArgmax(model, source); warmOld = original(source); }
    else { warmOld = original(source); warmLazy = selectLazyMultiplayerArgmax(model, source); }
    equivalent(warmOld, warmLazy);
    assert.deepEqual(warmOld.output, countedOutput);
    const pairs = [];
    for (let pair = 0; pair < 7; pair++) {
      const order = (pair + positionIndex) % 2 ? ['lazy', 'original'] : ['original', 'lazy'];
      const measured = {};
      for (const algorithm of order) {
        const start = performance.now();
        const value = algorithm === 'original' ? original(source) : selectLazyMultiplayerArgmax(model, source);
        const elapsedMs = performance.now() - start;
        measured[algorithm] = { value, elapsedMs };
      }
      equivalent(measured.original.value, measured.lazy.value);
      assert.equal(JSON.stringify(serializeEngineState(source)), before);
      assert.deepEqual(Object.keys(source), refs.map(([name]) => name));
      for (const [name, value] of refs) assert.equal(source[name], value, `Caller reference ${name}`);
      const stats = measured.lazy.value.stats;
      pairs.push({ pair, order, originalMs: measured.original.elapsedMs, lazyMs: measured.lazy.elapsedMs,
        sameArgmaxAndLogitBits: true, originalNativeProbes, lazyRankedNativeProbes: stats.nativeLegalProbes,
        lazyTotalNativeProbes: stats.nativeLegalProbes + stats.originalFullEvaluations * originalNativeProbes,
        ambiguousLogitFallback: stats.ambiguousLogitFallback, originalFullEvaluations: stats.originalFullEvaluations,
        selectedPoint: measured.lazy.value.move.point });
    }
    const originalMedianMs = median(pairs.map(row => row.originalMs)), lazyMedianMs = median(pairs.map(row => row.lazyMs));
    parentPort.postMessage({ kind: 'POSITION', row: { id: `p${s.playerCount}-s${s.gridSize}-turn${s.turnCount}`,
      players: s.playerCount, size: s.gridSize, turn: s.turnCount, stateSha256: sha(before),
      legalPlacements: countedOutput.priors.length, boardPositions: source.validPositions.length,
      warmupPairs: 1, measuredPairs: 7, pairs, originalMedianMs, lazyMedianMs,
      medianRatioOriginalOverLazy: originalMedianMs / lazyMedianMs } });
  }
  parentPort.postMessage({ kind: 'DONE' });
}

if (!isMainThread) {
  try { await measure(); } catch (error) { parentPort.postMessage({ kind: 'FAIL', error: { message: error.message, stack: error.stack } }); }
} else {
  const args = process.argv.slice(2), option = (name, fallback) => { const at = args.indexOf(name); return at < 0 ? fallback : args[at + 1]; };
  const output = resolve(option('--output', '')), verificationPath = resolve(option('--verification', ''));
  const maximumWallMs = Number(option('--max-ms', '60000'));
  assert(args.includes('--output') && args.includes('--verification'), 'Explicit output and all-scope correctness proof required');
  assert(!existsSync(output) && !existsSync(output + '.partial.json'), 'Fresh evidence required');
  assert(Number.isInteger(maximumWallMs) && maximumWallMs >= 1000 && maximumWallMs <= 120000);
  const started = performance.now(), proofBytes = await readFile(verificationPath), proof = JSON.parse(proofBytes);
  assert.equal(proof.schema, 'lifeline-lazy-gnn-argmax-correctness-v1'); assert.equal(proof.status, 'PASS_LAZY_GNN_ARGMAX_CORRECTNESS');
  assert.equal(proof.scope, 'all'); assert.equal(proof.checks, 118); assert.equal(proof.modelAssetSha256, assetSha256);
  assert.equal(proof.sourceHashesUnchanged, true); assert.equal(proof.inputHashesUnchanged, true);
  const paths = [...Object.keys(proof.sourceHashes), './benchmark-multiplayer-lazy-gnn-argmax-v1.mjs'];
  const getSources = async () => Object.fromEntries(await Promise.all(paths.map(async path =>
    [path, sha(await readFile(new URL(path, import.meta.url)))])));
  const sources = await getSources();
  for (const [path, hash] of Object.entries(proof.sourceHashes)) assert.equal(sources[path], hash, 'Correctness source drift');
  const pinned = proof.pinnedInputs;
  const checkInputs = async () => (await Promise.all(Object.entries({ probes: pinned.probesPath, fixtures: pinned.fixturesPath, asset: pinned.assetPath })
    .map(async ([name, path]) => sha(await readFile(path)) === pinned.hashes[name]))).every(Boolean);
  assert(await checkInputs(), 'Correctness input drift');
  const rows = [], base = { schema: 'lifeline-lazy-gnn-paired-timing-v1', maximumWallMs, sourceHashes: sources,
    correctnessRef: { path: verificationPath, sha256: sha(proofBytes) }, pinnedInputs: pinned, modelAssetSha256: assetSha256,
    command: process.argv, node: process.version, cpu: cpus()[0]?.model, warmupPairsPerPosition: 1, measuredPairsPerPosition: 7,
    timingIncludes: ['One isolated snapshot', 'Same full GNN forward', 'Original full legal-mask softmax and argmax, or lazy native legality checks and exact tie fallback'],
    timingExcludes: ['Artifact loading', 'Untimed probe-count diagnostic', 'Warm-up pair', 'Post-timing equivalence checks', 'Rollout search', 'Browser/Worker startup'],
    limits: ['Experimental CPU timing on the same 12 fixed states and GNN asset; no production or strength claim.',
      'Seven paired repetitions alternate order. Fixed-state probe counts are diagnostic; baseline timing has no probe wrapper.',
      'No universal one-second guarantee, candidate pruning, changed training, or fabricated prior.',
      'Requires a separately arranged exclusive timing window; this script cannot establish system-wide exclusivity.'] };
  let completed, writing = Promise.resolve();
  const worker = new Worker(new URL(import.meta.url), { workerData: { pinned } });
  await new Promise(done => {
    let settled = false;
    const finish = async result => { if (settled) return; settled = true; clearTimeout(timer); completed = result; await worker.terminate(); done(); };
    const timer = setTimeout(() => finish({ status: 'TIMEOUT_LAZY_GNN_PAIRED_TIMING' }), Math.max(1, maximumWallMs - (performance.now() - started)));
    worker.on('message', value => {
      if (value.kind === 'POSITION') {
        rows.push(value.row); const bytes = JSON.stringify({ ...base, status: 'RUNNING', rows: [...rows] }, null, 2) + '\n';
        writing = writing.then(() => writeFile(output + '.partial.json', bytes));
      } else if (value.kind === 'DONE') finish({ status: 'PASS_LAZY_GNN_PAIRED_TIMING' });
      else if (value.kind === 'FAIL') finish({ status: 'FAIL_LAZY_GNN_PAIRED_TIMING', error: value.error });
    });
    worker.on('error', error => finish({ status: 'FAIL_LAZY_GNN_PAIRED_TIMING', error: { message: error.message, stack: error.stack } }));
    worker.on('exit', code => { if (!settled) finish({ status: 'FAIL_LAZY_GNN_PAIRED_TIMING', error: { message: `Unexpected worker exit ${code}` } }); });
  });
  await writing;
  const sourceHashesUnchanged = JSON.stringify(await getSources()) === JSON.stringify(sources);
  const inputHashesUnchanged = await checkInputs(), correctnessProofUnchanged = sha(await readFile(verificationPath)) === sha(proofBytes);
  if (!sourceHashesUnchanged || !inputHashesUnchanged || !correctnessProofUnchanged)
    completed = { status: 'FAIL_LAZY_GNN_PAIRED_TIMING', error: { message: 'Frozen evidence drift' } };
  const report = { ...base, ...completed, sourceHashesUnchanged, inputHashesUnchanged, correctnessProofUnchanged,
    rows, completedPositions: rows.length, expectedPositions: 12, elapsedMs: performance.now() - started };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, positions: rows.length, elapsedMs: report.elapsedMs }));
  if (report.status !== 'PASS_LAZY_GNN_PAIRED_TIMING') process.exitCode = 1;
}
