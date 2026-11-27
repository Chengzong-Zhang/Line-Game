import assert from "node:assert/strict";
import "../TopologyGameEngine.js";
import { GameEngine } from "../GameEngine.js";
import { createSurfacePreset } from "../BoardPresets.js";
import { buildTopologyTerritoryDisplay, pointInDisplayPolygon } from "../TerritoryDisplay.js";
import { buildSurfaceCells } from "../TopologySurface3D.js";
import { Renderer } from "../Renderer.js";
import { projectBoard } from "../BoardView.js";
import { computeTerritory } from "../SurfaceTerritory.js";

const planarDefinition = createSurfacePreset("cylinder", {width:5,height:5});
planarDefinition.seamPairs = [];
const game = new GameEngine({boardDefinition:planarDefinition});
const snap = game.getSnapshot();
const copies = snap.topology.viewBoard.pointCopies;
const at = (x,y) => copies.find((c) => c.coordinate[0] === x && c.coordinate[1] === y);
const set = (points, state) => { for (const p of points) snap.boardStates[at(...p).canonicalVertexId] = state; };
const clear = () => { for (const id of Object.keys(snap.boardStates)) snap.boardStates[id] = 0; };
const ring = [[3,2],[2,3],[1,3],[1,2],[2,1],[3,1]];
clear();
set(ring, 2); set([ring[0],ring[2],ring[4]], 1);
const before = structuredClone(snap.territories);
const got = buildTopologyTerritoryDisplay(snap).filter(p => p.player === "BLACK");
assert.ok(got.length > 0, "a closed local region receives clipped face pieces");
const native = new GameEngine({gridSize:13});
const shift = ([x,y]) => [x+1,y+1];
const reference = native._computeRawTerritory([ring[0],ring[2],ring[4]].map(shift), [ring[1],ring[3],ring[5]].map(shift), [], {requireClosedRegion:true});
assert.ok(pointInDisplayPolygon(shift([2.1,2.1]), reference.polygon), "native contour remains the candidate");
assert.ok(got.some(piece => pointInDisplayPolygon([2.1,2.1], piece.polygon)), "candidate survives on genuine faces");
assert.deepEqual(snap.territories, before, "display never changes official scoring");
assert.ok(buildSurfaceCells(snap, 3).cells.some(c => c.player === "BLACK"), "3D samples the same contour");
// The native tightening preserves this notch; replacing it with a convex
// hull would incorrectly paint the indicated part of the indentation.
clear();
const concave = [[1,1],[2,1],[3,1],[3,2],[3,3],[2,3],[2,2],[1,2]];
set(concave, 1);
const concaveDisplay = buildTopologyTerritoryDisplay(snap);
const concaveNative = native._computeRawTerritory(concave.map(shift), [], [], {requireClosedRegion:true});
assert.equal(pointInDisplayPolygon(shift([1.25,2.75]), concaveNative.polygon), false);
assert.equal(concaveDisplay.some(piece => pointInDisplayPolygon([1.25,2.75], piece.polygon)), false, "concavity is not replaced by a convex hull");
// Remove all faces incident to the center while retaining the ring and its
// outer face edges. Round 4 clips the candidate to the remaining board faces.
clear(); set(ring,2); set([ring[0],ring[2],ring[4]],1);
const holeSnap = structuredClone(snap);
const centerCopy = at(2,2).id;
holeSnap.topology.viewBoard.faces = holeSnap.topology.viewBoard.faces.filter(f => !f.copyIds.includes(centerCopy));
const offBoard = buildTopologyTerritoryDisplay(holeSnap);
assert.ok(!offBoard.some(piece => pointInDisplayPolygon([2.1,2.1], piece.polygon)), "missing face is not painted");
assert.deepEqual(holeSnap.territories, before, "missing-face display does not add score samples");
for (const size of [5, 9, 15]) {
  const largeDefinition = createSurfacePreset("cylinder", {gridSize:size});
  largeDefinition.seamPairs = [];
  const largeSnapshot = new GameEngine({boardDefinition:largeDefinition}).getSnapshot();
  const copyAt = (x,y) => largeSnapshot.topology.viewBoard.pointCopies.find(c => c.coordinate[0] === x && c.coordinate[1] === y);
  const offset = size - 5;
  const shiftedRing = ring.map(([x,y]) => [x+offset,y+offset]);
  for (const id of Object.keys(largeSnapshot.boardStates)) largeSnapshot.boardStates[id] = 0;
  shiftedRing.forEach((point,index) => {largeSnapshot.boardStates[copyAt(...point).canonicalVertexId] = index % 2 ? 2 : 1;});
  const result = buildTopologyTerritoryDisplay(largeSnapshot);
  assert.ok(result.length > 0, `${size}×${size} atlas receives the clipped native contour`);
  assert.ok(result.some(piece => pointInDisplayPolygon([2.1+offset,2.1+offset], piece.polygon)));
  const absent = structuredClone(largeSnapshot);
  const missing = copyAt(2+offset,2+offset).id;
  absent.topology.viewBoard.faces = absent.topology.viewBoard.faces.filter(f => !f.copyIds.includes(missing));
  const outsideDisplay = buildTopologyTerritoryDisplay(absent);
  assert.ok(!outsideDisplay.some(piece => pointInDisplayPolygon([2.1+offset,2.1+offset], piece.polygon)), `${size}×${size} excludes a missing patch`);
  assert.deepEqual(absent.territories, largeSnapshot.territories);
}
clear(); set([[1,2],[2,2],[3,2]], 2); set([[1,2],[3,2]], 1);
assert.equal(buildTopologyTerritoryDisplay(snap).length, 0, "line has no filled area");
assert.equal(buildSurfaceCells(snap, 2).cells.some(c => c.player), false, "3D line has no colored cells");
clear(); set(ring,2); set([ring[0],ring[2],ring[4]],1); set([[2,2]],3);
assert.equal(buildTopologyTerritoryDisplay(snap).length, 0, "enemy hole does not receive a made-up solid polygon");
clear(); set([[0,2],[1,2],[4,2]],2); set([[0,2],[4,2]],1);
assert.equal(buildTopologyTerritoryDisplay(snap).length, 0, "a seam crossing line cannot become an across-chart polygon");
clear();
const roots = [at(1,1).canonicalVertexId, at(2,1).canonicalVertexId];
set([[1,1],[2,1]], 1);
snap.initialPositions = {BLACK: roots[0]};
snap.topology.startingRoots = {BLACK: roots};
const model = buildSurfaceCells(snap, 1);
assert.equal(model.nodes.filter(node => node.player === "BLACK" && node.start).length, 2, "3D marks all roots");
const projected = projectBoard(snap.topology.viewBoard);
const byCanonicalVertex = new Map();
for (const copy of projected.pointCopies) byCanonicalVertex.set(copy.canonicalVertexId, [...(byCanonicalVertex.get(copy.canonicalVertexId) ?? []), copy]);
const arcs = [];
const ctx = new Proxy({}, {get: (target, key) => target[key] ?? ((...args) => {if (key === "arc") arcs.push(args);}), set: (target,key,value) => (target[key] = value, true)});
const renderer = Object.assign(Object.create(Renderer.prototype), {ctx, _getPlayerStyle: () => "blue"});
renderer._drawTopologyStartingPoints(snap, {byCanonicalVertex}, {lineWidth:3, pointRadius:5});
assert.equal(arcs.length, 2, "2D marks all roots");
// A disk straddling a seam, an annular band, and a Möbius seam use the
// canonical flood component rather than choosing an arbitrary atlas outside.
for (const name of ["torus", "mobius"]) {
  const surfaceGame = new GameEngine({boardDefinition:createSurfacePreset(name,{width:5,height:5})});
  const board = surfaceGame.compiledBoard, surfaceSnap = surfaceGame.getSnapshot();
  const copyAt = (x,y) => surfaceSnap.topology.viewBoard.pointCopies.find(c => c.coordinate[0] === x && c.coordinate[1] === y);
  const center = copyAt(0,2).canonicalVertexId;
  const ringIds = board.canonicalAdjacency[center];
  const enemy = board.sampleIds.find(id => id !== center && !ringIds.includes(id));
  const result = computeTerritory(board, {ownedSampleIdsByPlayer:{BLACK:ringIds, WHITE:[enemy]}}, "BLACK");
  assert.ok(result.enclosedSampleIds.includes(center), `${name} flood recognizes the seam disk`);
  surfaceSnap.territories = {BLACK:{area:result.area, renderPoints:[...result.ownedSampleIds,...result.enclosedSampleIds], components:result.components}};
  for (const id of Object.keys(surfaceSnap.boardStates)) surfaceSnap.boardStates[id] = ringIds.includes(id) ? 2 : id === enemy ? 3 : 0;
  const beforeArea = surfaceSnap.territories.BLACK.area;
  const disk = buildTopologyTerritoryDisplay(surfaceSnap);
  assert.ok(disk.length >= 3, `${name} seam disk has visible local faces`);
  assert.ok(disk.every(face => face.kind === "face" && face.polygon.every((p,i) => {
    const q = face.polygon[(i+1)%3]; return Math.max(Math.abs(p[0]-q[0]), Math.abs(p[1]-q[1])) <= 1;
  })), "no long screen chord across a seam");
  assert.equal(surfaceSnap.territories.BLACK.area, beforeArea);
  assert.ok(buildSurfaceCells(surfaceSnap,2).cells.some(c => c.player === "BLACK"));
  const drawCalls = [];
  const drawContext = new Proxy({}, {get: (target, key) => target[key] ?? ((...args) => drawCalls.push([key,...args])), set: (target,key,value) => (target[key] = value, true)});
  const displayRenderer = Object.assign(Object.create(Renderer.prototype), {ctx:drawContext, _getPlayerStyle: () => "blue"});
  displayRenderer._drawTopologyTerritories(surfaceSnap, {}, {scale:1, offsetX:0, offsetY:0, territoryLineWidth:1});
  assert.equal(drawCalls.filter(call => call[0] === "fill").length, 1, "surface faces are filled together");
  // Enemy occupying the disk removes the counted component.
  const blocked = computeTerritory(board, {ownedSampleIdsByPlayer:{BLACK:ringIds, WHITE:[center]}}, "BLACK");
  assert.ok(!blocked.enclosedSampleIds.includes(center));
  surfaceSnap.territories.BLACK = {area:blocked.area, renderPoints:[...blocked.ownedSampleIds,...blocked.enclosedSampleIds], components:blocked.components};
  assert.ok(!buildTopologyTerritoryDisplay(surfaceSnap).some(face => pointInDisplayPolygon(copyAt(0,2).coordinate, face.polygon)));
  if (name === "torus") {
    const walls = [...new Set([1,3].flatMap(y => Array.from({length:5},(_,x) => copyAt(x,y).canonicalVertexId)))];
    const outside = copyAt(2,4).canonicalVertexId;
    const band = computeTerritory(board, {ownedSampleIdsByPlayer:{BLACK:walls, WHITE:[outside]}}, "BLACK");
    assert.ok(band.enclosedSampleIds.includes(copyAt(2,2).canonicalVertexId));
    surfaceSnap.territories.BLACK = {area:band.area, renderPoints:[...band.ownedSampleIds,...band.enclosedSampleIds], components:band.components};
    const bandFaces = buildTopologyTerritoryDisplay(surfaceSnap);
    assert.ok(bandFaces.some(face => pointInDisplayPolygon([2.2,2.2], face.polygon)), "the separated torus band is visible");
    assert.ok(!bandFaces.some(face => pointInDisplayPolygon([2.2,4.2], face.polygon)), "enemy side remains unpainted");
  }
}
console.log("territory display: PASS (native contour, concavity, outside-board display, line, hole, seam disks, band and scoring isolation)");
