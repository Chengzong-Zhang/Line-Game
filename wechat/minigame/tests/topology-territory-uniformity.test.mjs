import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { GameEngine } from '../src/core.js';
import { createSurfacePreset } from '../src/topology/BoardPresets.js';
import { buildTopologyTerritoryDisplay, pointInDisplayPolygon } from '../src/topology/TerritoryDisplay.js';
import { layoutTopologyBoard, drawTopologyBoard } from '../src/topology-board.js';
import { PLAYER_COLORS } from '../src/display.js';
import { PRESENTATION_TOKENS } from '../../../web/web前端/PresentationTokens.js';

function torusSnapshot() {
  const definition = createSurfacePreset('torus', { width: 8, height: 8 });
  definition.topology.movementStrategy = 'simple-rays-v5';
  definition.startingVertices = { BLACK: 'v:1,1', WHITE: 'v:2,2' };
  const engine = new GameEngine({ boardDefinition: definition, rulesVersion: 'surface-v1' });
  assert.equal(engine.playMove('v:5,1').success, true);
  assert.equal(engine.skipTurn().success, true);
  assert.equal(engine.playMove('v:1,5').success, true);
  const snapshot = engine.getSnapshot();
  assert.equal(snapshot.territories.BLACK.area, 61);
  return snapshot;
}

function recordingContext() {
  const fills = [], stack = [];
  return {
    fills, globalAlpha: 1,
    save() { stack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle }); },
    restore() { Object.assign(this, stack.pop()); },
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    stroke() {}, setLineDash() {}, arc() {}, fillText() {},
    fill() { fills.push({ alpha: this.globalAlpha, color: this.fillStyle }); },
  };
}

test('topology territory fills overlapping pieces once per owner and preserves snapshot', () => {
  const snapshot = torusSnapshot();
  const original = structuredClone(snapshot);
  const geometry = buildTopologyTerritoryDisplay(snapshot);
  assert(geometry.filter(part => part.player === 'BLACK').length > 100, 'real geometry includes overlapping contour and counted-face pieces');
  for (const cached of [false, true]) {
    const input = cached ? { ...snapshot, displayPolygons: geometry } : snapshot;
    const ctx = recordingContext();
    const layout = layoutTopologyBoard(input, { x: 0, y: 0, width: 1000, height: 700 });
    drawTopologyBoard(ctx, input, layout, { display: { legalMoves: false } });
    assert.equal(ctx.fills.filter(fill => fill.alpha === 0.2).length, 1,
      'all BLACK pieces share one alpha-composited fill, including Worker-provided geometry');
    assert.equal(ctx.globalAlpha, 1, 'territory transparency is scoped to its Canvas state');
  }
  assert.deepEqual(snapshot, original);
});

const canvasModule = path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@napi-rs/canvas/index.js');
test('native topology Canvas pixels are uniform across single and duplicate face coverage', { skip: !fs.existsSync(canvasModule) }, async () => {
  const { createCanvas } = await import(pathToFileURL(canvasModule).href);
  const snapshot = torusSnapshot();
  const pieces = buildTopologyTerritoryDisplay(snapshot);
  const copies = new Map(snapshot.topology.viewBoard.pointCopies.map(copy => [copy.id, copy]));
  for (const [width, height] of [[1000, 700], [700, 1000]]) for (const background of ['#ffffff', PRESENTATION_TOKENS.board.background]) {
    const canvas = createCanvas(width, height), ctx = canvas.getContext('2d');
    ctx.fillStyle = background; ctx.fillRect(0, 0, width, height);
    const reference = createCanvas(1, 1), referenceContext = reference.getContext('2d');
    referenceContext.fillStyle = background; referenceContext.fillRect(0, 0, 1, 1);
    referenceContext.globalAlpha = 0.2; referenceContext.fillStyle = PLAYER_COLORS.BLACK;
    referenceContext.fillRect(0, 0, 1, 1);
    const expected = [...referenceContext.getImageData(0, 0, 1, 1).data].join(',');
    const layout = layoutTopologyBoard(snapshot, { x: 0, y: 0, width, height });
    drawTopologyBoard(ctx, snapshot, layout, { display: { legalMoves: false } });
    const pixels = new Set(), coverage = new Set();
    for (const face of snapshot.topology.viewBoard.faces) {
      const center = [0, 1].map(axis => face.copyIds.reduce((sum, id) => sum + copies.get(id).coordinate[axis], 0) / 3);
      const matches = pieces.filter(piece => pointInDisplayPolygon(center, piece.polygon));
      if (!matches.length || matches.some(piece => piece.player !== 'BLACK')) continue;
      const x = (center[0] + center[1] / 2) * layout.scale + layout.viewOptions.offset[0];
      const y = center[1] * Math.sqrt(3) / 2 * layout.scale + layout.viewOptions.offset[1];
      pixels.add([...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data].join(','));
      coverage.add(matches.length);
    }
    assert(coverage.has(1) && coverage.has(2), 'sample both single and overlapping coverage away from path boundaries');
    assert.deepEqual([...pixels], [expected], 'every single/duplicate interior has exactly one shared-palette fill at the specified opacity');
  }
});
