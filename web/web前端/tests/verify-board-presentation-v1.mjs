import assert from 'node:assert/strict';
import '../TopologyGameEngine.js';
import '../BoardView.js';
import { GameEngine, PLAYER_ORDER, getBoardPositions } from '../GameEngine.js';
import { Renderer } from '../Renderer.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { createSurfacePreset } from '../BoardPresets.js';
import { createDoubleTorusBoardDefinition, createDoubleSphereBoardDefinition } from '../RandomSurfaceBoard.js';
import { buildSurfaceCells, createDepthRenderer } from '../TopologySurface3D.js';
import { GEOMETRIC_RENDERER_THEME, GEOMETRIC_SURFACE_PALETTE, PRESENTATION_TOKENS } from '../PresentationTokens.js';
import { normalizeBoardPresentation, drawBoardSelection } from '../BoardPresentation.js';
import { boardLayout, drawBoard, hitPoint, toScreen } from '../../../wechat/minigame/src/board.js';
import { layoutTopologyBoard, drawTopologyBoard, hitTopologyVertex } from '../../../wechat/minigame/src/topology-board.js';
import { createSoftwareSurfaceRenderer } from '../../../wechat/minigame/src/topology-software-surface.js';
import { PLAYER_COLORS, PLAYER_CONTRAST_COLORS } from '../../../wechat/minigame/src/display.js';

function recordingContext() {
  const calls = [];
  const context = new Proxy({ calls, createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) }, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args) => calls.push({ op: key, args: key === 'putImageData' ? [] : args, color: context.strokeStyle, fillColor: context.fillStyle });
    },
  });
  // Exercise the rasterizer's minimal host path, which has no readback API.
  context.getImageData = undefined;
  return context;
}

function rendererFor(ctx) {
  return Object.assign(Object.create(Renderer.prototype), {
    canvas: { width: 640, height: 480 }, ctx, theme: { ...GEOMETRIC_RENDERER_THEME },
    _lastMeasuredWidth: 640, _lastMeasuredHeight: 480, _lastMeasuredDpr: 1,
    paddingRatio: .025, topInset: 0, _staticCtx: null, _hintCtx: null,
    _staticLayerKey: '', _lastRenderFingerprint: '', _pendingRafHandle: null,
    _renderCaches: new Map(), _boardPaths: new Map(), _territoryPaths: new Map(),
    cacheBoardPaths: false, cacheTerritoryPaths: false, hintPoint: null,
  });
}

function freezeTree(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(freezeTree);
  return value;
}

assert.deepEqual(normalizeBoardPresentation({ decorationLevel: 'invalid' }), { decorationLevel: 'full', motion: 'full' });
assert.deepEqual(normalizeBoardPresentation(null), { decorationLevel: 'full', motion: 'full' });
assert.deepEqual(normalizeBoardPresentation([]), { decorationLevel: 'full', motion: 'full' });
assert.deepEqual(normalizeBoardPresentation({ decorationLevel: 'off', reducedMotion: true }), { decorationLevel: 'off', motion: 'reduced' });

const definitions = ['cylinder', 'torus', 'mobius', 'tetrahedron', 'cone', 'sphere', 'klein-bottle']
  .map(kind => [kind, createSurfacePreset(kind, { gridSize: 7, width: 6, height: 6 })]);
definitions.push(['double-torus', createDoubleTorusBoardDefinition({ gridSize: 7 })]);
definitions.push(['double-sphere', createDoubleSphereBoardDefinition({ gridSize: 7 })]);
const fixtures = [
  ['triangle', new GameEngine({ gridSize: 9, playerCount: 2, rulesVersion: 'territory-v3' })],
  ['hexagon', new GameEngine({ gridSize: 9, playerCount: 6, boardShape: 'hexagon', rulesVersion: 'territory-v3' })],
  ['hexagon-15', new GameEngine({ gridSize: 9, playerCount: 15, boardShape: 'hexagon', rulesVersion: 'territory-v3',
    initialPositions: Object.fromEntries(PLAYER_ORDER.map((player, index) => [player, getBoardPositions(9, 15, 'hexagon')[index * 7]])) })],
  ['diamond', new GameEngine({ gridSize: 9, playerCount: 2, boardShape: 'diamond', rulesVersion: 'territory-v3' })],
  ...definitions.map(([name, boardDefinition]) => [name, new GameEngine({ boardDefinition })]),
  ['classic-terminal', new GameEngine({ gridSize: 5, playerCount: 2, rulesVersion: 'territory-v3' })],
  ['torus-terminal', new GameEngine({ boardDefinition: createSurfacePreset('torus', { width: 4, height: 4 }) })],
];
const identityContext = recordingContext();
const identityRenderer = rendererFor(identityContext);
const identityEngine = fixtures.find(([name]) => name === 'hexagon-15')[1];
const identitySnapshot = identityEngine.getSnapshot();
const identityData = identityRenderer._collectBoardData(identitySnapshot);
identityRenderer._drawNodes(identityData, identityRenderer._computeLayout(identitySnapshot));
const identityColors = identityContext.calls.filter(call => call.op === 'fill').map(call => call.fillColor);
assert.equal(new Set(identityColors).size, 15, 'all fifteen actual seats render distinct identity colors');
for (const player of PLAYER_ORDER) {
  assert.equal(identityRenderer._getPlayerStyle(player, 'Node'), GEOMETRIC_SURFACE_PALETTE[player].node, `${player} node identity`);
  assert.equal(identityRenderer._getPlayerStyle(player, 'Line'), GEOMETRIC_SURFACE_PALETTE[player].line, `${player} line identity`);
  assert.notEqual(identityRenderer._getPlayerStyle(player, 'TerritoryFill'), PRESENTATION_TOKENS.board.outline, `${player} territory identity`);
}
const miniIdentities = recordingContext();
drawBoard(miniIdentities, identitySnapshot, boardLayout(9, { x: 10, y: 10, width: 620, height: 460 }, 15, 'hexagon'),
  { display: { highContrast: true, territories: false, legalMoves: false } });
for (const player of PLAYER_ORDER) {
  assert.equal(PLAYER_COLORS[player], GEOMETRIC_SURFACE_PALETTE[player].node);
  assert.ok(miniIdentities.calls.some(call => call.op === 'fill' && call.fillColor === PLAYER_CONTRAST_COLORS[player]), `${player} actual high contrast node`);
}
for (let seat = 7; seat <= 15; seat++) {
  assert.ok(miniIdentities.calls.filter(call => call.op === 'fillText' && call.args[0] === String(seat)).length >= 2, `seat ${seat} has a high contrast node marker and root badge`);
}

const depthDraws = [];
let depthColor, depthVertices;
const gl = new Proxy({ POINTS: 1, LINES: 2, TRIANGLES: 3,
  getShaderParameter: () => true, getProgramParameter: () => true,
  getAttribLocation: () => 0, getUniformLocation: (_program, name) => name,
  uniform4fv: (_name, color) => { depthColor = color; },
  bufferData: (_kind, vertices) => { depthVertices = [...vertices]; },
  drawArrays: (mode, _offset, count) => { depthDraws.push({ mode, count, color: depthColor, vertices: depthVertices }); },
}, { get: (target, name) => target[name] ?? (() => ({})) });
const depthRenderer = createDepthRenderer({ getContext: () => gl });
assert.ok(depthRenderer);
depthRenderer.draw({ cells: [], nodes: [], lines: [
  { player: null, points: [[-1, -.5, 0], [1, -.5, 0]] },
  { player: 'BLACK', points: [[-1, .5, 0], [1, .5, 0]] },
] }, 320, 320, point => point, 1, {}, 1, { decorationLevel: 'off' });
assert.equal(depthDraws[0].mode, gl.LINES, 'actual grid remains a guide line');
assert.equal(depthDraws[1].mode, gl.TRIANGLES, 'real connections retain width on one-pixel WebGL implementations');
assert.equal(depthDraws[1].count, 6);
depthRenderer.destroy();
let hitsChecked = 0;
for (const [name, engine] of fixtures) {
  for (let turn = 0; turn < 4; turn++) {
    const moves = engine.getLegalMoves();
    if (moves.length) assert.equal(engine.playMove(moves[(turn * 3) % moves.length].point).success, true);
  }
  assert.equal(engine.skipTurn().success, true);
  if (name.endsWith('-terminal')) while (!engine.gameOver) assert.equal(engine.skipTurn().success, true);
  const snapshot = freezeTree(engine.getSnapshot());
  const before = structuredClone(snapshot), ruleState = serializeEngineState(engine);
  const legal = engine.getLegalMoves(), scores = engine.getScoreboard(), winner = engine.getWinner();
  const web = rendererFor(recordingContext());
  web.lastSnapshot = snapshot;
  const miniLayout = snapshot.isTopologyBoard
    ? layoutTopologyBoard(snapshot, { x: 10, y: 10, width: 620, height: 460 })
    : boardLayout(snapshot.gridSize, { x: 10, y: 10, width: 620, height: 460 }, snapshot.playerCount, snapshot.boardShape);
  const surface = snapshot.isTopologyBoard ? buildSurfaceCells(snapshot, 3) : null;
  let baselineHits, baselineMiniHits;
  const commandCounts = [];
  for (const decorationLevel of ['full', 'quiet', 'off']) for (const motion of ['full', 'reduced']) {
    const presentation = { decorationLevel, motion, gridDensity: decorationLevel === 'full' ? 3 : 1, decorativeSubdivisions: decorationLevel === 'full' ? 5 : 1 };
    web.presentation = normalizeBoardPresentation(presentation);
    web.ctx.calls.length = 0;
    web._doRender(snapshot, { force: true, skipResize: true });
    commandCounts.push(web.ctx.calls.length);
    const miniCtx = recordingContext();
    let hits, miniHits;
    if (snapshot.isTopologyBoard) {
      hits = snapshot.topology.viewBoard.pointCopies.map(copy => {
        const point = web.getPointPixelCoordinates(copy.id);
        return web.getTopologyHitVertexId(point.x, point.y);
      });
      miniHits = miniLayout.projected.pointCopies.map(copy => hitTopologyVertex(copy.x, copy.y, miniLayout));
      drawTopologyBoard(miniCtx, snapshot, miniLayout, { display: { presentation } });
      const renderer = createSoftwareSurfaceRenderer({ getContext: () => miniCtx });
      renderer.draw(surface, 80, 80, point => point, 1, {}, 1, presentation);
      renderer.destroy();
      assert.deepEqual(buildSurfaceCells(snapshot, 3), surface, `${name} tessellation and owner geometry`);
    } else {
      const points = engine.getValidPositions();
      hits = points.map(point => [web.getPointPixelCoordinates(point), web.getHitRadius()]);
      miniHits = points.map(point => hitPoint(...toScreen(point, miniLayout), miniLayout));
      drawBoard(miniCtx, snapshot, miniLayout, { display: { territories: true, legalMoves: true, presentation } });
    }
    if (!baselineHits) { baselineHits = hits; baselineMiniHits = miniHits; }
    assert.deepEqual(hits, baselineHits, `${name} Web actual-point hit mapping`);
    assert.deepEqual(miniHits, baselineMiniHits, `${name} Mini actual-point hit mapping`);
    hitsChecked += hits.length + miniHits.length;
    assert.deepEqual(snapshot, before, `${name} render snapshot, area and displayArea`);
    assert.deepEqual(serializeEngineState(engine), ruleState, `${name} complete engine state and history`);
    assert.deepEqual(engine.getLegalMoves(), legal, `${name} legal actions including PASS state`);
    assert.deepEqual(engine.getScoreboard(), scores, `${name} formal scores`);
    assert.equal(engine.getWinner(), winner, `${name} winner`);
  }
  assert.ok(commandCounts[0] > commandCounts.at(-1), `${name} decoration only changes draw commands`);
}

const selection = recordingContext();
drawBoardSelection(selection, [100, 100], 12);
assert.ok(selection.calls.some(call => call.op === 'setLineDash' && call.args[0].length), 'selection has an independent broken outline');
assert.ok(selection.calls.some(call => call.op === 'stroke' && call.color === PRESENTATION_TOKENS.board.selected), 'neutral selection outline survives blue/cyan identities');
const reduced = Object.assign(Object.create(Renderer.prototype), { presentation: { motion: 'reduced', decorationLevel: 'full' } });
assert.equal(reduced._hintMotionEnabled(), false);
console.log(JSON.stringify({ status: 'PASS', fixtures: fixtures.map(([name]) => name), combinationsPerFixture: 6, hitsChecked,
  coverage: ['complete engine state', 'legal actions', 'area/displayArea/winner', 'Web/Mini canonical hit mapping', 'fixed tessellation', 'isolated drafting commands', 'neutral selection', 'reduced hint motion'] }));
