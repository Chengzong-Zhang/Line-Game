// Every canonical sample lives in a disposable worker with a five-second cap.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadRuntime, restoreEngine, sha } from './multiplayer-data-lib.mjs';

if (!isMainThread) {
  const runtime = await loadRuntime(resolve('web/web前端'));
  const engine = restoreEngine(runtime, workerData.state), estimates = {};
  const started = performance.now(), metrics = runtime.multiplayerMetrics(engine);
  for (const player of engine.activePlayers) {
    const contour = engine._getOuterContour(player), cycle = engine._hasBoundaryCycle(contour);
    let enclosure = 0;
    if (cycle) {
      const covered = engine._getCoveredPoints(contour);
      const enemies = engine._getOpponents(player).flatMap(p => [...engine._getPlayerNodes(p), ...engine._getPlayerLines(p)]);
      if (!enemies.some(p => covered.has(p.join(',')))) enclosure = covered.size;
    }
    estimates[player] = { enclosure, cycle, coverage: metrics[player].coverage, reach: metrics[player].reach };
  }
  parentPort.postMessage({ phase: 'cheap', cheapMs: performance.now() - started, estimates });
  const scoringStarted = performance.now(), areas = {}, timings = {};
  const DEADLINE = Symbol('canonical deadline'), index = engine._keyToIdx, original = index.get;
  let probes = 0;
  index.get = function(k) {
    if ((++probes & 63) === 0 && performance.now() - scoringStarted >= 4500) throw DEADLINE;
    return original.call(this, k);
  };
  let complete = true;
  try {
    for (const player of engine.activePlayers) {
      const singleStarted = performance.now();
      areas[player] = engine._computeTerritory(player).area;
      timings[player] = performance.now() - singleStarted;
      parentPort.postMessage({ phase: 'canonical-player', player, area: areas[player], ms: timings[player] });
    }
  } catch (error) { if (error !== DEADLINE) throw error; complete = false; }
  finally { delete index.get; }
  parentPort.postMessage({ phase: 'done', complete, canonicalMs: performance.now() - scoringStarted, areas, timings });
} else {
  const [fixturesArg, outputArg] = process.argv.slice(2); assert.ok(fixturesArg && outputArg);
  const fixtureRaw = await readFile(resolve(fixturesArg)), fixtures = JSON.parse(fixtureRaw), rows = [];
  const sourceFiles = ['web/web前端/GameEngine.js', 'web/web前端/AIEngine.js', 'web/web前端/AIStateProtocol.js',
    'web/web前端/MultiplayerSearch.js', 'web/tools/probe-multiplayer-large-area.mjs'];
  const sourceHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async file => [file, sha(await readFile(resolve(file)))])));
  assert.equal(fixtures.length, 12);
  for (const [ordinal, fixture] of fixtures.entries()) {
    assert.equal(fixture.state.gridSize, 15);
    const row = { ordinal, players: fixture.state.playerCount, gridSize: fixture.state.gridSize,
      actions: fixture.actions.length, workerWallCapMs: 5000, cheapMs: null, estimates: {}, areas: {}, playerCanonicalMs: {}, complete: false };
    const start = performance.now();
    await new Promise((done, fail) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: fixture });
      let settled = false;
      const finish = async () => { if (settled) return; settled = true; clearTimeout(timer); await worker.terminate(); done(); };
      const timer = setTimeout(() => { row.hardTimeout = true; finish(); }, 5000);
      worker.on('message', message => {
        if (message.phase === 'cheap') Object.assign(row, { cheapMs: message.cheapMs, estimates: message.estimates });
        if (message.phase === 'canonical-player') { row.areas[message.player] = message.area; row.playerCanonicalMs[message.player] = message.ms; }
        if (message.phase === 'done') { Object.assign(row, { complete: message.complete, canonicalMs: message.canonicalMs }); finish(); }
      });
      worker.on('error', error => { clearTimeout(timer); fail(error); });
      worker.on('exit', code => { if (!settled) { clearTimeout(timer); fail(new Error(`Unexpected area worker exit ${code}`)); } });
    });
    row.workerWallMs = performance.now() - start;
    rows.push(row); console.log(JSON.stringify(row));
  }
  const matched = rows.flatMap(row => Object.entries(row.areas).map(([player, exact]) => ({ ...row.estimates[player], exact })));
  const metrics = Object.fromEntries(['enclosure', 'coverage', 'reach'].map(field => [field, {
    matchedPlayerAreas: matched.length, mae: matched.reduce((sum, value) => sum + Math.abs(value[field] - value.exact), 0) / matched.length,
    exactMatch: matched.filter(value => value[field] === value.exact).length / matched.length,
    maximumAbsoluteError: Math.max(...matched.map(value => Math.abs(value[field] - value.exact))),
  }]));
  for (const [file, hash] of Object.entries(sourceHashes)) assert.equal(sha(await readFile(resolve(file))), hash, 'Source drift during diagnostic');
  const report = { status: 'COMPLETE_BOUNDED_LARGE_AREA_DIAGNOSTIC', evidenceTier: 'DIAGNOSTIC_ONLY',
    sourceHashes, fixturesSha256: sha(fixtureRaw), rows, completeStates: rows.filter(r => r.complete).length,
    totalStates: rows.length, metrics, command: process.argv.join(' '),
    limitations: ['Twelve fixed size-15 snapshots at 32/96/128 actions; no strength estimate.',
      'Each canonical evaluation is limited to 4.5 seconds cooperatively and five seconds by worker termination.',
      'Errors use only completed player area calculations. Incomplete canonical samples are reported, never treated as zero.',
      'The cheap enclosure is a heuristic, not a proven lower/upper bound or exact canonical area.'] };
  await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ report: resolve(outputArg), sha256: sha(await readFile(resolve(outputArg))), completeStates: report.completeStates, metrics }));
}
