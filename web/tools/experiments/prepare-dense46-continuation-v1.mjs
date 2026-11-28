// Static preparation only. Generates isolated v6 candidates and trace-only
// correctness copies; no application source is changed and no game is searched.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { relative } from "node:path";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const web = new URL("../../web前端/", import.meta.url), repo = new URL("../../../", import.meta.url);
const pinned = {
  "GameEngine.js": "469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238",
  "AIEngine.js": "6738fe3a98a616dfd6c060636f5d2684fd49ebc561c95a96247db28c7170ccc3",
  "MultiplayerSearch.js": "90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5",
  "MultiplayerRollout.js": "645356436f1900c69837e867e702ee63c5ff04a8494d3069faa9508b4202d805",
  "MultiplayerRuntime.js": "f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914",
};
const sources = {};
for (const [name, expected] of Object.entries(pinned)) {
  sources[name] = await readFile(new URL(name, web), "utf8");
  assert.equal(sha(sources[name]), expected, `Changed baseline ${name}`);
}
const denseSource = await readFile(new URL("./MultiplayerDenseMetrics.mjs", import.meta.url));
assert.equal(sha(denseSource), "ac26ea5d5284726045febacf8041727baf39f1435854839d3c9a0976e9937c6d");
const replace = (source, before, after) => {
  assert.equal(source.split(before).length, 2, `Expected unique source segment: ${before}`);
  return source.replace(before, after);
};
const rebind = source => source.replaceAll('from "./', 'from "../../web前端/');
const originalSignature = "export function multiplayerMetrics(engine) {";
const dispatch = "\n  if (engine.playerCount >= 4 && engine.playerCount <= 6) return denseMultiplayerMetrics(engine);";
const search = 'import { denseMultiplayerMetrics } from "./MultiplayerDenseMetrics.mjs";\n'
  + replace(rebind(sources["MultiplayerSearch.js"]), originalSignature, originalSignature + dispatch);
// Remove precisely the candidate addition to recover the byte-exact baseline.
assert.equal(search.split("\n").slice(1).join("\n").replace(dispatch, ""), rebind(sources["MultiplayerSearch.js"]));
const originalRollout = rebind(sources["MultiplayerRollout.js"]);
const candidateRollout = replace(originalRollout, 'from "../../web前端/MultiplayerSearch.js"',
  'from "./MultiplayerDense46Search.generated.mjs"');
let runtime = rebind(sources["MultiplayerRuntime.js"]);
runtime = replace(runtime, 'from "../../web前端/MultiplayerSearch.js"', 'from "./MultiplayerDense46Search.generated.mjs"');
runtime = replace(runtime, 'from "../../web前端/MultiplayerRollout.js"', 'from "./MultiplayerDense46Rollout.generated.mjs"');
runtime = replace(runtime, 'new URL("./assets/research-ai/multiplayer-v1/",import.meta.url)',
  'new URL("../../web前端/assets/research-ai/multiplayer-v1/",import.meta.url)');

const instrument = source => {
  source = 'let observe = null;\nexport function observeDenseComparison(callback) { observe = callback; }\n' + source;
  source = replace(source, 'const apply = point => point === null ? engine.skipTurn() : engine.playMove(point);',
    `const apply = point => {
      const actor = engine.currentPlayer;
      const result = point === null ? engine.skipTurn() : engine.playMove(point);
      observe?.({ kind: "action", actor, point, success: result.success,
        hash: engine._computeStateHash(), turn: engine.turnCount,
        currentPlayer: engine.currentPlayer, gameOver: engine.gameOver,
        consecutiveSkips: engine.consecutiveSkips, historySize: engine.historyHashes.size });
      return result;
    };`);
  source = replace(source, 'const areas = canonicalAreas(), alive = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));',
    'const areas = canonicalAreas(), alive = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));\n      observe?.({ kind: "areas", areas });');
  source = replace(source, 'check(); restoreState(engine, root);',
    'check(); restoreState(engine, root);\n        observe?.({ kind: "response-start", point: move.point, plies, responseIndex });');
  source = replace(source, 'const result = leaf();',
    'const result = leaf();\n        observe?.({ kind: "response-complete", point: move.point, plies, responseIndex, result });');
  return source;
};
const outputs = {
  "MultiplayerDense46Search.generated.mjs": search,
  "MultiplayerDense46Rollout.generated.mjs": candidateRollout,
  "MultiplayerDense46Runtime.generated.mjs": runtime,
  "MultiplayerDense46OracleTrace.generated.mjs": instrument(originalRollout),
  "MultiplayerDense46CandidateTrace.generated.mjs": instrument(candidateRollout),
};
for (const [name, source] of Object.entries(outputs)) {
  const destination = new URL(name, import.meta.url);
  try { await writeFile(destination, source, { flag: "wx" }); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    assert.equal(await readFile(destination, "utf8"), source, `Refuse to overwrite different generated source: ${name}`);
  }
}

const sourceHashes = {};
const add = async url => {
  const plain = new URL(url); plain.search = ""; plain.hash = "";
  const key = relative(fileURLToPath(repo), fileURLToPath(plain)).replaceAll("\\", "/");
  if (key in sourceHashes) return;
  const bytes = await readFile(plain); sourceHashes[key] = sha(bytes);
  if (!/\.(?:m?js)$/.test(plain.pathname)) return;
  const text = bytes.toString();
  for (const match of text.matchAll(/(?:from\s+|import\s*\(\s*)["'](\.[^"']+)["']/g)) {
    const dependency = new URL(match[1], plain);
    if (/\.(?:m?js)$/.test(dependency.pathname)) await add(dependency);
  }
};
for (const name of Object.keys(outputs)) await add(new URL(name, import.meta.url));
for (const name of ["MultiplayerRuntime.js", "AIStateProtocol.js", "assets/research-ai/three-player-policy-v1.json",
  "assets/research-ai/hex-player-policy-v1.json"]) await add(new URL(name, web));
await add(new URL(import.meta.url));
await add(new URL("./verify-dense46-continuation-v1.mjs", import.meta.url));
await add(new URL("./benchmark-dense46-continuation-v1.mjs", import.meta.url));
const fixture = "local_artifacts/multiplayer-20261022/latency/fixtures.json";
await add(new URL(fixture, repo));
assert.equal(sourceHashes[fixture], "9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e");
const manifest = {
  schema: "lifeline-dense46-fixed-continuation-v1", revision: 2, status: "PREPARED_NOT_RUN",
  supersedes: "dense46-continuation-v1.manifest.json (never executed; JSON nonfinite move sentinels corrected before running)",
  createdAt: new Date().toISOString(), sourceHashes, fixture,
  cases: [3, 4, 5, 6].map(players => ({ id: `p${players}`, players, turn: players === 6 ? 96 : 128 })),
  settings: { nodeBudget: 4096, rolloutPlies: [12, 24], topN: 5, responsePolicy: "actual-medium-linear",
    timeBudget: "Infinity", correctnessWorkerStopMs: 55000, timingWorkerStopMs: 55000,
    timingWarmupPairs: 1, timingMeasuredPairs: 3 },
  scope: "Only metrics implementation dispatches to dense at 4–6 players. Every root, continuation policy, horizon, canonical scorer and node budget stays unchanged. Three-player metric function body stays byte-exact.",
  execution: "Run one named case/mode per explicitly reserved CPU window. A watchdog stop is INCOMPLETE. Do not launch an unattended batch without separate tested supervision/recovery.",
};
const destination = new URL("./dense46-continuation-v2.manifest.json", import.meta.url);
await writeFile(destination, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: manifest.status, files: Object.fromEntries(Object.entries(outputs).map(([name, value]) => [name, sha(value)])),
  sourceFiles: Object.keys(sourceHashes).length, manifest: fileURLToPath(destination) }));
