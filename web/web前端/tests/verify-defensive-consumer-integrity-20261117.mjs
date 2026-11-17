import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { GameEngine } from "../GameEngine.js";
import { serializeEngineState } from "../AIStateProtocol.js";
import { defensiveDataMain } from "../../tools/defensive-training-data-v1.mjs";
import { defensiveTrainMain, loadDefensiveDataset } from "../../tools/train-defensive-policy-v1.mjs";
import { atomic, root, sealed, sha, unseal } from "../../tools/neural-posttraining-data-v2.mjs";

const out = resolve(root, "working/tmp/high-level-ai-20261117/consumer-integrity", process.argv[2] || "fixed");
await mkdir(out, { recursive: true });
const data = resolve(out, "data"), input = resolve(out, "input.json");
function position(rulesVersion) {
  const engine = new GameEngine({ gridSize: 5, playerCount: 2, rulesVersion, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const point of [[2, 0], [3, 1], [0, 1], [0, 4]]) assert.equal(engine.playMove(point).success, true);
  return serializeEngineState(engine);
}
await writeFile(input, JSON.stringify([{ id: "train", split: "train", state: position("territory-v3") },
  { id: "validation", split: "validation", state: position("territory-v2") }]));
assert.equal(await defensiveDataMain(["--input", input, "--run-root", data, "--max-new-units", "2",
  "--time-ms-per-label", "5000", "--max-nodes-per-label", "10000"]), 0);
const manifestPath = resolve(data, "manifest.json"), manifestBytes = await readFile(manifestPath);
const manifest = JSON.parse(manifestBytes), originals = await Promise.all(manifest.samples.map(r => readFile(resolve(data, r.path))));
assert.equal((await loadDefensiveDataset(data)).samples.length, 2);
const outcomes = {};
async function trial(name, mutate) {
  const m = structuredClone(manifest), values = originals.map(b => unseal(JSON.parse(b)));
  await mutate(m, values);
  for (let i = 0; i < values.length; i++) {
    await atomic(resolve(data, manifest.samples[i].path), sealed(values[i]));
    m.samples[i].sha256 = sha(await readFile(resolve(data, manifest.samples[i].path)));
  }
  await writeFile(manifestPath, JSON.stringify(m));
  const evidence = resolve(out, "mutations", name);
  await mkdir(evidence, { recursive: true });
  await writeFile(resolve(evidence, "manifest.json"), await readFile(manifestPath));
  for (let i = 0; i < values.length; i++)
    await writeFile(resolve(evidence, `${i}.json`), await readFile(resolve(data, manifest.samples[i].path)));
  try { await loadDefensiveDataset(data); outcomes[name] = "ACCEPTED"; }
  catch (error) { outcomes[name] = `REJECTED: ${error.message}`; }
  await writeFile(manifestPath, manifestBytes);
  for (let i = 0; i < originals.length; i++) await writeFile(resolve(data, manifest.samples[i].path), originals[i]);
}
await trial("empty_sources", m => { m.source_hashes = {}; });
await trial("missing_source", m => { delete m.source_hashes[Object.keys(m.source_hashes)[0]]; });
await trial("bad_source_hash", m => { m.source_hashes[Object.keys(m.source_hashes)[0]] = "x"; });
await trial("missing_identity", (m, values) => { delete m.identity; values.forEach(v => delete v.identity); });
await trial("bad_identity", (m, values) => { m.identity = "x"; values.forEach(v => { v.identity = "x"; }); });
await trial("bad_input_hash", m => { m.input_sha256 = "x"; });
await trial("cross_split_duplicate", (m, values) => {
  values[1] = { ...structuredClone(values[0]), id: m.samples[1].id, split: m.samples[1].split };
});
await trial("noncanonical_sample_path", m => { m.samples[0].path = "samples/../samples/train.json"; });
if (process.argv[3] === "expect-reject") {
  for (const [name, outcome] of Object.entries(outcomes)) assert.match(outcome, /^REJECTED:/, `${name}: ${outcome}`);
  const model = resolve(out, "model"), clean = resolve(out, "clean-model");
  const args = ["--data-root", data, "--run-root", model, "--updates", "2", "--max-new-units", "2"];
  assert.equal(await defensiveTrainMain([...args, "--fault-after-checkpoint"]), 79);
  assert.equal(await defensiveTrainMain(args), 0);
  assert.equal(await defensiveTrainMain(["--data-root", data, "--run-root", clean, "--updates", "2", "--max-new-units", "2"]), 0);
  assert.deepEqual(unseal(JSON.parse(await readFile(resolve(model, "checkpoint.json")))).weights,
    unseal(JSON.parse(await readFile(resolve(clean, "checkpoint.json")))).weights);
}
await writeFile(resolve(out, "outcomes.json"), JSON.stringify({ outcomes, input_sha256: sha(await readFile(input)),
  manifest_sha256: sha(manifestBytes), source_hashes: manifest.source_hashes }, null, 2));
console.log(JSON.stringify({ out, outcomes }));
