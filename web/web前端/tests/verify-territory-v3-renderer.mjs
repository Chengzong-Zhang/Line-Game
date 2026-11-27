import assert from "node:assert/strict";

class RecordingPath2D {
  constructor() {
    this.commands = [];
  }

  moveTo(x, y) { this.commands.push(["moveTo", x, y]); }
  lineTo(x, y) { this.commands.push(["lineTo", x, y]); }
  closePath() { this.commands.push(["closePath"]); }
}

class RecordingContext {
  constructor() {
    this.fills = [];
    this.strokes = [];
    this.commands = [];
    this.clips = 0;
  }

  save() {}
  restore() {}
  beginPath() { this.commands = []; }
  moveTo(x, y) { this.commands.push(["moveTo", x, y]); }
  lineTo(x, y) { this.commands.push(["lineTo", x, y]); }
  closePath() { this.commands.push(["closePath"]); }
  clip() { this.clips += 1; }
  fill(path) { this.fills.push(path); }
  stroke(path) { this.strokes.push(path); }
}

const previousPath2D = globalThis.Path2D;
globalThis.Path2D = RecordingPath2D;

try {
  const { default: Renderer } = await import(`../Renderer.js?v3-render-contract=${Date.now()}`);
  const context = new RecordingContext();
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    ctx: context,
    cacheTerritoryPaths: true,
    _territoryPaths: new Map(),
    _getPlayerStyle: (_player, part) => part,
  });
  const layout = {
    scale: 40,
    pointRadius: 6,
    offsetX: 20,
    offsetY: 30,
    territoryLineWidth: 2,
    guideLineWidth: 1,
    gridSize: 7,
    playerCount: 2,
    boardShape: "triangle",
  };
  const polygon = [[0, 0], [3, 0], [0, 3]];
  const renderPoints = [[1, 1], [2, 1]];
  const snapshot = (rulesVersion, territory) => ({
    rulesVersion,
    territoryPending: false,
    territories: { BLACK: territory },
  });
  const lastFill = () => context.fills.at(-1);

  // V3 displays the native polygon; discrete score points stay independent.
  renderer._drawTerritories(snapshot("territory-v3", { polygon, renderPoints, area: 2, displayArea: 3 }), layout);
  const firstPath = lastFill();
  assert.equal(firstPath.commands.filter(([name]) => name === "moveTo").length, 1);
  assert.equal(firstPath.commands.filter(([name]) => name === "lineTo").length, 2);
  assert.equal(context.clips, 0);
  const [mode, scale, pointRadius, offsetX, offsetY, cachedPoints] = JSON.parse(renderer._territoryPaths.get("BLACK").key);
  assert.equal(mode, "polygon");
  assert.deepEqual([scale, pointRadius, offsetX, offsetY], [40, 6, 20, 30]);
  assert.deepEqual(cachedPoints, polygon);
  renderer._drawTerritories(snapshot("territory-v3", { polygon, renderPoints: [[9, 9]], area: 1 }), layout);
  assert.equal(lastFill(), firstPath, "discrete score point changes do not change the polygon");
  renderer._drawTerritories(snapshot("territory-v3", { polygon, area: 2 }), { ...layout, offsetX: 21 });
  assert.notEqual(lastFill(), firstPath, "layout changes invalidate cached path");

  // Frozen v1/v2 rendering ignores renderPoints and traces the original single
  // polygon. Old V3 snapshots without the new field keep that fallback too.
  for (const rulesVersion of ["territory-v1", "territory-v2", "territory-v3"]) {
    const territory = { polygon, area: 3, displayArea: 3 };
    if (rulesVersion !== "territory-v3") territory.renderPoints = renderPoints;
    renderer._drawTerritories(snapshot(rulesVersion, territory), layout);
    const path = lastFill();
    assert.equal(path.commands.filter(([name]) => name === "moveTo").length, 1);
    assert.equal(path.commands.filter(([name]) => name === "lineTo").length, 2);
    assert.equal(path.commands.filter(([name]) => name === "closePath").length, 1);
    assert.equal(JSON.parse(renderer._territoryPaths.get("BLACK").key)[0], "polygon");
  }

  const fillsBeforeEmpty = context.fills.length;
  renderer._drawTerritories(snapshot("territory-v3", { polygon: null, renderPoints: [[1,1],[2,1]], area: 2 }), layout);
  renderer._drawTerritories(snapshot("territory-v1", { polygon: [[1,1],[2,1],[1,1]], area: 2 }), layout);
  assert.equal(context.fills.length, fillsBeforeEmpty, "open chains and zero-area contours are not colored");

  // Geometry updates replace the per-player entry instead of accumulating a
  // cache entry per board revision.
  const players = ["BLACK", "WHITE", "PURPLE", "GREEN", "ORANGE", "CYAN"];
  for (let revision = 0; revision < 50; revision += 1) {
    renderer._drawTerritories({
      rulesVersion: "territory-v3",
      territoryPending: false,
      territories: Object.fromEntries(players.map((player, index) => [player, {
        polygon: [[index, 0], [index + 1, 0], [index, 1]],
        renderPoints: [[index, revision % 5]],
        area: 1,
        displayArea: 1,
      }])),
    }, layout);
    assert.ok(renderer._territoryPaths.size <= players.length);
  }
  assert.deepEqual([...renderer._territoryPaths.keys()], players);

  console.log(JSON.stringify({
    status: "PASS",
    v3NativePolygon: true,
    legacyPolygonFallback: true,
    cacheKeyIncludesPointsAndLayout: true,
    maximumTerritoryPaths: renderer._territoryPaths.size,
  }));
} finally {
  if (previousPath2D === undefined) delete globalThis.Path2D;
  else globalThis.Path2D = previousPath2D;
}
