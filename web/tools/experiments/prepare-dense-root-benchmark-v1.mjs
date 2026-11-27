// Static preparation only. Both measured variants use the same integrated v6
// Rollout; only FastMultiplayerPolicy's metric implementation differs.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = value => createHash("sha256").update(value).digest("hex");
const template = await readFile(new URL("./benchmark-root-context-v2.mjs", import.meta.url), "utf8");
assert.equal(sha(template), "f2c990a40d791f82193c2d32adb7304f8e36a58d07aab1a31fdbd97d23b3332b");
const rollout = await readFile(new URL("../../web前端/MultiplayerRollout.js", import.meta.url));
assert.equal(sha(rollout), "645356436f1900c69837e867e702ee63c5ff04a8494d3069faa9508b4202d805");
const denseFiles = ["MultiplayerDenseMetrics.mjs", "MultiplayerDenseSearch.generated.mjs",
  "MultiplayerDenseRuntime.generated.mjs", "MultiplayerDenseRollout.generated.mjs"];
const denseHashes = Object.fromEntries(await Promise.all(denseFiles.map(async name =>
  [`./${name}`, sha(await readFile(new URL(`./${name}`, import.meta.url)))])));
let source = template;
function once(before, after) {
  assert.equal(source.split(before).length, 2, `Unique template section: ${before}`);
  source = source.replace(before, after);
}
once('.concat(["./MultiplayerRootContextRollout.generated.mjs", "./benchmark-root-context-v2.mjs"]);',
  `.concat(${JSON.stringify([...Object.keys(denseHashes), "./benchmark-dense-root-v1.mjs"])});`);
once('"./MultiplayerRootContextRollout.generated.mjs": "cf103b30628d15022b7189be8c25e00b7005ddfaa78f75521835f1d683856cc4",',
  Object.entries(denseHashes).map(([name, hash]) => `${JSON.stringify(name)}: ${JSON.stringify(hash)},`).join("\n  "));
once('"../../web前端/MultiplayerRollout.js": "7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd",',
  '"../../web前端/MultiplayerRollout.js": "645356436f1900c69837e867e702ee63c5ff04a8494d3069faa9508b4202d805",');
once('{ MultiplayerRolloutAI: RootContextRollout }]', '{ FastMultiplayerPolicy: DenseFast }]');
once('import("./MultiplayerRootContextRollout.generated.mjs")', 'import("./MultiplayerDenseRuntime.generated.mjs")');
once('const AI = variant === "original" ? MultiplayerRolloutAI : RootContextRollout;\n      const ai = new AI({ ...options, fallbackPolicy: new FastMultiplayerPolicy(medium.policySpec) });',
  'const Policy = variant === "original" ? FastMultiplayerPolicy : DenseFast;\n      const ai = new MultiplayerRolloutAI({ ...options, fallbackPolicy: new Policy(medium.policySpec) });');
source = source.replaceAll("benchmark-root-context-v2.mjs", "benchmark-dense-root-v1.mjs")
  .replaceAll("ROOT_CONTEXT", "DENSE_ROOT").replaceAll("lifeline-root-context-root-only-benchmark", "lifeline-dense-root-only-benchmark")
  .replace(/\bcontext\b/g, "dense");
once('"No candidate/depth/budget/scoring changes", "Atomic checkpoints contain completed, exact-validated pairs only"',
  '"No candidate/depth/budget/scoring changes", "Both variants run integrated v6 Rollout; dense change is limited to full fallback ranking in this root-only measurement",\n      "Dense continuation performance is not measured", "Atomic checkpoints contain completed, exact-validated pairs only"');
source = source.replace("// PREPARED ONLY: run in an explicitly coordinated CPU window.",
  "// PREPARED ONLY: dense fallback ranking under the same v6 root preparation.\n// Run in an explicitly coordinated CPU window.");
await writeFile(new URL("./benchmark-dense-root-v1.mjs", import.meta.url), source, { flag: "wx" });
console.log(JSON.stringify({ status: "PREPARED_DENSE_ROOT_ONLY_BENCHMARK", sha256: sha(source), denseHashes,
  scope: "Four size15 states, warm plus three alternating pairs, v6 Rollout/nodeBudget1 both sides, 14-second measuring stop" }));
