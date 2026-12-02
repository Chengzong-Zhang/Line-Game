import assert from "node:assert/strict";

import "../TopologyGameEngine.js";
import { GameEngine } from "../GameEngine.js";
import { decodeTopologyState } from "../TopologyStateCodec.js";
import { serializeEngineState } from "../AIStateProtocol.js";
import {
  TOPOLOGY_LOCAL_GAME_SESSION_STORAGE_KEY,
  appendTopologyLocalGameAction,
  createTopologyLocalGameSession,
  loadTopologyLocalGameSession,
  persistTopologyLocalGameSession,
  topologySessionMatchesBoard,
} from "../LocalGameSession.js";
import {
  createTopologyReplayDocument,
  validateTopologyReplayDocument,
} from "../ReplayCodec.js";
import { CONCAVE_GAP_DEFINITION } from "./fixtures/board-topology-v1-fixtures.mjs";

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

const engine = new GameEngine({ boardDefinition: CONCAVE_GAP_DEFINITION });
const firstMove = engine.getLegalMoves()[0].vertexId;
assert.equal(engine.playMove(firstMove).success, true);
const state = engine.encodeTopologyState();

const restored = new GameEngine({ boardDefinition: engine.boardDefinition });
assert.equal(restored.restoreTopologyState(state), true);
assert.deepEqual(restored.getSnapshot().boardStates, engine.getSnapshot().boardStates);
assert.deepEqual(restored.getSnapshot().topologyPaths, engine.getSnapshot().topologyPaths);
assert.equal(restored.boardHash, engine.boardHash);

const before = engine.getSnapshot();
const tampered = structuredClone(state);
tampered.boardHash = "0".repeat(64);
assert.throws(() => engine.restoreTopologyState(tampered),
  (error) => error?.code === "BOARD_HASH_MISMATCH");
assert.deepEqual(engine.getSnapshot(), before, "failed isolated decode cannot alter the active topology match");

// IDs that happen to belong to the same board are insufficient: each stored
// logical path must exactly reproduce a direction-aware compiled ray. This
// catches hostile saves/replays that otherwise manufacture connected nodes.
const forgedPathState = structuredClone(state);
const blackStart = engine.initialPositions.BLACK;
const forgedTarget = engine.getValidPositions().find((vertexId) =>
  vertexId !== blackStart && vertexId !== engine.initialPositions.WHITE);
forgedPathState.ruleState.vertexStateById[forgedTarget] = {
  owner: "BLACK", node: true, line: false,
};
forgedPathState.ruleState.logicPaths.push({
  pathId: "path:v1:forged",
  owner: "BLACK",
  startVertexId: blackStart,
  endVertexId: forgedTarget,
  vertices: [blackStart, forgedTarget],
  edgeOccurrences: [],
  seamCrossings: [],
  directionState: 0,
});
assert.throws(() => engine.restoreTopologyState(forgedPathState),
  (error) => error?.code === "INVALID_LOGIC_PATH");
assert.deepEqual(engine.getSnapshot(), before, "a forged geometry path cannot alter the active topology match");

const storage = memoryStorage();
const session = createTopologyLocalGameSession(state, [{ type: "move", vertexId: firstMove }]);
assert.equal(persistTopologyLocalGameSession(session, storage), true);
assert.notEqual(storage.getItem(TOPOLOGY_LOCAL_GAME_SESSION_STORAGE_KEY), null);
assert.deepEqual(loadTopologyLocalGameSession(storage), session);
assert.equal(topologySessionMatchesBoard(session, engine.boardHash), true);
assert.equal(topologySessionMatchesBoard(session, "wrong"), false);
const appended = appendTopologyLocalGameAction(session, { type: "skip" });
assert.deepEqual(appended.actions.map((action) => action.type), ["player_move", "player_skip"]);

// A legal move becomes a repeat only in the branch with its successor in
// history. Exercise that distinction across the old 1 MiB wire boundary.
const longGame = new GameEngine({ boardDefinition: CONCAVE_GAP_DEFINITION });
const successor = [...engine.historyHashes].find(key => !longGame.historyHashes.has(key));
assert.ok(successor);
const sharedFragment = "旧局面".repeat(1800);
for (let i = 0; i < 75; i++) longGame.historyHashes.add(sharedFragment + ",[" + i);
const allowed = longGame.encodeTopologyState();
assert.equal(state.schemaVersion, 1);
assert.equal(allowed.schemaVersion, 2);
longGame.historyHashes.add(successor);
const blocked = serializeEngineState(longGame).topologyState;
const expanded = decodeTopologyState(blocked).ruleState;
assert.deepEqual(expanded, longGame.getTopologyRuleState());
assert.ok(Buffer.byteLength(JSON.stringify({ ...blocked, schemaVersion: 1, ruleState: expanded })) > 1024 * 1024);
assert.ok(Buffer.byteLength(JSON.stringify(blocked)) < 1024 * 1024);
assert.deepEqual(longGame.encodeTopologyState({ maxStateBytes: 2 * 1024 * 1024 }), blocked);
assert.ok(persistTopologyLocalGameSession(createTopologyLocalGameSession(blocked), storage));
restored.restoreTopologyState(loadTopologyLocalGameSession(storage).topologyState);
assert.equal(restored.playMove(firstMove).reason, "SUPERKO_VIOLATION");
assert.deepEqual(restored.encodeTopologyState(), blocked);
restored.restoreTopologyState(allowed);
assert.equal(restored.playMove(firstMove).success, true);

const badReference = structuredClone(blocked);
badReference.ruleState.historyHashes.positions[0][0] = -1;
assert.throws(() => decodeTopologyState(badReference), { code: "INVALID_HISTORY_DICTIONARY" });
assert.throws(() => decodeTopologyState(blocked, { maxExpandedHistoryChars: 2048 }), { code: "LIMIT_EXCEEDED" });
assert.throws(() => decodeTopologyState(blocked, { maxHistoryHashes: 1 }), { code: "LIMIT_EXCEEDED" });
assert.throws(() => longGame.encodeTopologyState({ maxStateBytes: 2048 }), { code: "LIMIT_EXCEEDED" });
const badVersion = { ...blocked, schemaVersion: 1 };
assert.throws(() => decodeTopologyState(badVersion), { code: "INVALID_ARRAY" });

const replay = await createTopologyReplayDocument(
  { boardDefinition: CONCAVE_GAP_DEFINITION },
  [{ type: "move", vertexId: firstMove }, { type: "skip" }, { type: "skip" }],
);
const replayResult = await validateTopologyReplayDocument(replay);
assert.equal(replayResult.success, true, replayResult.reason);
assert.equal(replayResult.actions.length, 3);
assert.equal(replayResult.terminal.status, "completed");
const malformedReplay = structuredClone(replay);
malformedReplay.actions[0].vertexId = "cv:not-on-board";
assert.equal((await validateTopologyReplayDocument(malformedReplay)).success, false);

console.log(JSON.stringify({
  status: "PASS",
  coverage: [
    "complete topology state save and isolated restore",
    "tampered import preserves active match",
    "forged logical paths must reproduce compiled rays",
    "separate topology local-session storage",
    "large Worker and save histories preserve exact Superko decisions and enforce decoding limits",
    "canonical vertex action replay and terminal verification",
  ],
}));
