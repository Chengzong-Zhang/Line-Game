import assert from "node:assert/strict";
import { GameEngine, PLAYER_ORDER, PointState, TerritoryRulesVersion } from "../GameEngine.js";
import { createReplayDocument, validateReplayDocument } from "../ReplayCodec.js";

// A has a triangle with two paths to a. B cuts a1, C captures B's blocking
// node, then D cuts a2. All positions below are reached through legal moves.
function fixture({ playerCount = 4, boardShape = "hexagon", offset = 0,
  rulesVersion = TerritoryRulesVersion.V2, transform = p => p, keepBlocker = false,
  chain = false } = {}) {
  const roles = Array.from({ length: playerCount }, (_, i) => PLAYER_ORDER[(i + offset) % playerCount]);
  const [A, B, C, D, E] = roles;
  const scale = chain ? 2 : 1;
  const at = p => transform(p.map(value => value * scale));
  const roots = [[2, 4], [4, 0], keepBlocker ? [2, 2] : [8, 2], [6, 6],
    chain ? [5, 7] : [0, 8], [8, 0]];
  const settings = {
    gridSize: boardShape === "triangle" ? 13 : (chain ? 9 : 5),
    playerCount, boardShape, startPlayer: A, rulesVersion,
    initialPositions: Object.fromEntries(roles.map((player, i) => [player, at(roots[i])])),
  };
  const actions = [at([6, 4]), ...roles.slice(1).map((_, i) => keepBlocker && i === 0 ? at([8, 0]) : null),
    at([2, 8]), at([4, 4]), at([4, 2])];
  if (D) actions.push(at([4, 6]));
  if (chain && E) actions.push(at([5, 6]));
  const game = new GameEngine({ ...settings, deferTerritoryUpdates: true });
  game._isReplayingBatch = true;
  return { game, settings, actions, A, B, C, D, E, at,
    a1: game._edgeKey(at([2, 4]), at([6, 4])),
    a2: game._edgeKey(at([2, 8]), at([6, 4])) };
}

function step(game, point) {
  const result = point ? game.playMove(point) : game.skipTurn();
  assert.equal(result.success, true, `${game.currentPlayer}: ${JSON.stringify(point)}: ${result.reason}`);
}

function assertIntact(game) {
  for (const player of game.activePlayers) {
    const states = game._getPlayerStates(player);
    for (const edge of game.edges[player]) {
      const [a, b] = edge.split("|").map(p => p.split(",").map(Number));
      assert.equal(game.getStateAt(a), states.node, "edge endpoint must be a surviving node");
      assert.equal(game.getStateAt(b), states.node, "edge endpoint must be a surviving node");
      for (const point of game.getLinePoints(a, b)) {
        assert.ok([states.node, states.line].includes(game.getStateAt(point)), "no edge through enemy/empty cells");
      }
    }
    for (const node of game._getPlayerNodes(player)) {
      assert.equal(game._isConnectedToInitial(node, player), true, "every surviving node reaches its root");
    }
  }
}

let scenarios = 0;
function verify(options) {
  const f = fixture(options);
  const { game, actions, A, at, a1, a2 } = f;
  const secondCut = game.playerCount + 2;
  for (let i = 0; i < actions.length; i++) {
    step(game, actions[i]);
    assertIntact(game);
    if (i === secondCut - 1) {
      assert.equal(game.edges[A].has(a1), false, "B cuts a1");
      assert.equal(game.edges[A].has(a2), true, "a survives through a2");
    }
    if (i === secondCut) {
      assert.equal(game.getStateAt(at([4, 4])), game._getPlayerStates(A).line,
        "C captures B's blocker: a1 must reconnect immediately, before A's next turn");
      assert.equal(game.edges[A].has(a1), true, "restore the logical edge, not only its visible line");
      assert.equal(game.edges[A].has(a2), true);
    }
    if (i === secondCut + 1) {
      assert.equal(game.edges[A].has(a2), false, "D cuts a2");
      assert.equal(game.getStateAt(at([6, 4])), game._getPlayerStates(A).node,
        "a must survive D's cut through the restored a1");
      assert.equal(game.edges[A].has(a1), true);
    }
    if (i === secondCut + 2) {
      assert.equal(game.edges[A].has(a2), true, "E cuts D's line: a2 also reconnects immediately");
      assert.equal(game.getStateAt(at([4, 6])), game._getPlayerStates(A).line);
    }
  }
  scenarios++;
  return f;
}

const primary = verify();
// All seats, both board geometries, and both territory scoring versions.
for (const playerCount of [3, 4, 5, 6]) {
  for (const boardShape of ["triangle", "hexagon"]) {
    for (const rulesVersion of Object.values(TerritoryRulesVersion)) {
      for (let offset = 0; offset < playerCount; offset++) verify({ playerCount, boardShape, rulesVersion, offset });
    }
  }
}
// Rotate/reflect the entire legal sequence, including the custom roots.
for (const reflected of [false, true]) {
  for (let rotation = 0; rotation < 6; rotation++) {
    verify({ transform: ([x, y]) => {
      let q = x - 4, r = y - 4;
      for (let i = 0; i < rotation; i++) [q, r] = [-r, q + r];
      return reflected ? [4 + r, 4 + q] : [4 + q, 4 + r];
    } });
  }
}
for (const playerCount of [5, 6]) verify({ playerCount, chain: true });

// A blocker that still has another path to B's root must continue blocking A.
const blocked = fixture({ keepBlocker: true });
blocked.actions.forEach(point => step(blocked.game, point));
assert.equal(blocked.game.getStateAt(blocked.at([4, 4])), blocked.game._getPlayerStates(blocked.B).node);
assert.equal(blocked.game.edges[blocked.A].has(blocked.a1), false);
assert.equal(blocked.game.getStateAt(blocked.at([6, 4])), PointState.EMPTY,
  "D really captures a when neither path survives; reconnection must not resurrect it");
assertIntact(blocked.game);

// Legality probes and rejected Superko moves must undo every player's new edges.
const probe = fixture();
probe.actions.slice(0, -2).forEach(point => step(probe.game, point));
const { game, A, a1, at } = probe;
const before = game._captureReplayState();
assert.equal(game.getLegalMoves().some(move => String(move.point) === String(at([4, 2])) && move.isAttack), true);
assert.deepEqual(game._captureReplayState(), before, "enumerating moves must not leak third-party reconnections");
assert.equal(game._evaluateMove(at([4, 2])).legal, true);
assert.deepEqual(game._captureReplayState(), before);
step(game, at([4, 2]));
assert.equal(game.edges[A].has(a1), true);
const futureHash = [...game.historyHashes].at(-1);
game._restoreReplayState(before);
game.historyHashes.add(futureHash);
const banned = game._captureReplayState();
assert.equal(game._evaluateMove(at([4, 2])).reason, "SUPERKO_VIOLATION");
assert.deepEqual(game._captureReplayState(), banned);
assert.equal(game.playMove(at([4, 2])).reason, "SUPERKO_VIOLATION");
assert.deepEqual(game._captureReplayState(), banned, "Superko rejection restores physical and logical state");

// Action replay must record the third party's restored edge and retain a.
const replayActions = primary.actions.map(point => point ? { type: "move", point } : { type: "skip" });
const replay = await createReplayDocument(primary.settings, replayActions);
assert.equal((await validateReplayDocument(replay)).success, true);
assert.ok(replay.actions[6].effects.addedEdgesByPlayer[primary.A].includes("2,4|6,4"));
assert.ok(!replay.actions[7].effects.capturedPoints.some(point => String(point) === "6,4"));

console.log(JSON.stringify({ status: "PASS", scenarios, coverage: [
  "legal A/B/C/D cut-reconnect-cut sequence", "3-6 players / all seats", "triangle / hexagon",
  "territory-v1 / territory-v2", "D6 rotations / reflections", "repeated third-party reconnections",
  "persistent blockers / real captures", "legality-probe preservation", "Superko rollback", "replay effects",
] }));
