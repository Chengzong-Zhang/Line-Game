import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import Current from "../GameEngine.js";
import Reference from "./.test-tmp/frame-latency/GameEngine.mjs";
import { FRAME_CASES, makeFrameFixture } from "./frame-latency-fixtures.mjs";

let seed = 0x8173;
const random = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
const counts = { positions: 0, legalMovesCompared: 0, attacks: 0, captures: 0, games: 0, terminal: 0 };
const ruleState = e => e._captureReplayState();
function checkPosition(current, reference, label) {
  const actual = current.getSnapshot();
  const expected = reference.getSnapshot();
  assert.deepEqual(actual, expected, `${label}: snapshot`);
  // getWinner can settle terminal territory, so record after the snapshot.
  const stable = ruleState(current);
  assert.deepEqual(current.getLegalMoves(), expected.legalMoves, `${label}: enumeration`);
  assert.deepEqual(ruleState(current), stable, `${label}: probe mutated live rules`);
  assert.deepEqual(stable, ruleState(reference), `${label}: full rule state`);
  assert.equal(current._computeStateHash(current.currentPlayer), reference._computeStateHash(reference.currentPlayer), `${label}: hash bytes`);
  assert.deepEqual(current.getSnapshot(), expected, `${label}: cached snapshot`);
  counts.positions++; counts.legalMovesCompared += actual.legalMoves.length;
  return actual;
}

for (const rulesVersion of ["territory-v1", "territory-v2"]) {
  for (const boardShape of ["triangle", "hexagon"]) {
    for (const playerCount of [2, 3, 4, 5, 6]) {
      const options = { gridSize: 5, playerCount, boardShape, rulesVersion, deferTerritoryUpdates: true };
      const current = new Current(options), reference = new Reference(options);
      for (let turn = 0; turn < 26 && !current.gameOver; turn++) {
        const snapshot = checkPosition(current, reference, `${rulesVersion}/${boardShape}/${playerCount}/${turn}`);
        const attacks = snapshot.legalMoves.filter(move => move.isAttack);
        const candidates = attacks.length && turn % 2 === 0 ? attacks : snapshot.legalMoves;
        const selected = candidates[random(Math.max(1, candidates.length))];
        const nodesBefore = [...current.grid.values()].filter(state => state % 2 === 1).length;
        const a = selected ? current.playMove(selected.point) : current.skipTurn();
        const b = selected ? reference.playMove(selected.point) : reference.skipTurn();
        assert.deepEqual(a, b, "action result differs");
        assert.equal(a.success, true);
        if (selected?.isAttack) counts.attacks++;
        const nodesAfter = [...current.grid.values()].filter(state => state % 2 === 1).length;
        if (selected && nodesAfter < nodesBefore + 1) counts.captures++;
      }
      if (!current.gameOver && playerCount > 2) {
        assert.deepEqual(current.resignPlayer(current.currentPlayer), reference.resignPlayer(reference.currentPlayer));
        checkPosition(current, reference, "resignation");
      }
      while (!current.gameOver) assert.deepEqual(current.skipTurn(), reference.skipTurn());
      checkPosition(current, reference, "terminal");
      counts.games++; counts.terminal++;
    }
  }
}

for (const spec of FRAME_CASES) {
  const current = makeFrameFixture(Current, spec);
  const reference = new Reference({ ...spec, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  reference._restoreReplayState(ruleState(current));
  checkPosition(current, reference, spec.name);
  const saved = ruleState(current);
  // Compare every player's classification on the same mature board, not just
  // the current player's candidates. No candidate cap or AI depth reduction.
  for (const player of current.activePlayers) {
    assert.deepEqual(current.getLegalMoves(player), reference.getLegalMoves(player));
    assert.deepEqual(ruleState(current), saved);
  }
  const move = current.getLegalMoves()[0];
  assert.ok(move);
  current._addNode(move.point);
  const forbidden = current._computeStateHash(current._getNextPlayer());
  current._restoreReplayState(saved);
  // Same board, same revision, different Superko history must invalidate UI
  // legality. Mutate the same Set, so identity/size/revision shortcuts fail.
  current.getSnapshot();
  current.historyHashes.add(forbidden); reference.historyHashes.add(forbidden);
  const blocked = checkPosition(current, reference, "Superko same revision");
  assert.ok(!blocked.legalMoves.some(m => String(m.point) === String(move.point)));
  assert.equal(current.playMove(move.point).reason, "SUPERKO_VIOLATION");
  assert.equal(reference.playMove(move.point).reason, "SUPERKO_VIOLATION");
  current.historyHashes.delete(forbidden); reference.historyHashes.delete(forbidden);
  checkPosition(current, reference, "history restored");
  const poisoned = current.getSnapshot();
  poisoned.legalMoves[0].point[0] = -123;
  poisoned.legalMoves.splice(1);
  assert.deepEqual(current.getSnapshot(), reference.getSnapshot(), "snapshot caller poisoned cached moves");
  for (const method of ["_addNode", "_computeStateHash"]) {
    const original = current[method];
    current[method] = function (...args) { original.apply(this, args); throw new Error("injected after mutation"); };
    assert.throws(() => current._evaluateMove(move.point), /injected after mutation/);
    current[method] = original;
    assert.deepEqual(ruleState(current), saved, `exception rollback: ${method}`);
    assert.equal(current._moveProbeUndo, undefined);
  }
  current._updateTerritories(); reference._updateTerritories();
  checkPosition(current, reference, "settled territories");
}

// In-place edits and same-revision replay restoration cannot reuse old legal
// moves. These public Maps/Sets are used by existing AI/search consumers.
{
  const current = new Current({ gridSize: 5, playerCount: 3, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  const reference = new Reference({ gridSize: 5, playerCount: 3, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  const saved = ruleState(current);
  current.getSnapshot();
  for (const change of [
    e => e.grid.set("0,2", 1),
    e => e.edges.BLACK.add("0,0|0,2"),
    e => e.resignedPlayers.add("WHITE"),
    e => { e.currentPlayer = "PURPLE"; },
  ]) {
    change(current); change(reference);
    checkPosition(current, reference, "in-place state mutation");
  }
  current._restoreReplayState(saved); reference._restoreReplayState(saved);
  checkPosition(current, reference, "same-revision restore");
}
assert.ok(counts.attacks > 0 && counts.captures > 0);
const report = { status: "PASS", baseline: "19221448d92798d88877b3b9a9c955c2da2a22bd", ...counts,
  checks: ["v1/v2", "2-6 players", "triangle/hexagon", "legal ordering and flags", "full state and hash bytes",
    "attacks and captures", "skips and resignations", "terminal scores and winner", "same-revision Superko mutation",
    "snapshot isolation", "exception rollback", "mature large-board territories"] };
const directory = new URL("../../../docs/verification/frame-latency-20261021/", import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL("rule-equivalence.json", directory), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report));
