import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";

// Re-run the unchanged frozen-r4 suite with only its bundled engine replaced
// by the exact pre-integration source. Never modify live source or fixtures.
const index = process.argv.indexOf("--minigame-root");
assert.ok(index >= 0 && process.argv[index + 1], "Pass --minigame-root <checkout>");
const miniRoot = path.resolve(process.argv[index + 1]);
const repo = new URL("../../../../", import.meta.url);
const artifacts = new URL("local_artifacts/parallel-performance-20261022/minigame-core-merge/", repo);
const baseline = await readFile(new URL("mini-before.js", artifacts), "utf8");
const sha = value => createHash("sha256").update(value).digest("hex");
assert.equal(sha(baseline), "9d88e2716134355b1388a98f9a36679e3f68f370c6cb00e4501d4cf8cdf3758e");
const originalUrl = pathToFileURL(path.join(miniRoot, "wechat/minigame/tests/multiplayer-rules-codec.test.mjs"));
const original = await readFile(originalUrl, "utf8");
const require = createRequire(path.join(miniRoot, "wechat/minigame/package.json"));
let adapted = original.replaceAll("import.meta.url", JSON.stringify(originalUrl.href));
function once(from, to) {
  assert.equal(adapted.split(from).length, 2, `Expected one occurrence: ${from}`);
  adapted = adapted.replace(from, to);
}
once("from 'esbuild'", `from ${JSON.stringify(pathToFileURL(require.resolve("esbuild")).href)}`);
once("const options = {", "const injectedEngineLoads = [];\nconst options = {");
once("plugins: [{ name: 'cache-query'", `plugins: [{ name: 'frozen-mini-engine', setup(b) {
    b.onLoad({ filter: /[\\\\/]GameEngine\\.js$/ }, args => { injectedEngineLoads.push(args.path); return { contents: ${JSON.stringify(baseline)}, loader: 'js' }; });
  } }, { name: 'cache-query'`);
const proofUrl = new URL("baseline-r4-engine-loads.json", artifacts);
adapted += `\nassert.ok(injectedEngineLoads.length >= 2, 'Both bundle builds must load the frozen engine');
await fs.writeFile(${JSON.stringify(fileURLToPath(proofUrl))}, JSON.stringify({ paths: injectedEngineLoads, sourceSha256: ${JSON.stringify(sha(baseline))} }));\n`;
const adaptedUrl = new URL("baseline-r4-probe.test.mjs", artifacts);
await writeFile(adaptedUrl, adapted);
const child = spawnSync(process.execPath, ["--test", "--test-concurrency=1", "--test-timeout=180000", fileURLToPath(adaptedUrl)], {
  cwd: miniRoot, encoding: "utf8", timeout: 180000, maxBuffer: 8 * 1024 * 1024,
});
const output = `${child.stdout ?? ""}${child.stderr ?? ""}`;
await writeFile(new URL("baseline-r4-tests.tap", artifacts), output);
const loaded = JSON.parse(await readFile(proofUrl, "utf8"));
assert.ok(loaded.paths.length >= 2);
assert.equal(loaded.sourceSha256, sha(baseline));
function failures(tap) {
  return [...tap.matchAll(/^not ok \d+ - (.+)\r?\n([\s\S]*?)(?=^# Subtest:|^1\.\.|$(?![\s\S]))/gm)].map(match => ({
    name: match[1],
    // The assertion's rendered expected/actual diff is independent of timing,
    // test location and stack paths; require an exact match, not just a count.
    assertion: match[2].match(/  error: \|-\r?\n([\s\S]*?)\r?\n  code:/)?.[1].replaceAll("\r\n", "\n"),
  }));
}
const baselineFailures = failures(output);
const integration = await readFile(new URL("integration-tests.tap", artifacts), "utf8");
const integrationFailures = failures(integration);
assert.equal(child.status, 1, "Expected the existing frozen-r4 mismatch");
assert.equal(baselineFailures.length, 3);
assert.ok(baselineFailures.every(item => item.assertion));
assert.deepEqual(baselineFailures, integrationFailures, "Current failures differ from pre-integration baseline");
const result = {
  status: "BASELINE_ALREADY_FAILING",
  scope: "Exact unchanged frozen-r4 suite, pre-integration engine injected at bundle load only",
  baselineSha256: sha(baseline),
  suiteSha256: sha(original),
  wrapperSha256: sha(await readFile(new URL(import.meta.url))),
  adaptedSha256: sha(adapted),
  baselineExitCode: child.status,
  baselinePass: Number(output.match(/^# pass (\d+)/m)?.[1]),
  baselineFail: baselineFailures.length,
  sameFailureNamesAndAssertions: true,
  injectedEngineLoads: loaded,
  integrationPass: 53,
  integrationFail: 3,
  failures: baselineFailures,
};
await writeFile(new URL("baseline-r4-failures.json", import.meta.url), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ ...result, failures: baselineFailures.map(item => item.name) }));
