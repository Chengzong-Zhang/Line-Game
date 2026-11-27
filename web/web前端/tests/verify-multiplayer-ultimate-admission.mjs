// Prepared test draft. Synthetic release fixtures are not real qualification.
import assert from "node:assert/strict";
import { ACCEPTED_ULTIMATE_RELEASES, CURRENT_ULTIMATE_MODEL_ID,
  createUltimateAdmissionGuard, checkIsolatedUltimateResearch } from "../MultiplayerUltimateAdmission.js";

const context = { playerCount: 4, gridSize: 9, boardShape: "hexagon", rulesVersion: "territory-v2" };
const profile = { strategy: "multiplayer", modelId: CURRENT_ULTIMATE_MODEL_ID };
const modelSpec = { id: CURRENT_ULTIMATE_MODEL_ID, asset_sha256: "a".repeat(64),
  training: { identity: "b".repeat(64), updates: 999 }, strength_verified: true };
const session = { settings: context, match: { started: true, paused: false,
  players: { BLACK: { choice: "ai-ultimate" }, WHITE: { choice: "ai-medium" } } },
  actions: [{ type: "player_move", point: [2, 3] }] };
const unchanged = JSON.stringify({ context, profile, modelSpec, session });
const defaults = createUltimateAdmissionGuard();
assert.equal(ACCEPTED_ULTIMATE_RELEASES.length, 0, "No real Ultimate release is accepted yet");
assert.equal(defaults.checkProfile(profile, context, modelSpec).code, "ULTIMATE_NOT_QUALIFIED");
const restored = defaults.checkSavedSession(session, { [CURRENT_ULTIMATE_MODEL_ID]: modelSpec });
assert.equal(restored.allowed, false);
assert.equal(restored.blocked[0].color, "BLACK");
assert.match(restored.blocked[0].message, /存档和难度选择已保留/);
assert.equal(restored.preserveSave, true);
assert.equal(restored.preserveSelection, true);
assert.equal(defaults.checkProfile({ strategy: "multiplayer", modelId: "multiplayer-hard-v1" }, context).allowed, true);
const inactiveOnly = { settings: context, match: { players: { BLACK: { choice: "ai-medium" }, CYAN: { choice: "ai-ultimate" } } } };
assert.equal(defaults.checkSavedSession(inactiveOnly).allowed, true, "Inactive seat preferences are retained without blocking active seats");

const fixtureRelease = { modelId: CURRENT_ULTIMATE_MODEL_ID, strengthStatus: "PASS", promotionStatus: "PASS",
  assetSha256: modelSpec.asset_sha256, trainingIdentity: modelSpec.training.identity,
  strengthReceiptSha256: "c".repeat(64), promotionReceiptSha256: "d".repeat(64), contexts: [context] };
for (const patch of [{ strengthStatus: "FAIL" }, { promotionStatus: "PENDING" },
  { strengthReceiptSha256: null }, { promotionReceiptSha256: "invalid" }]) {
  const guard = createUltimateAdmissionGuard([{ ...fixtureRelease, ...patch }]);
  assert.equal(guard.checkProfile(profile, context, modelSpec).allowed, false);
  assert.equal(guard.checkSavedSession(session, { [CURRENT_ULTIMATE_MODEL_ID]: modelSpec }).allowed, false);
}
const synthetic = createUltimateAdmissionGuard([fixtureRelease]);
assert.equal(synthetic.checkProfile(profile, context, modelSpec).allowed, true);
assert.equal(synthetic.checkSavedSession(session, { [CURRENT_ULTIMATE_MODEL_ID]: modelSpec }).allowed, true);
assert.equal(synthetic.checkProfile(profile, { ...context, gridSize: 15 }, modelSpec).code, "ULTIMATE_CONTEXT_NOT_QUALIFIED");
assert.equal(synthetic.checkProfile(profile, context, { ...modelSpec, asset_sha256: "f".repeat(64) }).allowed, false);
assert.equal(synthetic.checkProfile(profile, context, { ...modelSpec, training: { identity: "e".repeat(64) } }).allowed, false);
assert.equal(synthetic.checkProfile(profile, context).allowed, false);
assert.equal(createUltimateAdmissionGuard([fixtureRelease, fixtureRelease]).checkProfile(profile, context, modelSpec).allowed, false);
assert.equal(defaults.checkSavedSession({ ...session, settings: {} }).allowed, false);
fixtureRelease.promotionStatus = "FAIL";
assert.equal(synthetic.checkProfile(profile, context, modelSpec).allowed, true, "Registry is copied at construction");

const experiment = { entry: "isolated-experiment", isolated: true, candidateOnly: true, productionPromoted: false,
  experimentIdentity: "e".repeat(64), modelId: "multiplayer-ultimate-heuristic-v1-experiment" };
const research = checkIsolatedUltimateResearch(experiment);
assert.equal(research.allowed, true);
assert.equal(research.productionPromoted, false);
assert.equal(research.persistAsProductChoice, false);
assert.equal(defaults.checkProfile({ ...profile, modelId: experiment.modelId }, context, modelSpec).allowed, false);
for (const patch of [{ entry: "product" }, { isolated: false }, { candidateOnly: false },
  { productionPromoted: true }, { experimentIdentity: null }, { modelId: CURRENT_ULTIMATE_MODEL_ID }])
  assert.equal(checkIsolatedUltimateResearch({ ...experiment, ...patch }).allowed, false);
assert.equal(JSON.stringify({ context, profile, modelSpec, session }), unchanged, "Admission must never rewrite profiles or saves");
console.log(JSON.stringify({ status: "PASS_ULTIMATE_ADMISSION_HELPER_ONLY", realQualifiedReleases: 0,
  scope: "Synthetic pure-function fixtures; no product integration, scientific qualification, browser or playing-strength claim" }));
