import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import '../TopologyGameEngine.js';
import { GameEngine } from '../GameEngine.js';
import { createSurfacePreset } from '../BoardPresets.js';
import { Renderer } from '../Renderer.js';
import { buildTopologyTerritoryDisplay, pointInDisplayPolygon } from '../TerritoryDisplay.js';
import { buildTopologyTerritoryDisplay as buildNativeDisplay } from '../../../wechat/minigame/src/topology/TerritoryDisplay.js';
import { buildSurfaceCells as webSurfaceCells } from '../TopologySurface3D.js';
import { buildSurfaceCells as nativeSurfaceCells } from '../../../wechat/minigame/src/topology/TopologySurface3D.js';
import { sphereSeamTriangleFixture } from './fixtures/topology-round4-territory-fixtures.mjs';
import { notchScreenshotFixture } from './fixtures/topology-round3-visual-fixtures.mjs';

const definition = createSurfacePreset('torus', { width: 8, height: 8 });
definition.topology.movementStrategy = 'simple-rays-v5';
definition.startingVertices = { BLACK: 'v:1,1', WHITE: 'v:2,2' };
const game = new GameEngine({ boardDefinition: definition });
assert.equal(game.playMove('v:5,1').success, true);
assert.equal(game.skipTurn().success, true);
assert.equal(game.playMove('v:1,5').success, true);
const torus = game.getSnapshot();
assert.equal(torus.territories.BLACK.area, 61);

for (const snapshot of [torus, notchScreenshotFixture(), sphereSeamTriangleFixture('sphere'), sphereSeamTriangleFixture('tetrahedron')]) {
  const before = structuredClone(snapshot);
  const pieces = buildTopologyTerritoryDisplay(snapshot);
  assert.deepEqual(buildNativeDisplay(snapshot), pieces, 'native Worker and Web geometry have identical owner polygons');
  const webCells = webSurfaceCells(snapshot, 2), nativeCells = nativeSurfaceCells(snapshot, 2);
  assert.deepEqual(nativeCells.cells, webCells.cells, 'the two 3D models agree on every sampled owner and face');
  const fills = [];
  const ctx = { save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    fill() { fills.push(this.fillStyle); } };
  const renderer = Object.assign(Object.create(Renderer.prototype), { ctx,
    _getPlayerStyle(player) { return player; },
  });
  renderer._drawTopologyTerritories(snapshot, { runtime: { buildTopologyTerritoryDisplay } }, { scale: 30, offsetX: 20, offsetY: 20 });
  assert.deepEqual(fills.sort(), [...new Set(pieces.map(piece => piece.player))].sort(), 'Web composites each owner once');
  assert.deepEqual(snapshot, before, '2D and 3D drawing preserve rules, formal scores, and paths');
}

const canvasModule = path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@napi-rs/canvas/index.js');
if (fs.existsSync(canvasModule)) {
  const { createCanvas } = await import(pathToFileURL(canvasModule).href);
  const canvas = createCanvas(1000, 700), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const renderer = Object.assign(Object.create(Renderer.prototype), { ctx,
    _getPlayerStyle() { return 'rgba(53,120,212,0.2)'; },
  });
  const layout = { scale: 65, offsetX: 50, offsetY: 60 };
  renderer._drawTopologyTerritories(torus, { runtime: { buildTopologyTerritoryDisplay } }, layout);
  const pieces = buildTopologyTerritoryDisplay(torus);
  const copies = new Map(torus.topology.viewBoard.pointCopies.map(copy => [copy.id, copy]));
  const colors = new Set(), counts = new Set();
  for (const face of torus.topology.viewBoard.faces) {
    const center = [0, 1].map(axis => face.copyIds.reduce((sum, id) => sum + copies.get(id).coordinate[axis], 0) / 3);
    const matches = pieces.filter(piece => pointInDisplayPolygon(center, piece.polygon));
    if (!matches.length || matches.some(piece => piece.player !== 'BLACK')) continue;
    const [x, y] = renderer._gridToPixel(...center, layout);
    colors.add([...ctx.getImageData(x, y, 1, 1).data].join(','));
    counts.add(matches.length);
  }
  assert(counts.has(1) && counts.has(2), 'the legal torus fixture covers both overlap cases');
  assert.deepEqual([...colors], ['215,228,246,255'], 'Web owner interiors retain uniform opacity');
  console.log('PASS actual Canvas pixels for Web owner batches');
} else {
  console.log('SKIP actual Canvas pixels because the optional native Canvas runtime is unavailable');
}
console.log('PASS Web/Mini geometry and 3D owner parity, torus/sphere/tetrahedron/notch, single owner fills, and immutable rule state');
