import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { GameEngine, TerritoryRulesVersion } from "../GameEngine.js";
import { MinimaxAI, saveState } from "../AIEngine.js";

const fixtureData = JSON.parse(await fs.readFile(
  new URL("./fixtures/minimax-defense.json", import.meta.url), "utf8",
));
const key = (point) => point.join(",");

function makeEngine(fixture, rulesVersion) {
  const engine = new GameEngine({
    gridSize: fixture.gridSize,
    playerCount: 2,
    rulesVersion,
    deferTerritoryUpdates: true,
  });
  engine._isReplayingBatch = true;
  for (const [index, point] of fixture.moves.entries()) {
    const result = engine.playMove(point);
    assert.equal(result.success, true,
      `${fixture.id}/${rulesVersion}: prefix ${index + 1} ${key(point)}: ${result.reason}`);
  }
  engine._isReplayingBatch = false;
  assert.equal(engine.currentPlayer, fixture.player, `${fixture.id}: expected actor`);
  return engine;
}

function copyEngine(engine) {
  const copy = new GameEngine({
    gridSize: engine.gridSize,
    playerCount: engine.playerCount,
    rulesVersion: engine.rulesVersion,
    deferTerritoryUpdates: true,
  });
  copy._restoreReplayState(engine._captureReplayState());
  copy._isReplayingBatch = true;
  return copy;
}

function captureEngine(engine) {
  // getSnapshot can populate the lazy territory cache. Capture it first so
  // every following snapshot represents the same fully materialized state.
  const publicSnapshot = engine.getSnapshot();
  return {
    publicSnapshot,
    ruleState: saveState(engine),
    replayState: engine._captureReplayState(),
    replayFlag: engine._isReplayingBatch,
    autoSkip: engine._checkAndAutoSkip,
    addNode: engine._addNode,
    moveProbeUndo: engine._moveProbeUndo,
  };
}

function counts(engine, player) {
  const nodes = engine._getPlayerNodes(player).length;
  return { nodes, coverage: nodes + engine._getPlayerLines(player).length };
}

function canonicalNextAttackLoss(engine, point, player) {
  // Independent oracle: replay the root move and every legal attacking reply
  // through playMove on fresh engines. Do not call the heuristic's threat
  // estimator or reproduce its graph/weight calculations.
  const after = copyEngine(engine);
  const opponent = engine._getOpponents(player)[0];
  const opponentNodesBefore = counts(engine, opponent).nodes;
  assert.equal(after.playMove(point).success, true, `root move ${key(point)} must be legal`);
  const before = counts(after, player);
  const result = {
    enemyCaptured: opponentNodesBefore - counts(after, opponent).nodes,
    maxNodeLoss: 0,
    maxCoverageLoss: 0,
    worstNodeDifference: before.nodes - counts(after, opponent).nodes,
    attacks: [],
  };
  if (after.gameOver || after.currentPlayer === player) return result;
  const ownLine = after._getPlayerStates(player).line;
  for (const reply of after.getLegalMoves()) {
    if (after._getState(reply.point) !== ownLine) continue;
    const replyEngine = copyEngine(after);
    assert.equal(replyEngine.playMove(reply.point).success, true,
      `reply ${key(reply.point)} must stay legal on the replay copy`);
    const remaining = counts(replyEngine, player);
    const nodeLoss = before.nodes - remaining.nodes;
    const coverageLoss = before.coverage - remaining.coverage;
    result.maxNodeLoss = Math.max(result.maxNodeLoss, nodeLoss);
    result.maxCoverageLoss = Math.max(result.maxCoverageLoss, coverageLoss);
    result.worstNodeDifference = Math.min(result.worstNodeDifference,
      remaining.nodes - counts(replyEngine, opponent).nodes);
    result.attacks.push({ point: reply.point, nodeLoss, coverageLoss });
  }
  return result;
}

const results = [];
const failures = [];
for (const rulesVersion of [TerritoryRulesVersion.V2, TerritoryRulesVersion.V3]) {
  assert.ok(rulesVersion, "both territory-v2 and territory-v3 must be explicitly supported");
  for (const fixture of fixtureData.fixtures) {
    const label = `${fixture.id}/${rulesVersion}`;
    const engine = makeEngine(fixture, rulesVersion);
    const baselineState = captureEngine(engine);
    const legal = new Set(engine.getLegalMoves().map((move) => key(move.point)));
    const legacy = canonicalNextAttackLoss(engine, fixture.legacyMove, fixture.player);
    const witness = canonicalNextAttackLoss(engine, fixture.defensiveWitness, fixture.player);
    assert.equal(legacy.maxNodeLoss, fixture.legacyWorstNodeLoss, `${label}: legacy node-loss witness drifted`);
    assert.equal(legacy.maxCoverageLoss, fixture.legacyWorstCoverageLoss, `${label}: legacy coverage-loss witness drifted`);
    assert.equal(witness.maxNodeLoss, fixture.witnessWorstNodeLoss, `${label}: defensive node-loss witness drifted`);
    assert.equal(witness.maxCoverageLoss, fixture.witnessWorstCoverageLoss, `${label}: defensive coverage-loss witness drifted`);

    const choices = new MinimaxAI(fixture.depth).getTopMoves(engine, fixture.player, 5);
    assert.ok(choices.length > 0, `${label}: expected a choice`);
    for (const choice of choices) {
      assert.ok(legal.has(key(choice.point)), `${label}: returned an illegal move`);
      assert.ok(Number.isFinite(choice.score), `${label}: returned a non-finite score`);
    }
    assert.deepEqual(captureEngine(engine), baselineState, `${label}: search changed caller state`);
    const selected = canonicalNextAttackLoss(engine, choices[0].point, fixture.player);
    // A reduced own loss is not automatically a better move: a profitable
    // capture can justify a counter-cut. Only the uncompensated fixtures
    // require lower exposure; exchange fixtures compare the resulting node
    // balance with their available conservative move instead.
    if (fixture.regression === "uncompensated-defense"
      && selected.maxNodeLoss >= legacy.maxNodeLoss) {
      failures.push(`${label}: chosen ${key(choices[0].point)} still loses ${selected.maxNodeLoss} nodes to one legal reply; legacy loses ${legacy.maxNodeLoss}`);
    }
    if (fixture.regression === "uncompensated-defense"
      && (selected.enemyCaptured < legacy.enemyCaptured
        || selected.worstNodeDifference <= legacy.worstNodeDifference)) {
      failures.push(`${label}: lower exposure came at an uncompensated material cost`);
    }
    if (fixture.regression === "trade-preservation"
      && selected.worstNodeDifference < witness.worstNodeDifference) {
      failures.push(`${label}: selected exchange has a worse node balance than the defensive witness`);
    }
    results.push({
      fixture: fixture.id, regression: fixture.regression,
      depth: fixture.depth, rulesVersion, point: choices[0].point,
      legacyPoint: fixture.legacyMove,
      legacyMaxNodeLoss: legacy.maxNodeLoss,
      selectedMaxNodeLoss: selected.maxNodeLoss,
      selectedMaxCoverageLoss: selected.maxCoverageLoss,
      selectedEnemyCaptured: selected.enemyCaptured,
      selectedWorstNodeDifference: selected.worstNodeDifference,
      defensiveWitnessWorstNodeDifference: witness.worstNodeDifference,
    });
  }
}

console.log(JSON.stringify({ status: failures.length ? "FAIL" : "PASS", scope: "TACTICAL-REGRESSION-ONLY", positions: results.length, results, failures }, null, 2));
assert.equal(failures.length, 0, failures.join("\n"));
