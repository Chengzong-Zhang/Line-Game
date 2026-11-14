import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Reproduce the paired CPU measurements recorded for the geometric UI change.
// Example from the repository root
// node web/tools/measure-geometric-presentation.mjs --baseline <checkout> --output <receipt.json>
const candidateRoot = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const defaults = {
  baseline: path.join(candidateRoot, 'working/tmp/geometric-space-ui-20261114/baseline'),
  output: path.join(candidateRoot, 'working/tmp/geometric-board-20261114/paired-performance.json'),
};
const options = { ...defaults };
const args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 2) {
  const name = args[index];
  if (!['--baseline', '--output'].includes(name) || !args[index + 1]) {
    throw new Error('Usage: node web/tools/measure-geometric-presentation.mjs [--baseline <checkout>] [--output <receipt.json>]');
  }
  options[name.slice(2)] = path.resolve(args[index + 1]);
}

const baselineRoot = options.baseline;
const loadModule = (root, relative) => import(pathToFileURL(path.join(root, relative)).href);
await loadModule(candidateRoot, 'web/web前端/TopologyGameEngine.js');
await loadModule(candidateRoot, 'web/web前端/BoardView.js');
const { GameEngine, getBoardPositions, PLAYER_ORDER } = await loadModule(candidateRoot, 'web/web前端/GameEngine.js');
const { createSurfacePreset } = await loadModule(candidateRoot, 'web/web前端/BoardPresets.js');
const { createDoubleTorusBoardDefinition } = await loadModule(candidateRoot, 'web/web前端/RandomSurfaceBoard.js');
const { buildSurfaceCells } = await loadModule(candidateRoot, 'web/web前端/TopologySurface3D.js');
const baselineSurface = await loadModule(baselineRoot, 'wechat/minigame/src/topology-software-surface.js');
const candidateSurface = await loadModule(candidateRoot, 'wechat/minigame/src/topology-software-surface.js');
const baselineBoard = await loadModule(baselineRoot, 'wechat/minigame/src/board.js');
const candidateBoard = await loadModule(candidateRoot, 'wechat/minigame/src/board.js');

// Use the same bundled native Canvas runtime as the original measurement.
// LIFELINE_CANVAS_MODULE allows another installed copy to be selected.
const canvasModule = process.env.LIFELINE_CANVAS_MODULE
  || path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@napi-rs/canvas/index.js');
const { createCanvas } = await import(pathToFileURL(canvasModule).href);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const results = [];
const warmupRounds = 3;
const measuredRounds = 24;

function summarize(samples) {
  const sorted = [...samples].sort((left, right) => left - right);
  return {
    medianMs: sorted[Math.floor(sorted.length / 2)],
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
}

function measurePair(name, draws, metadata) {
  for (let round = 0; round < warmupRounds; round++) {
    draws.forEach(draw => draw(round));
  }
  const samples = [[], []];
  for (let round = 0; round < measuredRounds; round++) {
    const order = round % 2 ? [1, 0] : [0, 1];
    for (const index of order) {
      const start = performance.now();
      draws[index](round);
      samples[index].push(performance.now() - start);
    }
  }
  const result = {
    name,
    ...metadata,
    baseline: summarize(samples[0]),
    candidate: summarize(samples[1]),
    samplesMs: samples,
  };
  results.push(result);
  console.log(JSON.stringify(result));
}

function measureStandardBoard() {
  const positions = getBoardPositions(15, 15, 'hexagon');
  const initialPositions = Object.fromEntries(PLAYER_ORDER.map((player, index) => [
    player, positions[index * Math.floor(positions.length / 15)],
  ]));
  const engine = new GameEngine({
    gridSize: 15,
    playerCount: 15,
    boardShape: 'hexagon',
    initialPositions,
    rulesVersion: 'territory-v3',
  });
  for (let turn = 0; turn < 48 && !engine.gameOver; turn++) {
    const legal = engine.getLegalMoves();
    if (!legal.length) {
      engine.skipTurn();
      continue;
    }
    engine.playMove(legal[(turn * 7) % legal.length].point);
  }
  const snapshot = engine.getSnapshot();
  const canvases = [createCanvas(390, 620), createCanvas(390, 620)];
  const modules = [baselineBoard, candidateBoard];
  const initializers = modules.map((module, index) => {
    const start = performance.now();
    const layout = module.boardLayout(15, { x: 20, y: 40, width: 350, height: 520 }, 15, 'hexagon');
    module.drawBoard(canvases[index].getContext('2d'), snapshot, layout);
    return { layout, initialMs: performance.now() - start };
  });
  const draws = modules.map((module, index) => () => {
    module.drawBoard(canvases[index].getContext('2d'), snapshot, initializers[index].layout);
  });
  measurePair('mini-2d-N15-15players', draws, {
    gridSize: 15,
    players: 15,
    points: positions.length,
    edges: Object.values(snapshot.edges).reduce((sum, edges) => sum + edges.length, 0),
    territoryEnabled: true,
    initialMs: initializers.map(item => item.initialMs),
    snapshotSha256: hash(JSON.stringify(snapshot)),
  });

  const target = positions[Math.floor(positions.length / 2)];
  const hitTests = modules.map((module, index) => () => {
    const point = module.toScreen(target, initializers[index].layout);
    for (let count = 0; count < 100; count++) {
      module.hitPoint(...point, initializers[index].layout);
    }
  });
  measurePair('mini-hit-N15-15players', hitTests, { hitsPerSample: 100 });
}

function rotationForRound(round) {
  return ([x, y, z]) => {
    const yaw = 0.45 + round * 0.025;
    const pitch = -0.3;
    const a = x * Math.cos(yaw) - z * Math.sin(yaw);
    const b = x * Math.sin(yaw) + z * Math.cos(yaw);
    return [a, y * Math.cos(pitch) - b * Math.sin(pitch), y * Math.sin(pitch) + b * Math.cos(pitch)];
  };
}

function measureSurface(preset) {
  const definition = preset === 'torus'
    ? createSurfacePreset('torus', { width: 14, height: 14 })
    : createDoubleTorusBoardDefinition({ gridSize: 15 });
  if (preset === 'torus') {
    definition.topology.movementStrategy = 'simple-rays-v5';
    definition.startingVertices = { BLACK: 'v:1,1', WHITE: 'v:2,2' };
  }
  const engine = new GameEngine({ boardDefinition: definition, playerCount: 2 });
  if (preset === 'torus') {
    engine.playMove('v:11,1');
    engine.skipTurn();
    engine.playMove('v:1,11');
  } else {
    for (let turn = 0; turn < 12; turn++) {
      const moves = engine.getLegalMoves();
      if (moves.length) engine.playMove(moves[(turn * 3) % moves.length].point);
    }
  }
  const snapshot = engine.getSnapshot();
  const geometryStart = performance.now();
  const data = buildSurfaceCells(snapshot, 3);
  const geometryMs = performance.now() - geometryStart;
  const canvases = [createCanvas(320, 320), createCanvas(320, 320)];
  const renderers = [baselineSurface, candidateSurface].map((module, index) => (
    module.createSoftwareSurfaceRenderer(canvases[index])
  ));
  const initialMs = renderers.map(renderer => {
    const start = performance.now();
    renderer.draw(data, 320, 320, rotationForRound(0), 1, {}, 1);
    return performance.now() - start;
  });
  const draws = renderers.map(renderer => round => {
    const zoom = 1 + (round % 8) * 0.035;
    renderer.draw(data, 320, 320, rotationForRound(round), zoom, {}, 1,
      { decorationLevel: 'full', motion: 'full' });
  });
  const areas = Object.fromEntries(Object.entries(snapshot.territories).map(([player, territory]) => [
    player, { area: territory.area, displayArea: territory.displayArea },
  ]));
  measurePair(`software-${preset}-N15-rotate-zoom`, draws, {
    gridSize: 15,
    cells: data.cells.length,
    lines: data.lines.length,
    nodes: data.nodes.length,
    geometryMs,
    initialMs,
    territoryEnabled: true,
    areas,
    snapshotSha256: hash(JSON.stringify(snapshot)),
  });

  // These two profiles retain zoom 1. Compare each with its paired baseline,
  // because the full profile above uses a changing zoom sequence.
  for (const decorationLevel of ['quiet', 'off']) {
    const fixedZoomDraws = renderers.map(renderer => round => {
      renderer.draw(data, 320, 320, rotationForRound(round), 1, {}, 1,
        { decorationLevel, motion: 'reduced' });
    });
    measurePair(`software-${preset}-N15-${decorationLevel}`, fixedZoomDraws, { gridSize: 15 });
  }
  renderers.forEach(renderer => renderer.destroy());
}

measureStandardBoard();
measureSurface('torus');
measureSurface('double-torus');

const sourceFiles = [
  'wechat/minigame/src/board.js',
  'wechat/minigame/src/display.js',
  'wechat/minigame/src/topology-software-surface.js',
  'wechat/minigame/src/topology/TopologySurface3D.js',
  'web/web前端/PresentationTokens.js',
  'web/web前端/BoardPresentation.js',
];
const sourceHashes = Object.fromEntries(sourceFiles.map(relative => {
  const baselinePath = path.join(baselineRoot, relative);
  return [relative, {
    baseline: fs.existsSync(baselinePath) ? hash(fs.readFileSync(baselinePath)) : null,
    candidate: hash(fs.readFileSync(path.join(candidateRoot, relative))),
  }];
}));
const receipt = {
  baseline: baselineRoot === defaults.baseline ? '0d3e9e04' : null,
  baselineRoot,
  node: process.version,
  platform: process.platform,
  backend: '@napi-rs/canvas',
  warmup: warmupRounds,
  rounds: measuredRounds,
  order: 'alternating baseline/candidate',
  width3d: 320,
  height3d: 320,
  sourceHashes,
  softwareWorkingBuffersBytes: {
    baseline: 320 * 320 * 8,
    candidateCore: 320 * 320 * 8,
    candidateDecoration: 'sparse cached Uint32 index/color pairs; size follows fixed perimeter marks',
  },
  results,
};
fs.mkdirSync(path.dirname(options.output), { recursive: true });
fs.writeFileSync(options.output, `${JSON.stringify(receipt, null, 2)}\n`);
