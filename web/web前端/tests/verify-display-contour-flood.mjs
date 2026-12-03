import assert from 'node:assert/strict';
import GameEngine from '../GameEngine.js';
import { createDisplayContourFlood } from '../DisplayContourFlood.js';

// The display workspace can exceed the playable grid size. Build its indices
// through the same lattice constructor, including the signed high bit at 32.
function workspace(size) {
  const engine = new GameEngine();
  engine.gridSize = size;
  engine.validPositions = [];
  engine.positionKeys = new Set();
  engine.grid = new Map();
  engine._initGrid();
  return engine;
}

let comparisons = 0;
function compare(engine, flood, wall) {
  const reference = engine._getCoveredPoints(wall);
  const result = flood(wall);
  assert.equal(result.size, reference.size);
  for (const key of engine.positionKeys) assert.equal(result.has(key), reference.has(key), key);
  assert.equal(result.has('off-board'), false);
  comparisons++;
  return result;
}

const small = workspace(4), smallFlood = createDisplayContourFlood(small);
for (let mask = 0; mask < 2 ** small.validPositions.length; mask++) {
  compare(small, smallFlood, small.validPositions.filter((_, i) => mask & (1 << i)));
}
const board = workspace(12), flood = createDisplayContourFlood(board);
const directions = [[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
const ring = directions.map(([x,y]) => [4+x,4+y]);
assert.equal(compare(board, flood, [...ring, ...ring, [0,0], [1,0]]).has('4,4'), true,
  'a closed pocket survives duplicates and a disconnected open line');
for (let i = 0; i < ring.length; i++) {
  assert.equal(compare(board, flood, ring.filter((_, j) => i !== j)).has('4,4'), false);
}
const looseRing = directions.map(([x,y]) => [4+2*x,4+2*y]);
assert.equal(compare(board, flood, looseRing).has('4,4'), false, 'escape can require a turn');
let seed = 20261203;
for (const size of [5, 15, 25, 31, 32]) {
  const engine = workspace(size), flood = createDisplayContourFlood(engine);
  const full = compare(engine, flood, engine.validPositions);
  compare(engine, flood, [[32, 0], [-1, 1], [0, size]]);
  for (let i = 0; i < 60; i++) {
    const wall = engine.validPositions.filter(() => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % 100 < (i * 7) % 100;
    });
    compare(engine, flood, wall);
  }
  for (const key of engine.positionKeys) assert.equal(full.has(key), true, 'earlier results remain detached');
}
assert.equal(createDisplayContourFlood(workspace(33)), null);
assert.equal(createDisplayContourFlood(new GameEngine({ boardShape: 'diamond' })), null);
console.log(`PASS ${comparisons} wall sets, all valid cells and detached coverage snapshots`);
