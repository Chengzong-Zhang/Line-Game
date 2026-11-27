import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Reuse the complete engine differential without editing the already frozen
// Web harness or writing into its evidence directory. No timing mode here.
assert.ok(process.argv.includes("--verify"), "Pass --verify");
assert.ok(!process.argv.includes("--profile") && !process.argv.includes("--benchmark"), "This wrapper is correctness-only");
const rootIndex = process.argv.indexOf("--minigame-root");
assert.ok(rootIndex >= 0 && process.argv[rootIndex + 1], "Pass --minigame-root <checkout>");
const miniRoot = path.resolve(process.argv[rootIndex + 1]);
const miniEngine = pathToFileURL(path.join(miniRoot, "web/web前端/GameEngine.js"));
const repo = new URL("../../../../", import.meta.url);
const harnessUrl = new URL("web/web前端/tests/engine-perf-20261022.mjs", repo);
const baselineUrl = new URL("local_artifacts/parallel-performance-20261022-r2/minigame-core-merge/mini-before.js", repo);
const hash = value => createHash("sha256").update(value).digest("hex");
const originalHarness = await readFile(harnessUrl, "utf8");
assert.equal(hash(originalHarness), "2e0c61c4013193bd8b5d21724e7c6563d9324924c36b3ec3f00b74683c48923f", "Web harness changed; review wrapper before reusing");
const miniSource = await readFile(miniEngine, "utf8");
assert.equal(hash(miniSource), "b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0", "Merged source changed");
assert.equal(hash(await readFile(baselineUrl)), "36a29ec9aea590cf790fae6f8e36d486ff90574e5e1a4bbaa54a543661fde06b", "Mini baseline changed");

let adapted = originalHarness;
function replaceOnce(before, after) {
  assert.equal(adapted.split(before).length, 2, `Expected one occurrence: ${before}`);
  adapted = adapted.replace(before, after);
}
replaceOnce('import Current from "../GameEngine.js";', `const { default: Current } = await import(${JSON.stringify(`data:text/javascript;base64,${Buffer.from(miniSource).toString("base64")}`)});`);
replaceOnce('from "./frame-latency-fixtures.mjs"', `from ${JSON.stringify(new URL("web/web前端/tests/frame-latency-fixtures.mjs", repo).href)}`);
replaceOnce('new URL("../../../local_artifacts/parallel-performance-20261022/baseline/web/GameEngine.js", import.meta.url)', `new URL(${JSON.stringify(baselineUrl.href)})`);
replaceOnce('new URL("../GameEngine.js", import.meta.url)', `new URL(${JSON.stringify(miniEngine.href)})`);
replaceOnce('new URL("../../../docs/verification/parallel-performance-20261022/engine/", import.meta.url)', `new URL(${JSON.stringify(new URL("./", import.meta.url).href)})`);
await import(`data:text/javascript;base64,${Buffer.from(adapted).toString("base64")}`);
const evidenceUrl = new URL("equivalence.json", import.meta.url);
const evidence = JSON.parse(await readFile(evidenceUrl, "utf8"));
evidence.scope = "Mini Game exact core differential against its own pre-merge baseline; not device frame latency";
evidence.harness = {
  originalSha256: hash(originalHarness),
  wrapperSha256: hash(await readFile(new URL(import.meta.url))),
  adaptedSha256: hash(adapted),
  replacements: ["engine import", "fixture import URL", "mini baseline URL", "current source URL", "isolated evidence directory"],
};
await writeFile(evidenceUrl, JSON.stringify(evidence, null, 2) + "\n");
console.log(JSON.stringify({ status: "PASS_MINIGAME_CORE_DIFFERENTIAL", hashes: evidence.hashes, differential: evidence.differential }));
