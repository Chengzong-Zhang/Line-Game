import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { GameEngine, TerritoryRulesVersion } from "../GameEngine.js";
import { MinimaxAI, evaluateMinimax, saveState } from "../AIEngine.js";

const fixtures = JSON.parse(await fs.readFile(
  new URL("./fixtures/minimax-defense.json", import.meta.url), "utf8",
)).fixtures;
const fixture = fixtures.find(({ id }) => id === "reinforce-before-second-node-loss");
assert.ok(fixture, "the legal defensive prefix is required");
const pointKey = (point) => point.join(",");

function makeEngine(rulesVersion) {
  const engine = new GameEngine({
    gridSize: fixture.gridSize,
    playerCount: 2,
    rulesVersion,
    deferTerritoryUpdates: true,
  });
  engine._isReplayingBatch = true;
  try {
    for (const [index, point] of fixture.moves.entries()) {
      const result = engine.playMove(point);
      assert.equal(result.success, true,
        `${rulesVersion}: prefix ${index + 1} ${pointKey(point)}: ${result.reason}`);
    }
  } finally {
    engine._isReplayingBatch = false;
  }
  assert.equal(engine.currentPlayer, fixture.player);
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

function capture(engine) {
  // Materialize lazy territory before comparing all views of the same state.
  const publicSnapshot = engine.getSnapshot();
  return {
    publicSnapshot,
    ruleState: saveState(engine),
    replayState: engine._captureReplayState(),
    replayFlag: engine._isReplayingBatch,
    autoSkip: engine._checkAndAutoSkip,
    moveProbeUndo: engine._moveProbeUndo,
  };
}

function material(engine, player) {
  const nodes = engine._getPlayerNodes(player).length;
  return { nodes, coverage: nodes + engine._getPlayerLines(player).length };
}

function canonicalDamagingCuts(engine, defender) {
  // Obtain real resulting Superko hashes from playMove on independent engines.
  // This oracle neither calls the threat estimator nor repeats its weights.
  const before = material(engine, defender);
  const ownLine = engine._getPlayerStates(defender).line;
  const cuts = [];
  for (const attacker of engine.activePlayers.filter((player) => player !== defender)) {
    for (const { point } of engine.getLegalMoves(attacker)) {
      if (engine._getState(point) !== ownLine) continue;
      const after = copyEngine(engine);
      after.currentPlayer = attacker;
      assert.equal(after.playMove(point).success, true, "oracle cut must be legal");
      const remaining = material(after, defender);
      if (remaining.nodes >= before.nodes && remaining.coverage >= before.coverage) continue;
      const newHashes = [...after.historyHashes].filter((hash) => !engine.historyHashes.has(hash));
      assert.equal(newHashes.length, 1, "one accepted move must add one new Superko hash");
      cuts.push({ attacker, point, hash: newHashes[0] });
    }
  }
  return cuts;
}

function attackKeys(engine, player) {
  return engine.getLegalMoves(player).filter(({ isAttack }) => isAttack)
    .map(({ point }) => pointKey(point)).sort();
}

const results = [];
for (const rulesVersion of [TerritoryRulesVersion.V2, TerritoryRulesVersion.V3]) {
  assert.ok(rulesVersion, "both territory rule versions must be available");
  const engine = makeEngine(rulesVersion);
  const baseline = capture(engine);
  const score = evaluateMinimax(engine, fixture.player);
  assert.ok(Number.isFinite(score), `${rulesVersion}: evaluation must be finite`);
  assert.deepEqual(capture(engine), baseline, `${rulesVersion}: normal evaluation changed state`);

  // Throw after the real mutation, both within canonical legality validation
  // and within the subsequent material-only probe.
  for (const inCanonicalProbe of [true, false]) {
    const originalAddNode = engine._addNode;
    let reached = false;
    engine._addNode = function failingAddNode(...args) {
      const success = originalAddNode.apply(this, args);
      if (success && Boolean(this._moveProbeUndo) === inCanonicalProbe) {
        reached = true;
        throw new Error("intentional cut-probe failure");
      }
      return success;
    };
    try {
      assert.throws(() => evaluateMinimax(engine, fixture.player), /intentional cut-probe failure/);
      assert.ok(reached, `${rulesVersion}: requested probe was not exercised`);
      assert.deepEqual(capture(engine), baseline,
        `${rulesVersion}: ${inCanonicalProbe ? "canonical" : "material"} probe failure leaked state`);
    } finally {
      engine._addNode = originalAddNode;
    }
  }

  const ai = new MinimaxAI(1);
  let reachedLeaf = false;
  ai.evaluate = (searchEngine) => {
    assert.ok(searchEngine.turnCount > baseline.ruleState.turnCount,
      "the leaf failure must occur after applying a real speculative move");
    reachedLeaf = true;
    throw new Error("intentional leaf-evaluation failure");
  };
  assert.throws(() => ai.getTopMoves(engine, fixture.player, 1), /intentional leaf-evaluation failure/);
  assert.ok(reachedLeaf, `${rulesVersion}: leaf failure was not exercised`);
  assert.deepEqual(capture(engine), baseline, `${rulesVersion}: leaf failure leaked state`);

  const cuts = canonicalDamagingCuts(engine, fixture.player);
  assert.ok(cuts.length > 0, `${rulesVersion}: fixture must have a real damaging cut`);
  const blocked = copyEngine(engine);
  for (const { hash } of cuts) blocked.historyHashes.add(hash);
  assert.deepEqual(blocked.grid, engine.grid, "changing history must preserve the board");
  assert.deepEqual(blocked.edges, engine.edges, "changing history must preserve all edges");
  assert.deepEqual(attackKeys(blocked, fixture.player), attackKeys(engine, fixture.player),
    "the defender's attack opportunities must remain unchanged");
  for (const { attacker, point } of cuts) {
    const rejected = copyEngine(blocked);
    rejected.currentPlayer = attacker;
    const before = capture(rejected);
    const result = rejected.playMove(point);
    assert.equal(result.success, false, "a previously seen cut position must be rejected");
    assert.equal(result.reason, "SUPERKO_VIOLATION", "the cut must be blocked by real Superko");
    assert.deepEqual(capture(rejected), before, "rejected canonical move changed state");
  }
  assert.equal(canonicalDamagingCuts(blocked, fixture.player).length, 0,
    "no damaging cut may remain legal in the augmented history");
  const blockedBaseline = capture(blocked);
  const blockedScore = evaluateMinimax(blocked, fixture.player);
  assert.ok(Number.isFinite(blockedScore));
  assert.ok(blockedScore > score,
    "removing all legal cutting threats must improve an otherwise identical position's score");
  assert.deepEqual(capture(blocked), blockedBaseline, "Superko-aware evaluation changed state");
  assert.deepEqual(capture(engine), baseline, "independent oracle changed its input");

  results.push({
    rulesVersion,
    normalEvaluationRestored: true,
    canonicalProbeFailureRestored: true,
    materialProbeFailureRestored: true,
    leafFailureRestored: true,
    superkoBlockedCuts: cuts.length,
    superkoRiskFiltered: true,
  });
}

console.log(JSON.stringify({ status: "PASS", scope: "DEFENSE-STATE-AND-SUPERKO-INVARIANTS", results }, null, 2));
