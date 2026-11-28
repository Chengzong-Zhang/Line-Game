// Read-only scope audit of the actual integrated files; no search/model run.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = value => createHash("sha256").update(value).digest("hex");
const read = relative => readFile(new URL(relative, import.meta.url), "utf8");
const normalized = value => value.replaceAll("\r\n", "\n");
const indexBytes = await read("../../../local_artifacts/multiplayer-20261023/teacher-runtime-v5/frozen-files.json");
assert.equal(sha(indexBytes), "2594770e7d2b1feb5f090bf5a5a0953677c41900f4256a653cca9baf1be95510");
const frozen = JSON.parse(indexBytes), unchanged = {};
for (const [name, expected] of Object.entries(frozen)) {
  if (name === "integrity" || name === "MultiplayerRollout.js") continue;
  const bytes = await readFile(new URL(`../../web前端/${name.replaceAll("\\", "/")}`, import.meta.url));
  assert.equal(sha(bytes), expected, name); unchanged[name] = expected;
}
const rollout = await read("../../web前端/MultiplayerRollout.js"), worker = await read("../../web前端/AIWorker.js");
assert.equal(sha(rollout), "645356436f1900c69837e867e702ee63c5ff04a8494d3069faa9508b4202d805");
assert.equal(sha(worker), "bb1aec87a82e025f2c23a5ca8f5708fc76337972788ec3868fca0a42cee9ab29");
const deadline = await read("./MultiplayerRootDeadlineRollout.generated.mjs");
assert.equal(sha(deadline), "6d4fc60a6a22d78c4ec4918869c5d8a1e853f239fcd18bc6088951faae0ce1ae");
const contextLine = "        const validationNodes = engine._getPlayerNodes(player), validationHashOrder = engine._getStateHashOrder();\n";
assert.equal(normalized(rollout).split(contextLine).length, 2);
const schedulingOnly = normalized(rollout).replace(contextLine, "")
  .replace("engine._evaluateMove(move.point, player, validationNodes, validationHashOrder).legal", "engine._evaluateMove(move.point, player).legal")
  .replace("engine._evaluateMove(completeLinearRanking[index].point, player, validationNodes, validationHashOrder).legal", "engine._evaluateMove(completeLinearRanking[index].point, player).legal");
assert.equal(schedulingOnly, normalized(deadline.replaceAll('from "../../web前端/', 'from "./')));
const oldRollout = await read("../../../local_artifacts/multiplayer-20261023/teacher-runtime-v5/frozen/MultiplayerRollout.js");
assert.equal(sha(oldRollout), frozen["MultiplayerRollout.js"]);
const oldStart = normalized(oldRollout).indexOf("        const seen = new Set();");
const newStart = normalized(rollout).indexOf("        // Check the complete cheap ranking contract");
const suffix = "      const roots = completeLinearRanking";
assert.equal(normalized(rollout).slice(0, newStart), normalized(oldRollout).slice(0, oldStart));
assert.equal(normalized(rollout).slice(normalized(rollout).indexOf(suffix)), normalized(oldRollout).slice(normalized(oldRollout).indexOf(suffix)));
const lazy = await read("./AIWorkerLazy.generated.mjs");
assert.equal(sha(lazy), "5cbc08d6fbc9db8f0ac847f0ec31f05e7eb04730f5fb6775eea0df5977ffe9ca");
assert.equal(worker, lazy.replaceAll('"../../web前端/', '"./').replace(/(?:\r?\n){3,}/g, "\r\n\r\n"));
assert.equal((worker.match(/^import /gm) ?? []).length, 3);
assert.equal((worker.match(/await import\(/g) ?? []).length, 5);
const report = { status: "PASS_MULTIPLAYER_V6_STATIC_INDEPENDENT_SCOPE", command: [process.execPath, ...process.argv.slice(1)],
  files: { "MultiplayerRollout.js": sha(rollout), "AIWorker.js": sha(worker) }, unchangedV5Files: unchanged,
  checks: ["Actual Rollout is reviewed deadline candidate plus exactly one node/hash-order preparation and two argument extensions",
    "Rollout prefix and suffix outside fallback validation match frozen v5", "Actual Worker matches VM-verified candidate after path/blank-line normalization",
    "27 indexed v5 source/asset files outside Rollout are unchanged"],
  limits: ["Static source-scope audit only; not actual Worker/browser, strength or latency evidence",
    "Deadline scheduling defers unused native faults and can change invalid-input error ordering",
    "Lazy imports intentionally turn strategy import failures into request-scoped ERROR"] };
assert.equal(Object.keys(unchanged).length, 27);
assert.ok(process.argv[2]); await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, unchangedFiles: Object.keys(unchanged).length }));
