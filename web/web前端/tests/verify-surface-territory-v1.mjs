import assert from "node:assert/strict";
import { computeTerritory, createTerritoryCalculator } from "../SurfaceTerritory.js";

const graph = (sampleIds, links, boundary = []) => ({
  sampleIds,
  sampleAdjacency: Object.fromEntries(sampleIds.map((id) => [id, []])),
  realBoundarySampleIds: boundary,
});

const connect = (board, left, right) => {
  board.sampleAdjacency[left].push(right);
  board.sampleAdjacency[right].push(left);
  return board;
};

const ring = graph(["n0", "n1", "n2", "n3", "n4", "n5", "center"], [], ["n0", "n1", "n2", "n3", "n4", "n5"]);
for (let index = 0; index < 6; index += 1) {
  connect(ring, "n" + index, "n" + ((index + 1) % 6));
  connect(ring, "n" + index, "center");
}
const ringPosition = { ownedSampleIdsByPlayer: { BLACK: ["n0", "n1", "n2", "n3", "n4", "n5"] } };
const safeDonut = computeTerritory(ring, ringPosition, "BLACK");
assert.equal(safeDonut.area, 7);
assert.deepEqual(safeDonut.enclosedSampleIds, ["center"]);
const occupiedDonut = computeTerritory(ring, {
  ownedSampleIdsByPlayer: { BLACK: ringPosition.ownedSampleIdsByPlayer.BLACK, WHITE: ["center"] },
}, "BLACK");
assert.equal(occupiedDonut.area, 6);
assert.deepEqual(occupiedDonut.enclosedSampleIds, []);
const scoreRing = createTerritoryCalculator(ring);
const saved = scoreRing(ringPosition, "BLACK");
const open = { ownedSampleIdsByPlayer: { BLACK: ringPosition.ownedSampleIdsByPlayer.BLACK.slice(1) } };
assert.deepEqual(scoreRing(open, "BLACK"), computeTerritory(ring, open, "BLACK"));
assert.deepEqual(saved, safeDonut, "a later open region cannot alter an earlier score");

const pockets = graph(["wallA", "wallB", "safe", "enemy", "outside"], [], ["outside"]);
connect(pockets, "wallA", "safe");
connect(pockets, "wallB", "safe");
connect(pockets, "wallA", "enemy");
connect(pockets, "wallB", "enemy");
connect(pockets, "wallA", "outside");
const pocketResult = computeTerritory(pockets, {
  ownedSampleIdsByPlayer: { BLACK: ["wallA", "wallB"], WHITE: ["enemy"] },
}, "BLACK");
assert.equal(pocketResult.area, 3);
assert.deepEqual(pocketResult.enclosedSampleIds, ["safe"]);
assert.equal(pocketResult.components.find((component) => component.sampleIds.includes("outside")).counted, false);

const closed = graph(["wall", "left", "right"], [], []);
connect(closed, "wall", "left");
connect(closed, "wall", "right");
connect(closed, "left", "right");
const closedWithoutEnemy = computeTerritory(closed, {
  ownedSampleIdsByPlayer: { BLACK: ["wall"] },
}, "BLACK");
assert.equal(closedWithoutEnemy.area, 3, "empty closed-surface remainder follows the agreed discrete rule");
const closedWithEnemy = computeTerritory(closed, {
  ownedSampleIdsByPlayer: { BLACK: ["wall"], WHITE: ["left"] },
}, "BLACK");
assert.equal(closedWithEnemy.area, 1, "an enemy in the connected closed remainder excludes the whole component");

const weighted = graph(["a", "b"], [], []);
connect(weighted, "a", "b");
weighted.sampleWeights = { a: 2, b: 3 };
assert.equal(computeTerritory(weighted, { samplesByPlayer: { BLACK: { nodeSampleIds: ["a"] } } }, "BLACK").area, 5);
weighted.realBoundarySampleIds.push("b");
assert.equal(computeTerritory(weighted, { ownedSampleIdsByPlayer: { BLACK: ["a"] } }, "BLACK").area, 2,
  "one-shot calls still validate the current board and see boundary edits");

assert.throws(() => computeTerritory(closed, {
  ownedSampleIdsByPlayer: { BLACK: ["wall"], WHITE: ["wall"] },
}, "BLACK"), /POSITION_OVERLAP/);
assert.throws(() => computeTerritory({
  sampleIds: ["a", "b"],
  sampleAdjacency: { a: ["b"], b: [] },
}, { ownedSampleIdsByPlayer: {} }, "BLACK"), /ASYMMETRIC_ADJACENCY/);

console.log(JSON.stringify({
  status: "PASS",
  coverage: [
    "planar donut enemy exclusion",
    "separate pockets and real boundary",
    "closed-surface discrete components",
    "weights and position overlap",
    "independent adjacency validation",
  ],
}));
