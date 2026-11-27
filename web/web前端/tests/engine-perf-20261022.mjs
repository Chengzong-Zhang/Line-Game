import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import Current from "../GameEngine.js";
import { FRAME_CASES, makeFrameFixture, median } from "./frame-latency-fixtures.mjs";

const baselineUrl = new URL("../../../local_artifacts/parallel-performance-20261022/baseline/web/GameEngine.js", import.meta.url);
const baselineSource = await readFile(baselineUrl, "utf8");
const { default: Reference } = await import(`data:text/javascript;base64,${Buffer.from(baselineSource).toString("base64")}`);
const sourceHash = source => createHash("sha256").update(source).digest("hex");
const hashes = {
  baseline: sourceHash(baselineSource),
  current: sourceHash(await readFile(new URL("../GameEngine.js", import.meta.url), "utf8")),
};
const output = new URL("../../../docs/verification/parallel-performance-20261022/engine/", import.meta.url);
await mkdir(output, { recursive: true });
const profile = process.argv.includes("--profile");
const benchmark = process.argv.includes("--benchmark");
const verify = process.argv.includes("--verify");
const specs = process.argv.includes("--quick") ? FRAME_CASES.slice(-1) : FRAME_CASES;
const report = { status: "PASS", scope: "Exact engine computation only; not browser or device frame latency", hashes, cases: [] };
if (verify) {
  const counts = report.differential = { geometries: 0, pointIndices: 0, walls: 0, positions: 0, territories: 0, games: 0, attacks: 0, captures: 0, terminal: 0 };
  let seed = 0x22c0ffee;
  const random = size => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % size; };
  for (const boardShape of ["triangle", "hexagon"]) {
    for (let gridSize = 5; gridSize <= 15; gridSize++) {
      const options = { boardShape, gridSize, playerCount: 6, rulesVersion: "territory-v2", deferTerritoryUpdates: true };
      const a = new Current(options), b = new Reference(options);
      const checkIndex = point => { assert.equal(a._pointToIndex(point), b._pointToIndex(point), `${boardShape}/${gridSize}: ${point}`); counts.pointIndices++; };
      for (let y = -1; y <= 2 * gridSize; y++) for (let x = -1; x <= 2 * gridSize; x++) checkIndex([x, y]);
      for (const point of [null, [], [0.5, 0], [0, NaN], [Infinity, 0], ["1", 2], [0, undefined]]) checkIndex(point);
      for (let sample = 0; sample < 64; sample++) {
        const wall = Array.from({ length: random(50) }, () => a.validPositions[random(a.validPositions.length)]);
        if (sample % 8 === 0) wall.push([-1, 0], [0.5, 0]);
        assert.equal(a._getWallSetKey(wall), b._getWallSetKey(wall));
        assert.equal(a._hasBoundaryCycle(wall), b._hasBoundaryCycle(wall));
        const coverA = a._getCoveredPoints(wall), coverB = b._getCoveredPoints(wall);
        assert.equal(coverA.size, coverB.size);
        // Membership must survive subsequent buffer reuse and epoch reset.
        a._getCoveredPoints([]); b._getCoveredPoints([]);
        for (const key of a.grid.keys()) assert.equal(coverA.has(key), coverB.has(key));
        counts.walls++;
      }
      a._bfsEpoch = b._bfsEpoch = 0x7ffffffe;
      const wall = a.boardVertices;
      const coverA = a._getCoveredPoints(wall), coverB = b._getCoveredPoints(wall);
      assert.equal(coverA.size, coverB.size);
      for (const key of a.grid.keys()) assert.equal(coverA.has(key), coverB.has(key));
      // Geometry is constructor-owned in production. If diagnostic callers
      // change these public fields, preserve the reference lookup fallback.
      for (const change of [e => { e.gridSize = 7; }, e => { e.boardShape = "hexagon"; }]) {
        change(a); change(b);
        for (const point of a.validPositions) checkIndex(point);
        const ca = a._getCoveredPoints(wall), cb = b._getCoveredPoints(wall);
        assert.equal(ca.size, cb.size);
        for (const key of a.grid.keys()) assert.equal(ca.has(key), cb.has(key));
      }
      counts.geometries++;
    }
  }
  const compare = (a, b, label) => {
    assert.deepEqual(a.getSnapshot(), b.getSnapshot(), `${label}: snapshot`);
    assert.deepEqual(a._captureReplayState(), b._captureReplayState(), `${label}: full state`);
    assert.equal(a._computeStateHash(a.currentPlayer), b._computeStateHash(b.currentPlayer), `${label}: hash bytes`);
    const saved = a._captureReplayState();
    for (const player of a.activePlayers) {
      assert.deepEqual(a._computeTerritory(player), b._computeTerritory(player), `${label}/${player}: ordered polygon, area, displayArea`);
      counts.territories++;
    }
    assert.deepEqual(a._captureReplayState(), saved, `${label}: scoring changed live state`);
    counts.positions++;
  };
  for (const rulesVersion of ["territory-v1", "territory-v2"]) {
    for (const boardShape of ["triangle", "hexagon"]) {
      for (const playerCount of [2, 3, 4, 5, 6]) {
        const options = { rulesVersion, boardShape, playerCount, gridSize: 5, deferTerritoryUpdates: true };
        // Custom connectivity roots deliberately differ from default corners.
        const shape = new Reference(options);
        options.initialPositions = Object.fromEntries(shape.activePlayers.map((p, i) => [p, shape.validPositions[i * 2 + 2]]));
        const a = new Current(options), b = new Reference(options);
        for (let turn = 0; turn < 24 && !a.gameOver; turn++) {
          compare(a, b, `${rulesVersion}/${boardShape}/${playerCount}/${turn}`);
          const moves = a.getLegalMoves(), attacks = moves.filter(move => move.isAttack);
          assert.deepEqual(moves, b.getLegalMoves());
          const candidates = attacks.length && turn % 2 === 0 ? attacks : moves;
          const selected = candidates[random(Math.max(1, candidates.length))];
          const before = [...a.grid.values()].filter(state => state % 2 === 1).length;
          assert.deepEqual(selected ? a.playMove(selected.point) : a.skipTurn(), selected ? b.playMove(selected.point) : b.skipTurn());
          if (selected?.isAttack) counts.attacks++;
          const after = [...a.grid.values()].filter(state => state % 2 === 1).length;
          if (selected && after < before + 1) counts.captures++;
        }
        if (!a.gameOver && playerCount > 2) assert.deepEqual(a.resignPlayer(), b.resignPlayer());
        while (!a.gameOver) assert.deepEqual(a.skipTurn(), b.skipTurn());
        compare(a, b, "terminal");
        counts.terminal++; counts.games++;
      }
    }
  }
  assert.ok(counts.attacks > 0 && counts.captures > 0);
}
for (const spec of specs) {
  const fixture = makeFrameFixture(Reference, spec);
  const state = fixture._captureReplayState();
  const current = new Current({ ...spec, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  current._restoreReplayState(state);
  const row = { name: spec.name, turn: state.turnCount, points: fixture.validPositions.length };
  if (profile) {
    row.methods = {};
    for (const name of ["_computeRawTerritory", "_bfsFromSource", "_getCoveredPoints", "_getWallSetKey", "_hasBoundaryCycle", "_getCanonicalTerritoryTransforms"]) {
      const original = fixture[name];
      const stats = row.methods[name] = { calls: 0, ms: 0 };
      fixture[name] = function(...args) {
        const start = performance.now();
        try { return original.apply(this, args); }
        finally { stats.calls++; stats.ms += performance.now() - start; }
      };
    }
  }
  const expected = fixture.activePlayers.map(player => fixture._computeTerritory(player));
  assert.deepEqual(current.activePlayers.map(player => current._computeTerritory(player)), expected, `${spec.name}: exact territories`);
  assert.deepEqual(current._captureReplayState(), state, `${spec.name}: territory computation mutated game`);
  if (verify) {
    assert.deepEqual(current.getSnapshot(), fixture.getSnapshot());
    for (const player of fixture.activePlayers) assert.deepEqual(current.getLegalMoves(player), fixture.getLegalMoves(player));
    const move = current.getLegalMoves()[0];
    current._addNode(move.point);
    const forbidden = current._computeStateHash(current._getNextPlayer());
    current._restoreReplayState(state);
    current.getSnapshot();
    current.historyHashes.add(forbidden); fixture.historyHashes.add(forbidden);
    assert.deepEqual(current.getSnapshot(), fixture.getSnapshot(), "same-revision history invalidation");
    assert.ok(!current.getLegalMoves().some(item => String(item.point) === String(move.point)));
    current._restoreReplayState(state); fixture._restoreReplayState(state);
    for (const method of ["_addNode", "_computeStateHash"]) {
      const original = current[method];
      current[method] = function(...args) { original.apply(this, args); throw new Error("injected"); };
      assert.throws(() => current._evaluateMove(move.point), /injected/);
      current[method] = original;
      assert.deepEqual(current._captureReplayState(), state, `${method}: exception rollback`);
    }
    const bfs = current._bfsFromSource;
    let bfsCalls = 0;
    current._bfsFromSource = function(...args) { bfsCalls++; const value = bfs.apply(this, args); if (bfsCalls === 2) throw new Error("injected bfs"); return value; };
    assert.throws(() => current.activePlayers.map(player => current._computeTerritory(player)), /injected bfs/);
    current._bfsFromSource = bfs;
    assert.deepEqual(current._captureReplayState(), state, "scoring exception changed live state");
    assert.deepEqual(current.activePlayers.map(player => current._computeTerritory(player)), expected, "scoring exception leaked cache");
    // A subsequent position must never reuse an obstacle map from this one.
    assert.deepEqual(current.playMove(move.point), fixture.playMove(move.point));
    assert.deepEqual(current.activePlayers.map(player => current._computeTerritory(player)), fixture.activePlayers.map(player => fixture._computeTerritory(player)));
    current._restoreReplayState(state); fixture._restoreReplayState(state);
    assert.deepEqual(current.activePlayers.map(player => current._computeTerritory(player)), expected, "restore leaked scoring cache");
  }
  if (benchmark) {
    row.samples = 9;
    const referenceTimes = [], currentTimes = [];
    const referenceLegal = [], currentLegal = [];
    for (let round = 0; round < row.samples + 2; round++) {
      for (const [engine, times, legalTimes] of (round % 2
        ? [[current, currentTimes, currentLegal], [fixture, referenceTimes, referenceLegal]]
        : [[fixture, referenceTimes, referenceLegal], [current, currentTimes, currentLegal]])) {
        let start = performance.now();
        const actual = engine.activePlayers.map(player => engine._computeTerritory(player));
        const elapsed = performance.now() - start;
        assert.deepEqual(actual, expected);
        start = performance.now(); engine.getLegalMoves(); const legalMs = performance.now() - start;
        if (round >= 2) { times.push(elapsed); legalTimes.push(legalMs); }
      }
    }
    row.territoryMs = { baselineMedian: median(referenceTimes), currentMedian: median(currentTimes), baseline: referenceTimes, current: currentTimes };
    row.legalMs = { baselineMedian: median(referenceLegal), currentMedian: median(currentLegal) };
  }
  report.cases.push(row);
  console.log(JSON.stringify(row));
}
await writeFile(new URL(profile ? "profile.json" : benchmark ? "benchmark.json" : "equivalence.json", output), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ status: report.status, hashes }));
