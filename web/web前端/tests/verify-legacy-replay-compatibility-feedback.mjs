import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { canonicalize, createReplayDocument, validateReplayDocument } from "../ReplayCodec.js";

const fixture = JSON.parse(await readFile(new URL("./fixtures/replay-legacy-actor-crawl-v1.json", import.meta.url), "utf8"));
const result = await validateReplayDocument(fixture);
assert.equal(result.success, true, `A valid historical replay must remain readable: ${JSON.stringify(result)}`);
assert.equal(result.connectionRulesVersion, "actor-only-crawl-v1");
assert.deepEqual(result.document, fixture, "the imported document and its commitments remain byte-equivalent JSON data");
const current = await createReplayDocument(fixture.config, fixture.actions.map(action => ({
  type: action.type, player: action.actor, point: action.point,
})));
assert.notEqual(current.integrity.finalStateHash, fixture.integrity.finalStateHash,
  "the fixture must distinguish the historical and current connection semantics");
const currentResult = await validateReplayDocument(current);
assert.equal(currentResult.success, true);
assert.equal(currentResult.connectionRulesVersion, undefined, "new replays retain the current connection route");
for (const part of ["initial", "post-state", "effects", "event-hash", "document-hash", "missing-document-hash"]) {
  const tampered = structuredClone(fixture);
  if (part === "initial") tampered.initialState.ruleState.currentPlayer = "WHITE";
  if (part === "post-state") tampered.actions.at(-1).postStateHash = `sha256:${"0".repeat(64)}`;
  if (part === "effects") tampered.actions[0].effects.territoryDelta.BLACK += 1;
  if (part === "event-hash") tampered.actions[0].eventHash = `sha256:${"0".repeat(64)}`;
  if (part === "document-hash") tampered.integrity.canonicalDocumentHash = `sha256:${"0".repeat(64)}`;
  if (part === "missing-document-hash") delete tampered.integrity.canonicalDocumentHash;
  assert.equal((await validateReplayDocument(tampered)).success, false, `${part}: compatibility cannot bypass commitments`);
}
const hash = value => `sha256:${createHash("sha256").update(canonicalize(value)).digest("hex")}`;
function reseal(document) {
  for (let index = 0; index < document.actions.length; index++) {
    const event = document.actions[index];
    if (index) event.prevEventHash = document.actions[index - 1].eventHash;
    const { eventHash, ...body } = event;
    event.eventHash = hash(body);
  }
  document.integrity.finalEventHash = document.actions.at(-1).eventHash;
  document.integrity.canonicalDocumentHash = hash({ ...document,
    integrity: { ...document.integrity, canonicalDocumentHash: null } });
  return document;
}
assert.equal((await validateReplayDocument(reseal(structuredClone(fixture)))).success, true);
for (const mutation of ["effects", "actor", "terminal", "declared-current"]) {
  const tampered = structuredClone(fixture);
  if (mutation === "effects") tampered.actions.at(-1).effects.capturedPoints = [];
  if (mutation === "actor") tampered.actions[0].actor = "WHITE";
  if (mutation === "terminal") tampered.terminal = { winner: "BLACK", scores: { BLACK: { area: 99999 } } };
  if (mutation === "declared-current") tampered.engineBuild.connectionRulesVersion = "all-player-crawl-v2";
  assert.equal((await validateReplayDocument(reseal(tampered))).success, false,
    `${mutation}: recomputing public hashes cannot bypass rule, effect or declared-version checks`);
}
console.log("PASS historical actor-only replay strict validation, current replay identity and commitment tamper rejection");
