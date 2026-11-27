import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { FRAME_CASES, makeFrameFixture } from './frame-latency-fixtures.mjs';
Error.stackTraceLimit = 0;
const repo = new URL('../../../', import.meta.url);
const option = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1]; };
const candidate = option('--candidate', 'local_artifacts/territory-performance-20261022-r3/candidates/dependency/GameEngine.js');
const output = option('--output', 'docs/verification/territory-performance-20261022-r3/dependency/targeted.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const load = async file => { const bytes = await fs.readFile(file instanceof URL ? file : path.resolve(file)); return { Engine: (await import(`data:text/javascript;base64,${bytes.toString('base64')}`)).default, sha256: sha(bytes) }; };
const baseline = await load(new URL('local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js', repo));
const current = await load(candidate);
assert.equal(baseline.sha256, 'b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0');
const settings = { gridSize: 9, playerCount: 2, rulesVersion: 'territory-v2', deferTerritoryUpdates: true };
const pair = options => [new baseline.Engine(options || settings), new current.Engine(options || settings)];
const counters = { exactRaw: 0, exactBfs: 0, fullPositions: 0, normalMoves: 0, skips: 0, resignations: 0, restores: 0, temporaryMoves: 0 };
const report = { status: 'RUNNING', hashes: { baseline: baseline.sha256, current: current.sha256 }, counters,
  actualMoveReuse: [], checks: [], scope: 'Exact dependency-cache verification; reuse counters are not latency measurements.' };
function equalRaw(engines, args) { const expected = engines[0]._computeRawTerritory(...args), actual = engines[1]._computeRawTerritory(...args); assert.deepEqual(actual, expected); counters.exactRaw++; return actual; }
function equalBfs(engines, source, blocked) { const expected = engines[0]._bfsFromSource(source, blocked), actual = engines[1]._bfsFromSource(source, blocked); assert.deepEqual(actual, expected); counters.exactBfs++; return actual; }
function equalPosition(engines) {
  const before = engines.map(engine => engine._captureReplayState());
  const territories = engines.map(engine => Object.fromEntries(engine.activePlayers.map(player => [player, engine._computeTerritory(player)])));
  assert.deepEqual(territories[1], territories[0]);
  assert.equal(engines[0]._computeStateHash(engines[0].currentPlayer), engines[1]._computeStateHash(engines[1].currentPlayer));
  for (let i = 0; i < 2; i++) assert.deepEqual(engines[i]._captureReplayState(), before[i], 'Scoring mutated the rule state');
  counters.fullPositions++;
}
const nodes = [[2,1],[3,2],[1,3]], lines = [[3,1],[2,3],[1,2]], enemies = [[8,0]];
{
  const engines = pair(), args = [nodes, lines, enemies, { requireClosedRegion: true }];
  const first = equalRaw(engines, args); assert.ok(first.polygon);
  first.polygon[0][0] = 999; first.polygon.push([999,999]); first.area = 999;
  const second = equalRaw(engines, args); second.polygon[0][1] = 999;
  equalRaw(engines, args);
  equalRaw(engines, [nodes, lines, [...enemies, ...enemies].reverse(), {requireClosedRegion:true}]);
  equalRaw(engines, [nodes, lines, enemies, {requireClosedRegion:true,initialContour:[]}]);
  equalRaw(engines, args);
  const changedNodes = structuredClone(nodes); changedNodes[0][0]++;
  equalRaw(engines, [changedNodes, lines, enemies, {requireClosedRegion:true}]);
  equalRaw(engines, [nodes, lines, [[2,2]], {requireClosedRegion:true}]);
  equalRaw(engines, args);
  assert.ok(engines[1]._getTerritoryDependencyStats().rawHits >= 4);
  // A diagnostic override must never see an answer from the native cache.
  engines.forEach(engine => { engine._getOuterContourFromPoints = () => []; });
  equalRaw(engines, args);
  report.checks.push('complete raw inputs, explicit empty contour, changed enemy/node, and caller mutation isolation');
}
{
  const engines = pair({ ...settings, gridSize: 15 });
  const source = engines[0]._keyToIdx.get('0,0');
  const barrier = new Set(['0,2','1,1','2,0'].map(key => engines[0]._keyToIdx.get(key)));
  const first = equalBfs(engines, source, barrier);
  first.dist.fill(999); for (const previous of first.pred) previous?.push(999);
  equalBfs(engines, source, barrier);
  const outside = new Set([...barrier, engines[0]._keyToIdx.get('10,0')]);
  equalBfs(engines, source, outside);
  assert.ok(engines[1]._getTerritoryDependencyStats().bfsDependencyHits > 0);
  const misses = engines[1]._getTerritoryDependencyStats().bfsMisses;
  outside.delete(engines[0]._keyToIdx.get('1,1'));
  const opened = equalBfs(engines, source, outside);
  assert.ok(opened.dist[engines[0]._keyToIdx.get('9,0')] >= 0);
  assert.ok(engines[1]._getTerritoryDependencyStats().bfsMisses > misses, 'Opening the separating frontier must invalidate');
  equalBfs(engines, source, new Set(['1']));
  equalBfs(engines, source, new Set([1]));
  engines.forEach(engine => engine._adjIdxList[0].reverse());
  equalBfs(engines, source, new Set([1]));
  assert.ok(engines[1]._getTerritoryDependencyStats().geometryChanges > 0);
  report.checks.push('BFS copied buffers, remote disconnected obstacle reuse, newly opened channel invalidation, Set types, ordered topology changes');
}
for (const spec of FRAME_CASES) {
  const reference = makeFrameFixture(baseline.Engine, spec);
  const tested = new current.Engine({ ...spec, rulesVersion:'territory-v2', deferTerritoryUpdates:true });
  tested._restoreReplayState(reference._captureReplayState());
  const engines = [reference, tested];
  equalPosition(engines);
  const saved = engines.map(engine => engine._captureReplayState());
  const history = engines.map(engine => new Set(engine.historyHashes));
  for (const engine of engines) engine.historyHashes.add('history-only-probe');
  equalPosition(engines);
  engines.forEach((engine, i) => { assert.ok(engine.historyHashes.has('history-only-probe')); engine.historyHashes = history[i]; });
  for (let turn = 0; turn < 4 && !reference.gameOver; turn++) {
    const legal = reference.getLegalMoves(); if (!legal.length) break;
    const home = reference.initialPositions[reference.currentPlayer];
    const distance = point => Math.max(Math.abs(point[0]-home[0]),Math.abs(point[1]-home[1]),Math.abs(point[0]+point[1]-home[0]-home[1]));
    const point = [...legal].sort((a,b)=>distance(a.point)-distance(b.point))[turn % Math.min(3,legal.length)].point;
    const before = tested._getTerritoryDependencyStats();
    engines.forEach(engine => { assert.equal(engine.playMove(point).success, true); }); counters.normalMoves++;
    equalPosition(engines);
    const after = tested._getTerritoryDependencyStats();
    report.actualMoveReuse.push({ fixture:spec.name,turn:reference.turnCount,point,
      rawHits:after.rawHits-before.rawHits,bfsExactHits:after.bfsExactHits-before.bfsExactHits,
      bfsDependencyHits:after.bfsDependencyHits-before.bfsDependencyHits,bfsMisses:after.bfsMisses-before.bfsMisses });
  }
  engines.forEach((engine,i)=>engine._restoreReplayState(saved[i])); counters.restores++; equalPosition(engines);
  const beforeSkip = tested._getTerritoryDependencyStats();
  engines.forEach(engine=>{assert.equal(engine.skipTurn().success,true);}); counters.skips++; equalPosition(engines);
  assert.ok(tested._getTerritoryDependencyStats().rawHits > beforeSkip.rawHits, 'Unchanged geometry after skip should reuse raw results');
  engines.forEach(engine=>{if(!engine.gameOver)assert.equal(engine.resignPlayer().success,true);}); counters.resignations++; equalPosition(engines);
  engines.forEach((engine,i)=>engine._restoreReplayState(saved[i])); counters.restores++; equalPosition(engines);
  const temporary = reference.getLegalMoves()[0]?.point;
  if (temporary) {
    engines.forEach(engine=>assert.equal(engine._addNode(temporary),true)); counters.temporaryMoves++; equalPosition(engines);
    engines.forEach((engine,i)=>engine._restoreReplayState(saved[i])); counters.restores++; equalPosition(engines);
  }
}
assert.ok(report.actualMoveReuse.some(row=>row.bfsExactHits>0 || row.bfsDependencyHits>0), 'Must demonstrate reuse after a real move, not only repeat queries');
{
  const engines = pair({ ...settings, gridSize:5 });
  for (let index=0;index<100;index++) equalRaw(engines, [[[0,0]],[],[[index,100]],{requireClosedRegion:true}]);
  for (let index=0;index<120;index++) equalBfs(engines,index%15,new Set([Math.floor(index/15), (index*7)%15]));
  const stats=engines[1]._getTerritoryDependencyStats();
  assert.ok(stats.rawEntries<=64 && stats.rawKeyCharacters<=131072 && stats.rawCoordinateUnits<=16384);
  assert.ok(stats.bfsEntries<=72 && stats.bfsObstacleGroups<=12 && stats.bfsKeyCharacters<=65536 && stats.bfsNumericUnits<=524288);
  report.memoryBounds=stats;
}
report.checks.push('2/3/6-player full ordered territory results, real moves, skips, resignation, full-history separation, restore and temporary search states');
report.status='PASS_EXACT_DEPENDENCY_CACHE_AND_REAL_MOVE_REUSE';
report.verifierSha256=sha(await fs.readFile(new URL(import.meta.url)));
await fs.mkdir(path.dirname(path.resolve(output)),{recursive:true});
await fs.writeFile(path.resolve(output),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
