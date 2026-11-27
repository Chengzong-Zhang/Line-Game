// Read-only metadata identity and native geometry audit; no training or promotion.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../GameEngine.js";
import { encodeMultiplayerPosition, createMultiplayerModel } from "../MultiplayerModel.js";
import { serializeEngineState } from "../AIStateProtocol.js";

const [oldDirectory, newDirectory, reportFile] = process.argv.slice(2);
assert.ok(oldDirectory && newDirectory && reportFile, "Pass previous/new output directories and a new report path");
const hash = b => createHash("sha256").update(b).digest("hex");
const inputs = new Map();
async function tracked(path) { const full = resolve(path), bytes = await readFile(full); inputs.set(full, hash(bytes)); return bytes; }
const oldBytes = await tracked(resolve(oldDirectory, "manifest.json")), newBytes = await tracked(resolve(newDirectory, "manifest.json"));
const oldManifest = JSON.parse(oldBytes), nextManifest = JSON.parse(newBytes);
assert.equal(hash(oldBytes), "3a8ec6cd3be8852bfe1d69cc43fbe02736d1c472bbc51d6bfa37b31cb94cd714", "Original v3 evidence changed");
const omit = (object, names) => Object.fromEntries(Object.entries(object).filter(([name]) => !names.includes(name)));
assert.deepEqual(omit(nextManifest, ["models", "integrity"]), omit(oldManifest, ["models", "integrity"]));
assert.equal(nextManifest.models.length, 2);
const find = (m, id) => m.models.find(s => s.id === id);
const easy = find(nextManifest, "multiplayer-easy-v1"), oldEasy = find(oldManifest, "multiplayer-easy-v1");
const next = find(nextManifest, "multiplayer-ultimate-v1"), old = find(oldManifest, "multiplayer-ultimate-v1");
assert.deepEqual(easy, oldEasy); assert.equal(easy.training.updates, 300);
const allowed = ["action_contract", "browser_inference", "input_contract"];
assert.deepEqual(omit(next, allowed), omit(old, allowed), "Weights, tensors, provenance, training or other non-runtime metadata changed");
const raw = await tracked(resolve(newDirectory, next.asset)), previousRaw = await tracked(resolve(oldDirectory, old.asset));
assert.deepEqual(raw, previousRaw); assert.equal(raw.length, 252684); assert.equal(hash(raw), next.asset_sha256);
assert.equal(next.asset_sha256, "34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a");
assert.equal(next.prior_policy_updates + next.training.updates, 475);
assert.equal(nextManifest.strength_verified, false);
assert.equal(next.action_contract.point_count, "engine.validPositions.length");
assert.deepEqual(next.action_contract.point_count_by_board_shape, { triangle: "n*(n+1)/2", hexagon: "1+3*n*(n-1)" });
assert.equal(next.action_contract.pass_index, "point_count");
assert.deepEqual(omit(next.action_contract, ["point_count", "point_count_by_board_shape", "n", "policy_output"]), omit(old.action_contract, ["point_count"]));
assert.equal(Object.hasOwn(next.browser_inference, "player_count"), false);
assert.deepEqual(next.browser_inference.player_counts, [3,4,5,6]);
assert.deepEqual(next.browser_inference.board_size_range, [5,15]);
assert.deepEqual(next.browser_inference.rules_versions, ["territory-v2"]);
assert.deepEqual(next.browser_inference.board_shape_by_player_count, { 3: "triangle", 4: "hexagon", 5: "hexagon", 6: "hexagon" });
assert.deepEqual(next.input_contract.coordinate_scale_by_board_shape, { triangle: "n-1", hexagon: "2*(n-1)" });
assert.deepEqual(next.input_contract.features, ["empty","own_node","own_line","opponent_node","opponent_line",
  "x/coordinate_scale","y/coordinate_scale","boundary","own_start","opponent_start","clamped_skips/2"]);
const files = ["../GameEngine.js", "../MultiplayerModel.js", "../ResearchAI.js", "../AIStateProtocol.js",
  "./verify-multiplayer-runtime-metadata.mjs", "../../tools/assemble-multiplayer-stages-v2.py"];
for (const file of files) await tracked(fileURLToPath(new URL(file, import.meta.url)));
const model = createMultiplayerModel(next, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const cells = [];
for (const players of [3,4,5,6]) for (let size = 5; size <= 15; size++) {
  const engine = new GameEngine({ playerCount: players, gridSize: size, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  const before = JSON.stringify(serializeEngineState(engine));
  const encoded = encodeMultiplayerPosition(engine), expected = players === 3 ? size*(size+1)/2 : 1+3*size*(size-1);
  assert.equal(engine.boardShape, next.browser_inference.board_shape_by_player_count[players]);
  assert.equal(engine.validPositions.length, expected); assert.equal(encoded.passIndex, expected);
  assert.equal(encoded.features.length, 11*expected);
  const scale = (size-1)*(players === 3 ? 1 : 2);
  for (let i = 0; i < expected; i++) {
    const point = engine.validPositions[i];
    assert.ok(Math.abs(encoded.features[i*11+5] - point[0]/scale) < 1e-6);
    assert.ok(Math.abs(encoded.features[i*11+6] - point[1]/scale) < 1e-6);
    if (i) { const prior = engine.validPositions[i-1]; assert.ok(point[1] > prior[1] || point[1] === prior[1] && point[0] > prior[0]); }
  }
  for (const opponent of engine.activePlayers.filter(player => player !== engine.currentPlayer)) {
    const index = engine._keyToIdx.get(engine.initialPositions[opponent].join(","));
    assert.equal(encoded.features[index*11+3], 1); assert.equal(encoded.features[index*11+9], 1);
  }
  const output = model.evaluate(engine);
  assert.equal(output.pointScores.length, expected);
  assert.deepEqual(output.priors.map(p => p.actionIndex).sort((a,b) => a-b), [...encoded.legal].sort((a,b) => a-b));
  assert.ok(output.priors.every(p => p.actionIndex < encoded.passIndex && Number.isFinite(p.prior)));
  assert.ok(Math.abs(output.priors.reduce((sum,p) => sum+p.prior, 0)-1) < 1e-8);
  assert.equal(JSON.stringify(serializeEngineState(engine)), before);
  cells.push({ players, size, boardShape: engine.boardShape, pointCount: expected, passIndex: encoded.passIndex,
    coordinateScale: scale, legalPlacements: output.priors.length });
}
const fieldChanges = [];
function diff(a, b, path = "ultimate") {
  for (const name of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const before = a[name], after = b[name], field = `${path}.${name}`;
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    if (before && after && !Array.isArray(before) && !Array.isArray(after) && typeof before === "object" && typeof after === "object") diff(before, after, field);
    else fieldChanges.push({ field, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) });
  }
}
diff(old, next);
assert.ok(fieldChanges.every(change => allowed.some(name => change.field.startsWith(`ultimate.${name}.`))));
for (const [path, expected] of inputs) assert.equal(hash(await readFile(path)), expected, `Input changed during metadata audit: ${path}`);
const report = { status: "PASS_MULTIPLAYER_METADATA_ONLY_NATIVE_GEOMETRY", oldManifestSha256: hash(oldBytes),
  manifestSha256: hash(newBytes), assetSha256: hash(raw), assetBytes: raw.length,
  simpleSpecUnchanged300: true, allUltimateNonRuntimeMetadataUnchanged: true, selectedLineageUpdates: 475,
  sourceHashes: Object.fromEntries(inputs), fieldChanges, cells, actualModelInferenceOnAll44NativeCells: true,
  command: [process.execPath, ...process.argv.slice(1)],
  boundaries: ["Metadata correction only; old v3 manifest and all training reports remain unchanged.",
    "Native dimensions/features/placement mask verified; this is not a strength or latency evaluation.",
    "Application asset manifest is not copied by this verifier."] };
await writeFile(reportFile, JSON.stringify(report, null, 2)+"\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, manifestSha256: report.manifestSha256, assetSha256: report.assetSha256,
  nativeCells: cells.length, fieldsChanged: fieldChanges.length }));
