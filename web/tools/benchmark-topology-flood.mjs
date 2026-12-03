// Node microbenchmarks. Times include the membership lookup or the scores of
// all seats. Board construction is outside the timed loop for every variant.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import '../web前端/TopologyGameEngine.js';
import GameEngine from '../web前端/GameEngine.js';
import { createDisplayContourFlood } from '../web前端/DisplayContourFlood.js';
import { createProductSurfacePreset } from '../web前端/ProductSurfacePresets.js';
import { validateTopologyReplayDocument } from '../web前端/ReplayCodec.js';
import { createTerritoryCalculator } from '../web前端/SurfaceTerritory.js';

const [baseline = '7198034', replay, ...continuations] = process.argv.slice(2);
async function oldModule(name) {
  const file = execFileSync('git', ['show', baseline + ':web/web前端/' + name],
    { cwd: new URL('.', import.meta.url) });
  return import('data:text/javascript;base64,' + file.toString('base64'));
}
const oldRows = (await oldModule('DisplayContourFlood.js')).createDisplayContourFlood;
const oldScore = (await oldModule('SurfaceTerritory.js')).computeTerritory;

function bench(methods, iterations) {
  const entries = Object.entries(methods);
  const times = Object.fromEntries(entries.map(([name]) => [name, []]));
  let expected;
  for (let round = 0; round < 23; round++) {
    for (let j = 0; j < entries.length; j++) {
      const [name, run] = entries[(round + j) % entries.length];
      let sum = 0;
      const start = performance.now();
      for (let i = 0; i < iterations; i++) sum += run(i);
      const us = (performance.now() - start) * 1000 / iterations;
      expected ??= sum;
      assert.equal(sum, expected, name);
      if (round >= 6) times[name].push(us);
    }
  }
  return Object.fromEntries(Object.entries(times).map(([name, values]) =>
    [name, +values.sort((a, b) => a - b)[8].toFixed(3)]));
}

for (const size of [5, 11, 25, 31]) {
  const engine = new GameEngine();
  engine.gridSize = size;
  engine.validPositions = [];
  engine.positionKeys = new Set();
  engine.grid = new Map();
  engine._initGrid();
  const rows = oldRows(engine), bounded = createDisplayContourFlood(engine);
  const cell = wall => engine._getCoveredPoints(wall);
  const switched = wall => wall.length <= 4 ? cell(wall) : bounded(wall);
  const ring = [[2,1],[1,2],[0,2],[0,1],[1,0],[2,0]];
  const shapes = {
    empty: [], one: [[0,0]], open3: [[0,0],[1,0],[1,1]],
    open5: ring.slice(1), closed6: ring,
    dense: engine.validPositions.filter(([x,y]) => (x*5+y*11)%7 < 4),
  };
  function translations(points) {
    const extent = Math.max(0, ...points.map(([x,y]) => x+y));
    return Array.from({length: 8}, (_, i) => {
      const dx = i % (size - extent), dy = (i * 3) % (size - extent - dx);
      return points.map(([x,y]) => [x+dx,y+dy]);
    });
  }
  const cases = Object.fromEntries(Object.entries(shapes).map(([name, points]) => [name, translations(points)]));
  cases.mixed = [cases.empty[0], cases.one[2], cases.open3[7], cases.open5[1],
    cases.closed6[6], cases.dense[0], cases.open3[3], cases.closed6[2]];
  for (const [shape, walls] of Object.entries(cases)) {
    const methods = {};
    for (const [name, flood] of Object.entries({ cell, rows, bounded, switched })) {
      methods[name] = i => {
        const result = flood(walls[i % walls.length]);
        return result.size + Number(result.has('1,1'));
      };
    }
    console.log(JSON.stringify({size, shape, medianUs: bench(methods, size < 12 ? 1024 : 256)}));
  }
}

function scoreGame(game, label) {
  const position = game._topologyPositionForTerritory();
  const before = player => oldScore(game.compiledBoard, position, player);
  const after = player => game._scoreSurfaceTerritory(position, player);
  for (const player of game.activePlayers) assert.deepEqual(after(player), before(player));
  const allSeats = score => () => game.activePlayers.reduce((total, player) => total + score(player).area, 0);
  const firstScore = () => {
    const score = createTerritoryCalculator(game.compiledBoard);
    return game.activePlayers.reduce((total, player) => total + score(position, player).area, 0);
  };
  console.log(JSON.stringify({label, turn: game.turnCount, samples: game.compiledBoard.sampleIds.length,
    scores: game.activePlayers.map(p => after(p).area),
    allSeatMedianUs: bench({ before: allSeats(before), prepared: allSeats(after), firstScore }, 64)}));
}
for (const gridSize of [5, 15]) {
  const board = createProductSurfacePreset('torus', { gridSize });
  scoreGame(new GameEngine({ boardDefinition: board, gridSize, playerCount: 2 }), 'torus-' + gridSize);
}
if (replay) {
  let game, verifiedPositions = 0;
  const checkScores = engine => {
    const position = engine._topologyPositionForTerritory();
    for (const player of engine.activePlayers) {
      assert.deepEqual(engine._scoreSurfaceTerritory(position, player), oldScore(engine.compiledBoard, position, player));
    }
    verifiedPositions++;
  };
  const result = await validateTopologyReplayDocument(JSON.parse(await readFile(replay, 'utf8')), {
    onValidatedState(engine) { game = engine; checkScores(game); },
  });
  assert.ok(result.success, result.reason);
  for (const id of continuations) {
    assert.ok(game.playMove(id).success, id);
    checkScores(game);
  }
  console.log(JSON.stringify({ verifiedPositions }));
  scoreGame(game, 'replay');
}
