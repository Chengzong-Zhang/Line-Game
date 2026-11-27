// Filesystem-only generation/sealing. Does not import engines or run searches.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const read = name => readFile(new URL(name, import.meta.url));
const frozenWrite = async (name, text) => {
  const previous = await read(name).catch(error => error.code === "ENOENT" ? null : Promise.reject(error));
  if (previous) assert.equal(sha(previous), sha(text), `Frozen file differs: ${name}`);
  else await writeFile(new URL(name, import.meta.url), text, { flag: "wx" });
};
const v1Bytes = await read("./hard-heuristic-anytime-v1.manifest.json"), v1 = JSON.parse(v1Bytes);
for (const [name, expected] of Object.entries(v1.sourceHashes)) assert.equal(sha(await read(name)), expected, name);
const original = (await read("./MultiplayerHardHeuristicRollout.generated.mjs")).toString("utf8");
const before = "const started = performance.now(), deadline = started + this.timeMs;";
assert.equal(original.split(before).length, 2);
const generated = original.replace(before, "const started = performance.now(), deadline = this.absoluteDeadline ?? (started + this.timeMs);");
await frozenWrite("./MultiplayerHardHeuristicRolloutV2.generated.mjs", generated);
const sourceHashes = { ...v1.sourceHashes, "./hard-heuristic-anytime-v1.manifest.json": sha(v1Bytes) };
for (const name of ["./HardDeadlineFallbackV2.mjs", "./MultiplayerHardHeuristicRuntimeV2.generated.mjs",
  "./MultiplayerHardHeuristicRolloutV2.generated.mjs", "./prepare-hard-heuristic-anytime-v2.mjs",
  "./verify-hard-heuristic-anytime-v2.mjs"]) sourceHashes[name] = sha(await read(name));
await frozenWrite("./hard-heuristic-anytime-v2.manifest.json", JSON.stringify({
  schema: "lifeline-hard-heuristic-anytime-experiment-v2", status: "STATIC_PREPARED_NOT_RUN",
  sourceHashes, predecessorManifestSha256: sha(v1Bytes), productionEdited: false,
  options: { absoluteDeadlineMs: 650, rolloutPlies: [12,24], responsePolicies: "unchanged-single-medium",
    candidateCap: null, allowPass: true, rootPriors: null },
  algorithmChange: true, fallbackChanged: true,
  fallbackPublication: ["complete-original-linear", "complete-original-v4",
    "complete-v4-roots-with-all-original-responses-and-complete-baseline",
    "partial-linear-explicit-baselineComplete-false", "deadline-pass-never-no-legal-placement"],
  limits: ["Prepared only; no correctness, timing, strength, integration or browser PASS",
    "Cooperative absolute deadline; indivisible native work and final legality validation may overshoot",
    "A new algorithm and new fallback policy, not equivalent pruning or strength preservation",
    "Complete v4 equivalence is required only when every original shortlisted root finishes",
    "Existing teacher qualification and paired strength gates still apply"],
}, null, 2) + "\n");
console.log(JSON.stringify({ status: "STATIC_PREPARED_NOT_RUN", generated: "MultiplayerHardHeuristicRolloutV2.generated.mjs", sourceHashes }));
