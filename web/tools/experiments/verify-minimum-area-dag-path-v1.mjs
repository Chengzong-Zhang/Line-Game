import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { GameEngine } from '../../web前端/GameEngine.js';
import { minimumAreaDagPath, compareNativePathOrder, certifiesNativeMinimum } from './MinimumAreaDagPath.mjs';

const sources = [fileURLToPath(import.meta.url), fileURLToPath(new URL('./MinimumAreaDagPath.mjs', import.meta.url)),
  fileURLToPath(new URL('../../web前端/GameEngine.js', import.meta.url))];
const hash = data => createHash('sha256').update(data).digest('hex');
const hashes = async () => Object.fromEntries(await Promise.all(sources.map(async path => [path, hash(await readFile(path))])));

if (isMainThread) {
  const output = process.argv[2]; assert(output, 'An explicit fresh receipt path is required');
  const before = await hashes(), started = performance.now(), worker = new Worker(new URL(import.meta.url));
  const result = await new Promise(resolve => {
    let settled = false;
    const finish = value => { if (settled) return; settled = true; clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => finish({ status: 'INCOMPLETE_EXTERNAL_WALL_LIMIT' }), 12000);
    worker.once('message', finish); worker.once('error', error => finish({ status: 'FAIL', error: error.stack }));
    worker.once('exit', code => finish({ status: 'FAIL_WORKER_EXIT', code }));
  });
  await worker.terminate(); const after = await hashes(); assert.deepEqual(after, before);
  const receipt = { schema: 'lifeline-minimum-area-dag-path-oracle-v1', ...result,
    elapsedMs: performance.now() - started, externalWallLimitMs: 12000, sourceHashes: before,
    command: process.argv, limits: ['Isolated finite-family certificate tests, not engine integration, complete leaf speed, or AI strength.'] };
  await writeFile(output, `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx' });
  console.log(JSON.stringify(receipt)); if (!String(receipt.status).startsWith('PASS_')) process.exitCode = 1;
} else {
  let families = 0, refused = 0, pathsChecked = 0, candidatesChecked = 0, assertions = 0, tieFamilies = 0, nativeCertificates = 0;
  const pickArea = polygon => {
    let sum = 0;
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length]; sum += a[0] * b[1] - a[1] * b[0];
    }
    return (Math.abs(sum) + polygon.length) / 2 + 1;
  };
  const proofHashes = [], countPaths = (bfs, source, target) => {
    const memo = new Map([[source, 1]]), visit = v => {
      if (!memo.has(v)) memo.set(v, (bfs.pred[v] ?? []).reduce((sum, p) => sum + visit(p), 0));
      return memo.get(v);
    }; return visit(target);
  };
  for (const shape of ['triangle', 'hexagon']) for (const d of [1, 2, 3, 4]) for (const offset of [1, 2]) {
    const size = 2 * (offset + d) + 2;
    if (size > 15) continue;
    const engine = new GameEngine({ gridSize: size, playerCount: shape === 'triangle' ? 3 : 4,
      boardShape: shape, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
    // Hex coordinates occupy a diagonal band. Translate the whole rectangle
    // and its fixed outside arc into that band, without changing edge order.
    const shift = shape === 'hexagon' ? size + 1 - 2 * offset : 0;
    const s = [offset + shift, offset], t = [offset + d + shift, offset + d];
    const index = point => engine._keyToIdx.get(point.join(',')), source = index(s), target = index(t);
    const arc = [t];
    arc.push([t[0] + 1, t[1]]);
    for (let y = t[1] - 1; y >= s[1] - 1; y--) arc.push([t[0] + 1, y]);
    for (let x = t[0]; x >= s[0]; x--) arc.push([x, s[1] - 1]);
    arc.push(s);
    assert(arc.every(point => index(point) !== undefined));
    for (let mask = 0; mask < 12; mask++) {
      const obstacles = new Set();
      for (let y = s[1]; y <= t[1]; y++) for (let x = s[0]; x <= t[0]; x++) {
        if ((x === s[0] && y === s[1]) || (x === t[0] && y === t[1])) continue;
        if (mask && ((x * 17 + y * 31 + mask * 13) % 11) < mask % 4) obstacles.add(index([x, y]));
      }
      const bfs = engine._bfsFromSource(source, obstacles);
      if (mask % 2) for (const row of bfs.pred) row?.reverse();
      for (const direction of [1, -1]) {
        const arcIndices = (direction === 1 ? arc : [...arc].reverse()).map(index);
        const result = minimumAreaDagPath(engine.validPositions, bfs, source, target, arcIndices, { direction });
        if (!result) { refused++; continue; }
        const expectedCount = countPaths(bfs, source, target); assert(expectedCount <= 4096, 'Oracle family unexpectedly large');
        let minimum = Infinity, earliest = null, ties = 0, ordinal = 0, nativeMinimum = Infinity, nativeEarliest = null, chosenNativeArea = null;
        for (const path of engine._iterateReconstructedPaths(bfs, source, target)) {
          const polygon = direction === 1 ? [...path, ...arc.slice(1, -1)] : [...arc].reverse().concat(path.slice(1, -1).reverse());
          assert.equal(engine._hasBoundaryCycle(polygon), true);
          const nativeArea = engine._getCoveredPoints(polygon).size, area = pickArea(polygon);
          assert(nativeArea >= area, 'Native vertex-wall coverage must contain the simple polygon lattice points');
          if (nativeArea < nativeMinimum) { nativeMinimum = nativeArea; nativeEarliest = path.map(index); }
          if (JSON.stringify(path.map(index)) === JSON.stringify(result.path)) chosenNativeArea = nativeArea;
          if (area < minimum) { minimum = area; earliest = path.map(index); ties = 1; }
          else if (area === minimum) ties++;
          ordinal++; candidatesChecked++;
        }
        assert.equal(ordinal, expectedCount); assert.equal(result.minimumPickCoveredPoints, minimum);
        assert.deepEqual(result.path, earliest); assert.equal(result.perimeter, arc.length - 1 + bfs.dist[target]);
        if (certifiesNativeMinimum(result, chosenNativeArea)) {
          assert.equal(chosenNativeArea, nativeMinimum); assert.deepEqual(result.path, nativeEarliest); nativeCertificates++;
        }
        assert.equal(compareNativePathOrder(result, result), 0);
        families++; pathsChecked += ordinal; tieFamilies += Number(ties > 1);
        proofHashes.push(hash(JSON.stringify({ shape, d, offset, mask, direction, result, ordinal, minimum })));
      }
    }
    const bfs = engine._bfsFromSource(source, new Set()), arcIndices = arc.map(index), sentinel = new Error('deadline');
    assert.throws(() => minimumAreaDagPath(engine.validPositions, bfs, source, target, arcIndices, { check() { throw sentinel; } }), error => error === sentinel); assertions++;
    assert.equal(minimumAreaDagPath(engine.validPositions, bfs, source, target, [...arcIndices, source]), null); assertions++;
    assert.equal(minimumAreaDagPath(engine.validPositions, bfs, source, target, arcIndices, { direction: 0 }), null); assertions++;
    const broken = { dist: bfs.dist, pred: bfs.pred.map(row => row ? [...row] : null) }; broken.pred[target] = [target];
    assert.equal(minimumAreaDagPath(engine.validPositions, broken, source, target, arcIndices), null); assertions++;
  }
  // A simple polygon may have extra graph-wall closures outside its geometric
  // interior. This real native flood counterexample must refuse certification.
  const horse = new GameEngine({ gridSize: 15, playerCount: 3, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
  const index = point => horse._keyToIdx.get(point.join(','));
  const arc = [[5,4],[5,3],[4,3],[3,4],[3,5],[4,5],[4,6],[3,6],[2,6],[2,5],[2,4],[3,3],[4,2],[5,2],[6,2],[6,3],[6,4]];
  const source = index([6,4]), target = index([5,4]), bfs = horse._bfsFromSource(source, new Set());
  const certificate = minimumAreaDagPath(horse.validPositions, bfs, source, target, arc.map(index)); assert(certificate);
  const polygon = [...certificate.path.map(i => horse.validPositions[i]), ...arc.slice(1, -1)];
  const nativeArea = horse._getCoveredPoints(polygon).size;
  assert.equal(certificate.minimumPickCoveredPoints, 17); assert.equal(nativeArea, 18);
  assert.equal(certifiesNativeMinimum(certificate, nativeArea), false);
  assert.equal(certifiesNativeMinimum(certificate, null), false); assertions += 4;
  assert(families >= 100 && pathsChecked > families);
  parentPort.postMessage({ status: 'PASS_EXACT_MINIMUM_PICK_DAG_AND_CONDITIONAL_NATIVE_CERTIFICATE', families, refused, pathsChecked,
    candidatesChecked, tieFamilies, nativeCertificates, exteriorPocket: { pickArea: 17, nativeArea, shortcutRefused: true },
    rejectionAndDeadlineAssertions: assertions, proofHash: hash(JSON.stringify(proofHashes)) });
}
