import assert from "node:assert/strict";
import { computeRootStability } from "../RootStability.js";
import GameEngine, { RootMode } from "../GameEngine.js";
import "../TopologyGameEngine.js";
import { createSurfacePreset } from "../BoardPresets.js";

function play(engine, action) {
  const result = action === null ? engine.skipTurn() : engine.playMove(action);
  assert.equal(result.success, true, `native engine rejected ${JSON.stringify(action)}: ${result.reason}`);
}

const relocating = new GameEngine({ gridSize: 5, playerCount: 2, rulesVersion: "territory-v3", rootMode: RootMode.RELOCATE });
for (const action of [[0, 3], [0, 4], [1, 2], [3, 0], [2, 2], null, [2, 0], [2, 1]]) play(relocating, action);
const beforeAnalysis = relocating._captureReplayState();
const beforeMoveCertificate = computeRootStability(relocating, "BLACK");
assert.deepEqual(relocating._captureReplayState(), beforeAnalysis, "analysis must be read-only");
console.log("Observed relocate-mode certificate before root action:", JSON.stringify(beforeMoveCertificate));
assert.equal(relocating.playRootAction("relocate", [0, 3]).success, true);
const oldRoot = [0, 0];
const rootsAfterRelocation = relocating.getRoots("BLACK");
const oldNodeAfterRelocation = relocating.getStateAt(oldRoot);
play(relocating, [0, 1]);
const oldNodeAfterAttack = relocating.getStateAt(oldRoot);
const finalCertificate = computeRootStability(relocating, "BLACK");
console.log("Observed relocate-mode certificate after attack:", JSON.stringify(finalCertificate));
assert.equal(beforeMoveCertificate.complete, false, "relocate mode cannot issue a persistent-root certificate even before its one relocation is spent");
assert.deepEqual(beforeMoveCertificate.nodeKeys, [], "relocate mode has no certified vertices");
assert.deepEqual(rootsAfterRelocation, [[0, 3]], "relocation removes the old vertex from the persistent root set");
assert.equal(oldNodeAfterRelocation, 1, "the former root remains an ordinary friendly node before the final attack");
assert.equal(relocating.gameOver, false);
assert.equal(oldNodeAfterAttack, 0, "the final WHITE attack captures the former root node");
assert.equal(finalCertificate.complete, false, "relocate mode cannot issue a certificate after the attack");
assert.deepEqual(finalCertificate.nodeKeys, [], "the final relocate-mode certificate remains empty");
const relocated = computeRootStability(relocating, "BLACK");
assert.equal(relocated.complete, false, "relocate mode cannot issue a persistent-root certificate");
assert.deepEqual(relocated.nodeKeys, [], "relocate mode returns an empty certificate");

for (const options of [
  { gridSize: 5, playerCount: 2, rulesVersion: "territory-v3", rootMode: RootMode.CLASSIC },
  { gridSize: 7, playerCount: 2, rulesVersion: "territory-v3", rootMode: RootMode.FIXED_DOUBLE },
  { gridSize: 5, playerCount: 2, rulesVersion: "territory-v3", rootMode: RootMode.ADD },
  { boardDefinition: createSurfacePreset("cylinder", { gridSize: 5 }) },
]) {
  const engine = new GameEngine({ ...options, deferTerritoryUpdates: true });
  const state = engine._captureReplayState();
  const certificates = engine.activePlayers.map(player => computeRootStability(engine, player));
  assert.ok(certificates.every(certificate => certificate.complete), `fixed-root mode should retain certificates (${options.rootMode ?? "topology"})`);
  assert.deepEqual(engine._captureReplayState(), state, "analysis must not mutate game state");
}

const symbolic = {
  currentPlayer: "BLACK", initialRoots: { BLACK: ["r"] }, _getPlayerNodes: () => ["r", "a", "b", "x"],
  topologyPaths: { BLACK: new Map([
    ["ra", { pathId: "ra", startVertexId: "r", endVertexId: "a", vertices: ["r", "x", "a"] }],
    ["rb", { pathId: "rb", startVertexId: "r", endVertexId: "b", vertices: ["r", "x", "b"] }],
  ]) },
};
assert.deepEqual(computeRootStability(symbolic).nodeKeys, ["r"], "two paths with a shared internal cut vertex cannot jointly certify their endpoints");

console.log("PASS root-mode certificate boundary, native 10-action relocate counterexample, fixed-root modes and symbolic shared cut vertex.");
