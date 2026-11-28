// Isolated two-import experiment; shared modules and production stay unchanged.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const original = await readFile(new URL("../../web前端/AIWorker.js", import.meta.url), "utf8");
assert.equal(sha(original), "bb1aec87a82e025f2c23a5ca8f5708fc76337972788ec3868fca0a42cee9ab29");
let candidate = original;
for (const [before, after] of [
  ['from "./GameEngine.js?v=20261021-boardshapes1"', 'from "./GameEngine.js"'],
  ['from "./AIEngine.js?v=20261020-three1"', 'from "./AIEngine.js"'],
]) {
  assert.equal(candidate.split(before).length, 2);
  candidate = candidate.replace(before, after);
}
const rebind = source => source.replaceAll('"./', '"../../web前端/');
const oracle = rebind(original), isolated = rebind(candidate);
await writeFile(new URL("./AIWorkerV6Oracle.generated.mjs", import.meta.url), oracle, { flag: "wx" });
await writeFile(new URL("./AIWorkerCoreIdentity.generated.mjs", import.meta.url), isolated, { flag: "wx" });
console.log(JSON.stringify({ status: "PREPARED_TWO_CORE_IMPORT_IDENTITY_EXPERIMENT", productionSha256: sha(original),
  oracleSha256: sha(oracle), candidateSha256: sha(isolated), applicationCandidateSha256: sha(candidate),
  scope: "Only AIWorker GameEngine and AIEngine import queries removed; shared files and all five lazy strategy imports unchanged" }));
