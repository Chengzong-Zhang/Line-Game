// Isolated import-scheduling experiment. Does not edit AIWorker or its dependencies.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const source = await readFile(new URL("../../web前端/AIWorker.js", import.meta.url), "utf8");
const sha = text => createHash("sha256").update(text).digest("hex");
assert.equal(sha(source), "06ea847818f03d1f06368000a7f4f63bdde9179d075977e519fcc72244356926");
const deferred = [
  ["neural-puct", "loadResearchModel, NeuralPUCTAI", "ResearchAI.js?v=20261020-three1"],
  ["model-free", "loadModelFreeModel, ModelFreeAI", "ModelFreeAI.js?v=20261020-three1"],
  ["multiplayer", "loadMultiplayerRuntime", "MultiplayerRuntime.js?v=20261022-multiplayer1"],
  ["three-player", "loadThreePlayerRuntime", "ThreePlayerRuntime.js?v=20261021-three4"],
  ["hex-player", "loadHexPlayerRuntime", "HexPlayerRuntime.js?v=20261021-hexsearch5"],
];
let candidate = source;
for (const [strategy, names, file] of deferred) {
  const line = `import { ${names} } from "./${file}";`;
  assert.equal(candidate.split(line).length, 2, `Unique original import: ${file}`);
  candidate = candidate.replace(line, "");
  const branch = `} else if (strategy === "${strategy}") {`;
  assert.equal(candidate.split(branch).length, 2, `Unique branch: ${strategy}`);
  candidate = candidate.replace(branch, `${branch}\n      const { ${names} } = await import("../../web前端/${file}");`);
}
candidate = candidate.replaceAll('from "./', 'from "../../web前端/');
const target = new URL("./AIWorkerLazy.generated.mjs", import.meta.url);
await writeFile(target, candidate, { flag: "wx" });
console.log(JSON.stringify({ status: "PREPARED_LAZY_WORKER_IMPORT_EXPERIMENT", sourceSha256: sha(source), candidateSha256: sha(candidate),
  scope: "Same three core static imports and exact branch bodies; five model/runtime imports deferred to selected strategy. No query/identity normalization." }));
