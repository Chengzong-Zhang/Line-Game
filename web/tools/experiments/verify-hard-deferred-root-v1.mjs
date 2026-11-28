// Delta verification against the frozen, previously checked Hard v2 search.
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const manifestURL = new URL('./hard-deferred-root-v1.manifest.json', import.meta.url);
const hashes = async manifest => Object.fromEntries(await Promise.all(Object.keys(manifest.sourceHashes)
  .map(async name => [name, sha(await readFile(new URL(name, import.meta.url)))])));
const stable = value => JSON.stringify(value, (_, item) => typeof item === 'number' && !Number.isFinite(item) ? String(item) : item);

async function checks() {
  const manifest = JSON.parse(await readFile(manifestURL));
  const [{ GameEngine }, { saveState }, { isolatedSearchEngine }, { createMediumRuntime, FastMultiplayerPolicy },
    { MultiplayerRolloutAI: Original }, { MultiplayerRolloutAI: Candidate }, adapter] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'), import('../../web前端/MultiplayerSearch.js'),
    import('../../web前端/MultiplayerRuntime.js'), import('./MultiplayerHardHeuristicRolloutV2.generated.mjs'),
    import('./MultiplayerHardDeferredRootRollout.generated.mjs'), import('./MultiplayerHardDeferredRootRuntime.generated.mjs'),
  ]);
  const web = new URL('../../web前端/', import.meta.url);
  globalThis.fetch = async input => {
    const url = new URL(input); url.search = '';
    assert(url.href.startsWith(web.href));
    const key = '../../web前端/' + url.href.slice(web.href.length), data = await readFile(url);
    assert.equal(sha(data), manifest.sourceHashes[key]); return new Response(data);
  };
  const record = (name, details = {}) => parentPort.postMessage({ kind: 'CASE', row: { name, ...details } });
  const snapshot = engine => ({ state: saveState(engine), refs: Object.entries(engine),
    data: structuredClone(Object.fromEntries(Object.entries(engine).filter(([, value]) => typeof value !== 'function'))) });
  const unchanged = (engine, before) => {
    assert.deepEqual(saveState(engine), before.state);
    assert.deepEqual(Object.keys(engine), before.refs.map(([name]) => name));
    for (const [name, value] of before.refs) assert.equal(engine[name], value);
    assert.deepEqual(snapshot(engine).data, before.data);
  };
  const fixture = players => {
    const engine = new GameEngine({ gridSize: 5, playerCount: players, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    engine._isReplayingBatch = true;
    for (let i = 0; i < 2; i++) assert(engine.playMove(engine.getLegalMoves()[0].point).success);
    assert(!engine.gameOver); return engine;
  };
  const policy = (spec, ranking) => ({ fullRankingContract: { kind: 'multiplayer-linear-full-ranking', version: 1, spec },
    getFullRanking: () => ranking, getTopMoves: (_e,_p,n) => ranking.slice(0,n) });
  const meaningfulWork = stats => Object.fromEntries(['policyCandidates','simulatedActions','terminalLeaves','evaluatedLeaves',
    'canonicalScoreCalls','completedPhases','legalRoots','completedRootComparisons','anytimePhases','decisionSource',
    'selectedEvaluation','usedFallback','acceptedPartialImprovements'].map(name => [name, stats[name]]));
  for (const players of [3,4,5,6]) {
    const source = fixture(players), medium = await createMediumRuntime(source), before = snapshot(source);
    const ranking = new FastMultiplayerPolicy(medium.policySpec).getFullRanking(source, source.currentPlayer);
    assert(ranking.length >= 2);
    const options = { basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
      fallbackPolicy: policy(medium.policySpec, ranking), timeMs: Infinity, nodeBudget: 2000,
      rolloutPlies: [12,24], publishCompletedComparisons: true, traceComparisons: true };
    const old = new Original(options), next = new Candidate(options); next.nativeOnUseRootValidation = true;
    const expected = old.getTopMoves(source, source.currentPlayer, 1), actual = next.getTopMoves(source, source.currentPlayer, 1);
    assert.equal(stable(actual), stable(expected));
    assert.equal(stable(meaningfulWork(next.lastSearch)), stable(meaningfulWork(old.lastSearch)));
    assert(next.lastSearch.completedRootComparisons > 0, 'Fixed work must reach actual root comparisons');
    for (const move of actual) {
      const copy = isolatedSearchEngine(source);
      assert((move.point === null ? copy.skipTurn() : copy.playMove(move.point)).success);
    }
    unchanged(source, before);
    record(`p${players}-fixed-work-identical`, { roots: ranking.length, comparisons: next.lastSearch.completedRootComparisons,
      work: meaningfulWork(next.lastSearch), actual });
  }
  for (const kind of ['occupied','superko']) {
    const source = fixture(4), medium = await createMediumRuntime(source);
    const ranking = new FastMultiplayerPolicy(medium.policySpec).getFullRanking(source, source.currentPlayer);
    assert(ranking.length >= 2);
    if (kind === 'occupied') ranking[1] = { ...ranking[1], point: [...source.initialPositions[source.currentPlayer]] };
    else {
      const copy = isolatedSearchEngine(source), prior = new Set(copy.historyHashes);
      assert(copy.playMove(ranking[1].point).success);
      const extra = [...copy.historyHashes].filter(hash => !prior.has(hash)); assert.equal(extra.length, 1);
      source.historyHashes.add(extra[0]);
      assert(!isolatedSearchEngine(source)._evaluateMove(ranking[1].point, source.currentPlayer).legal);
    }
    const before = snapshot(source), next = new Candidate({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec],
      fallbackPolicy: policy(medium.policySpec, ranking.slice(0,2)), timeMs: Infinity,
      rolloutPlies: [0], publishCompletedComparisons: true });
    next.nativeOnUseRootValidation = true;
    assert.throws(() => next.getTopMoves(source, source.currentPlayer, 1), /Legal rollout root changed/);
    unchanged(source, before); record(`unreturned-${kind}-root-rejected-by-native-application`);
  }
  for (const players of [3,4]) {
    const source = fixture(players), before = snapshot(source), runtime = await adapter.loadHardExperimentRuntime('candidate-hard', source);
    const descriptor = Object.getOwnPropertyDescriptor(performance, 'now'), original = Candidate.prototype.getTopMoves;
    const marker = new Error('adapter-to-search-proof-boundary'); let reached = false;
    Object.defineProperty(performance, 'now', { configurable: true, value: () => 0 });
    Candidate.prototype.getTopMoves = function() {
      reached = true; assert.equal(this.nativeOnUseRootValidation, players === 4);
      assert.equal(this.absoluteDeadline,650);
      assert.equal(Boolean(this.fallbackPolicy.fullRankingContract),players === 4);
      throw marker;
    };
    try { assert.throws(() => runtime.ai.getTopMoves(source,source.currentPlayer,5),error => error === marker); }
    finally {
      Candidate.prototype.getTopMoves = original;
      if(descriptor) Object.defineProperty(performance,'now',descriptor); else delete performance.now;
    }
    assert(reached); unchanged(source,before);
    record(`p${players}-adapter-enables-only-complete-linear-native-on-use`);
  }
  for (const players of [3,4,5,6]) {
    const source = fixture(players), before = snapshot(source), runtime = await adapter.loadHardExperimentRuntime('candidate-hard', source);
    const descriptor = Object.getOwnPropertyDescriptor(performance, 'now');
    let calls = 0;
    Object.defineProperty(performance, 'now', { configurable: true, value: () => ++calls === 1 ? 0 : 650 });
    let moves;
    try { moves = runtime.ai.getTopMoves(source, source.currentPlayer, 5); }
    finally { if (descriptor) Object.defineProperty(performance, 'now', descriptor); else delete performance.now; }
    assert.equal(moves[0].point, null); assert.equal(runtime.ai.lastSearch.absoluteDeadline, 650);
    assert.equal(runtime.ai.lastSearch.fallbackSearch.absoluteDeadline, 650);
    assert(isolatedSearchEngine(source).skipTurn().success); unchanged(source, before);
    record(`p${players}-real-adapter-shared-expired-budget-and-source-isolation`);
  }
}
if (!isMainThread) {
  try { await checks(); parentPort.postMessage({ kind: 'COMPLETE' }); }
  catch(error) { parentPort.postMessage({ kind: 'FAILURE', error: { message: error.message, stack: error.stack } }); }
} else {
  assert(process.argv[2], 'Choose a new receipt');
  const bytes = await readFile(manifestURL), manifest = JSON.parse(bytes), sourceHashes = await hashes(manifest);
  assert.deepEqual(sourceHashes, manifest.sourceHashes);
  const verifierSha256 = sha(await readFile(new URL(import.meta.url)));
  const report = { status: 'RUNNING', schema: 'lifeline-hard-deferred-root-verification-v1', sourceHashes,
    manifestSha256: sha(bytes), verifierSha256, command: [process.execPath,...process.argv.slice(1)],
    startedAt: new Date().toISOString(), rows: [] };
  await writeFile(process.argv[2], JSON.stringify(report,null,2)+'\n', { flag: 'wx' });
  const worker = new Worker(new URL(import.meta.url)); let timer;
  try {
    await new Promise((done,fail) => {
      timer = setTimeout(() => fail(new Error('45 second outer bound')),45000);
      worker.on('error',fail); worker.on('exit',code => fail(new Error(`Early worker exit ${code}`)));
      worker.on('message',message => {
        if (message.kind === 'CASE') report.rows.push(message.row);
        else if (message.kind === 'COMPLETE') done();
        else if (message.kind === 'FAILURE') fail(Object.assign(new Error(message.error.message), message.error));
      });
    });
    assert.equal(report.rows.length,12); assert.deepEqual(await hashes(manifest),sourceHashes);
    assert.equal(sha(await readFile(new URL(import.meta.url))),verifierSha256);
    assert.equal(sha(await readFile(manifestURL)),report.manifestSha256);
    report.status = 'PASS_DEFERRED_ROOT_FIXED_WORK_AND_NATIVE_RULES';
  } catch(error) { report.status = 'FAIL_DEFERRED_ROOT_VERIFICATION'; report.failure = { message: error.message, stack:error.stack }; process.exitCode=1; }
  finally {
    clearTimeout(timer); await worker.terminate(); report.workerTerminated=true; report.finishedAt=new Date().toISOString();
    report.limits=['Fixed node work on size5; no timing, strength, browser or universal response guarantee.',
      'Native-on-use flag is restricted to this isolated adapter and does not validate arbitrary external rankings.'];
    await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify({status:report.status, cases:report.rows.length, failure:report.failure?.message}));
  }
}
