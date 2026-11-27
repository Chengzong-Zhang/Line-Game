import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { GameEngine } from "../GameEngine.js";

const data = JSON.parse(await fs.readFile(new URL("./fixtures/multiplayer-cut-chain-defense-v1.json", import.meta.url), "utf8"));
const order = ["BLACK", "WHITE", "PURPLE", "GREEN", "ORANGE", "CYAN"];
const started = Date.now();
const shortLimitMs = 30000;
function guard() { assert.ok(Date.now() - started < shortLimitMs, "Short native fixture verification exceeded its bound; no partial PASS"); }

function variantFor(count) {
  return Object.entries(data.coordinateVariants).find(([, variant]) => variant.playerCounts.includes(count));
}
function translate(point, variant) {
  return point === null ? null : point.map((coordinate, index) => coordinate + variant.offset[index]);
}
function create(count) {
  const [boardShape, variant] = variantFor(count);
  const engine = new GameEngine({ gridSize: variant.gridSize, playerCount: count, boardShape,
    rulesVersion: data.rulesVersion, initialPositions: Object.fromEntries(order.slice(0, count).map((player) => [player, variant.initialPositions[player]])),
    deferTerritoryUpdates: true });
  // Suppress UI snapshots only. playMove still validates, updates history and
  // performs normal automatic turn skipping; no rule field is forced.
  engine._isReplayingBatch = true;
  return engine;
}
function copy(engine) {
  const result = create(engine.playerCount);
  result._restoreReplayState(engine._captureReplayState());
  return result;
}
function material(engine, player) {
  const nodes = engine._getPlayerNodes(player).length;
  return { nodes, coverage: nodes + engine._getPlayerLines(player).length };
}
function capture(engine) {
  return { replay: engine._captureReplayState(), initialPositions: structuredClone(engine.initialPositions),
    replayFlag: engine._isReplayingBatch, moveProbeUndo: engine._moveProbeUndo };
}
function act(engine, point) {
  guard();
  const result = point === null ? engine.skipTurn() : engine.playMove(point);
  assert.equal(result.success, true, `${engine.playerCount}: action ${JSON.stringify(point)} failed: ${result.reason}`);
}
function build(fixture, count) {
  const engine = create(count), [, variant] = variantFor(count), actions = [];
  fixture.prefix.forEach((point, index) => {
    const player = index % 2 ? "WHITE" : "BLACK";
    assert.equal(engine.currentPlayer, player, `${fixture.id}: natural prefix actor ${index}`);
    const mapped = translate(point, variant);
    act(engine, mapped); actions.push({ player, point: mapped });
    if (player === "WHITE") {
      let skips = 0;
      while (!engine.gameOver && engine.currentPlayer !== "BLACK") {
        assert.notEqual(engine.currentPlayer, "WHITE", "Prefix did not advance naturally");
        assert.ok(skips++ < count, "Extra-seat prefix skip cycle");
        const extra = engine.currentPlayer; act(engine, null); actions.push({ player: extra, point: null });
      }
    }
  });
  assert.equal(engine.currentPlayer, "BLACK");
  assert.equal(engine.gameOver, false);
  return { engine, actions, variant };
}

// Oracle uses only actual GameEngine transitions, independent of every AI
// heuristic, threat estimator, graph approximation and search move ordering.
function replies(engine, whiteAllLegal) {
  const source = capture(engine);
  const moves = engine.getLegalMoves().filter(({ point }) =>
    (whiteAllLegal && engine.currentPlayer === "WHITE")
    || engine._getState(point) === engine._getPlayerStates("BLACK").line).map(({ point }) => point);
  assert.deepEqual(capture(engine), source, "Canonical legality enumeration changed source/Superko");
  return [...moves, null];
}
function replyRound(engine, whiteAllLegal = false) {
  const source = capture(engine), leaves = [];
  function visit(position, path) {
    guard();
    if (position.gameOver || position.currentPlayer === "BLACK") {
      leaves.push({ engine: position, path }); return;
    }
    assert.ok(path.length < engine.playerCount, "Reply traversal exceeded one natural round");
    const actor = position.currentPlayer;
    for (const point of replies(position, whiteAllLegal)) {
      const next = copy(position); act(next, point);
      visit(next, [...path, { player: actor, point }]);
    }
  }
  visit(copy(engine), []);
  assert.deepEqual(capture(engine), source, "Reply tree changed caller state/Superko");
  return leaves;
}
function assess(engine, point) {
  const source = capture(engine), after = copy(engine), enemyBefore = material(engine, "WHITE").nodes;
  act(after, point);
  const own = material(after, "BLACK"), leaves = replyRound(after);
  const losses = leaves.map(({ engine: leaf, path }) => ({ path,
    nodes: own.nodes - material(leaf, "BLACK").nodes,
    coverage: own.coverage - material(leaf, "BLACK").coverage }));
  const result = { point, immediateEnemyNodeCapture: enemyBefore - material(after, "WHITE").nodes,
    replyLeaves: leaves.length, maxNodeLoss: Math.max(0, ...losses.map((loss) => loss.nodes)),
    maxCoverageLoss: Math.max(0, ...losses.map((loss) => loss.coverage)),
    worstReply: losses.reduce((worst, loss) => loss.nodes > worst.nodes ? loss : worst, losses[0]) };
  assert.deepEqual(capture(engine), source, "Assessment changed caller state/Superko");
  return { after, result };
}
function secondCutCoverage(after, expected) {
  const source = capture(after), ownBefore = material(after, "BLACK").nodes;
  const leaves = replyRound(after, true), receipts = [];
  for (const { engine, path } of leaves) {
    assert.equal(engine.gameOver, false, "Chain reply unexpectedly terminated the game");
    assert.equal(engine.currentPlayer, "BLACK");
    assert.equal(material(engine, "BLACK").nodes, ownBefore, "First reply round captured a protected node");
    const enemyBefore = material(engine, "WHITE").nodes;
    const cuts = engine.getLegalMoves().filter(({ point }) => engine._getState(point) === engine._getPlayerStates("WHITE").line);
    const safe = [];
    // Enumerate every legal second cut; do not force either named witness.
    for (const { point } of cuts) {
      const assessed = assess(engine, point);
      const captured = enemyBefore - material(assessed.after, "WHITE").nodes;
      if (captured >= expected.minimumSecondCutNodeCapture
        && assessed.result.maxNodeLoss <= expected.secondCutMaxNodeLoss) safe.push({ point, captured });
    }
    assert.ok(safe.length > 0, `No safe damaging second cut after ${JSON.stringify(path)}`);
    receipts.push({ path, safe });
  }
  assert.deepEqual(capture(after), source, "Second-cut oracle changed caller state/Superko");
  return { admittedFirstRoundLeaves: leaves.length, allLeavesRetainSafeDamagingSecondCut: true,
    minimumSafeSecondCutChoices: Math.min(...receipts.map(({ safe }) => safe.length)),
    interpretation: "WHITE all legal moves/PASS; other seats direct BLACK-cut/PASS; second-cut reply round all direct BLACK-cut/PASS. Not unrestricted multiplayer force." };
}

const results = [];
for (const count of data.playerCounts) {
  for (const fixture of data.fixtures) {
    const { engine, actions, variant } = build(fixture, count), original = capture(engine);
    const candidate = assess(engine, translate(fixture.candidate, variant));
    const alternative = assess(engine, translate(fixture.alternative, variant));
    assert.equal(candidate.result.maxNodeLoss, fixture.expected.candidateMaxNodeLoss);
    assert.equal(candidate.result.maxCoverageLoss, fixture.expected.candidateMaxCoverageLoss);
    assert.equal(alternative.result.maxCoverageLoss, fixture.expected.alternativeMaxCoverageLoss);
    if (fixture.kind === "defense") {
      assert.equal(candidate.result.immediateEnemyNodeCapture, fixture.expected.immediateEnemyNodeCapture);
      assert.equal(alternative.result.immediateEnemyNodeCapture, candidate.result.immediateEnemyNodeCapture,
        "Defense comparison must not buy safety by forgoing an immediate capture");
      assert.equal(alternative.result.maxNodeLoss, fixture.expected.alternativeMaxNodeLoss);
    } else if (fixture.kind === "countercut") {
      assert.equal(alternative.result.immediateEnemyNodeCapture, fixture.expected.alternativeImmediateEnemyNodeCapture);
      assert.equal(alternative.result.maxNodeLoss, fixture.expected.alternativeMaxNodeLoss);
    } else {
      assert.equal(candidate.result.immediateEnemyNodeCapture, fixture.expected.candidateImmediateEnemyNodeCapture);
      assert.equal(alternative.result.immediateEnemyNodeCapture, fixture.expected.alternativeImmediateEnemyNodeCapture);
      candidate.result.chain = secondCutCoverage(candidate.after, fixture.expected);
      // The immediate alternative already takes two nodes safely. This
      // fixture proves a signal exists, never that the AI must prefer a chain.
      assert.equal(alternative.result.maxNodeLoss, 0);
    }
    assert.deepEqual(capture(engine), original, "Fixture source/history changed");
    results.push({ playerCount: count, boardShape: engine.boardShape, gridSize: engine.gridSize,
      fixture: fixture.id, naturalPrefixActions: actions.length, sourceRestored: true,
      candidate: candidate.result, alternative: alternative.result });
  }
}
console.log(JSON.stringify({ status: "PASS_NATIVE_TACTICAL_FIXTURES", scope: data.scope,
  elapsedMs: Date.now() - started, replyDomain: data.replyDomain, results }, null, 2));
