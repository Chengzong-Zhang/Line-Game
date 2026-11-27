// Generates an isolated Worker, a production-shaped app candidate and a compact
// unified patch. Does not change production modules or run any searches.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = value => createHash("sha256").update(value).digest("hex");
const once = (source, before, after) => {
  assert.equal(source.split(before).length, 2, `Unique integration anchor: ${before}`);
  return source.replace(before, after);
};
const originals = {};
for (const [name, hash] of Object.entries({
  "AIWorker.js": "67de533cd4f2ba790ae21993cdad69a97d5b730e51719f4fe76c076e7b0882a6",
  "OnlineApp.js": "4b7559ca8aa9ff03bcd9c44652e90bf5c65ffe9d883b6cb4f7a41d9061b7d2aa",
})) {
  originals[name] = await readFile(new URL(`../../web前端/${name}`, import.meta.url), "utf8");
  assert.equal(sha(originals[name]), hash, `Source changed: ${name}`);
}
const helper = await readFile(new URL("./MultiplayerAIWarmup.candidate.mjs", import.meta.url), "utf8");
const helperProduction = helper.replace('"../../web前端/MultiplayerRuntime.js?v=20261022-multiplayer1"',
  '"./MultiplayerRuntime.js?v=20261022-multiplayer1"')
  .replace("// Isolated candidate for MultiplayerAIWarmup.js. The application does not\n// import this experiment. Only resource loading is permitted in this module.",
    "// Resource-only prewarming for active local multiplayer matches.");
const crlf = text => text.replaceAll("\n", "\r\n");
const workerBranch = crlf(`  if (event.data?.type === "WARMUP") {
    try {
      const { warmMultiplayerResources } = await import("./MultiplayerAIWarmup.js?v=20261023-warmup1");
      await warmMultiplayerResources(event.data);
    } catch (_) {
      // Resource failure is speculative, never a formal result or request error.
      self.postMessage({ type: "WARMUP_FAILED" });
    }
    return;
  }
`);
const workerProduction = once(originals["AIWorker.js"], '  if (event.data?.type !== "COMPUTE") {',
  workerBranch + '  if (event.data?.type !== "COMPUTE") {');
assert.equal(workerProduction.replace(workerBranch, ""), originals["AIWorker.js"], "COMPUTE branch must stay byte-exact");
let app = originals["OnlineApp.js"];
app = 'import { MultiplayerWarmupSession } from "./MultiplayerAIWarmup.js?v=20261023-warmup1";\r\n' + app;
app = once(app, '    let aiWorker = null;', '    let aiWorker = null;\r\n    const multiplayerWarmup = new MultiplayerWarmupSession();');
const dropIdle = crlf(`          if (event.data?.type === "WARMUP_FAILED") {
            if (aiWorker === worker && multiplayerWarmup.hasRequested(worker) && activeAiRequest === null && activeAiRequestId === null) {
              worker.terminate();
              aiWorker = null;
            }
            return;
          }
`);
app = once(app, '        aiWorker.onmessage = (event) => {\r\n', '        aiWorker.onmessage = (event) => {\r\n' + dropIdle);
const idleError = crlf(`          if (multiplayerWarmup.hasRequested(worker) && activeAiRequest === null && activeAiRequestId === null) {
            // Keep any scheduled COMPUTE: it will create a fresh Worker.
            worker.terminate();
            aiWorker = null;
            return;
          }
`);
app = once(app, '          if (aiWorker !== worker || !canRunLocalAI()) return;\r\n',
  '          if (aiWorker !== worker || !canRunLocalAI()) return;\r\n' + idleError);
const scheduleWarmup = crlf(`      multiplayerWarmup.request({
        started: localMatchStarted.value, allowed: true,
        humanTurn: state.currentPlayer !== aiPlayer && controller.value?.engine?.currentPlayer === state.currentPlayer,
        idle: !aiThinking.value && activeAiRequest === null && activeAiRequestId === null && aiScheduleId === null,
        context: controller.value?.engine,
        profiles: APP_ALL_PLAYERS.slice(0, activeLocalSettings.value.playerCount).map(player => selectedAiProfile(player)),
        ensureWorker: ensureAiWorker,
      });
`);
app = once(app, '      if (state.currentPlayer !== aiPlayer || aiThinking.value || aiScheduleId !== null) {',
  scheduleWarmup + '      if (state.currentPlayer !== aiPlayer || aiThinking.value || aiScheduleId !== null) {');
const rebindWorker = source => source.replaceAll('"./', '"../../web前端/');
const generated = {
  "AIWorkerWarmupOracle.generated.mjs": rebindWorker(originals["AIWorker.js"]),
  "AIWorkerWarmup.generated.mjs": rebindWorker(workerProduction).replace('"../../web前端/MultiplayerAIWarmup.js?v=20261023-warmup1"',
    '"./MultiplayerAIWarmup.candidate.mjs"'),
  "AIWorkerWarmup.production.js": workerProduction,
  "OnlineAppWarmup.production.js": app,
  "MultiplayerAIWarmup.production.js": helperProduction,
};
for (const [name, source] of Object.entries(generated)) {
  const url = new URL(name, import.meta.url);
  try { await writeFile(url, source, { flag: "wx" }); }
  catch (error) { if (error.code !== "EEXIST") throw error; assert.equal(await readFile(url, "utf8"), source); }
}
const sourceHashes = {};
for (const name of ["../../web前端/AIWorker.js", "../../web前端/OnlineApp.js", "../../web前端/LocalAIModes.js",
  "../../web前端/MultiplayerRuntime.js", "./MultiplayerAIWarmup.candidate.mjs", "./prepare-multiplayer-warmup-v1.mjs",
  "./verify-multiplayer-warmup-v1.mjs", ...Object.keys(generated).map(name => `./${name}`)])
  sourceHashes[name] = sha(await readFile(new URL(name, import.meta.url)));
const manifest = { status: "PREPARED_NOT_RUN", schema: "lifeline-resource-only-multiplayer-warmup-v1", sourceHashes,
  scope: "Only active local 3–6 player multiplayer profiles on a human turn. No board/history message, no search, no READY/RESULT/ERROR during prewarm. COMPUTE branch byte-exact.",
  failures: "WARMUP_FAILED or native onerror may drop only an idle matching Worker; keep scheduled AI timer and request flags. A live formal request follows its original result/error handling." };
await writeFile(new URL("./multiplayer-warmup-v1.manifest.json", import.meta.url), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: manifest.status, generated: Object.fromEntries(Object.entries(generated).map(([name, source]) => [name, sha(source)])) }));
