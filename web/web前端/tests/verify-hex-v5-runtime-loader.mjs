import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { GameEngine } from "../GameEngine.js";
import { localPlayerProfile } from "../LocalAIModes.js";
import { HexFastSearchAI } from "../HexFastSearchAI.js";
import { HEX_SEARCH_MODEL_ID, HEX_SEARCH_MODEL_SHA256 } from "../HexSearchOptions.js";
import { loadHexPlayerRuntime, loadHexSearchCandidate } from "../HexPlayerRuntime.js";

// Controlled-fetch loader contract only. Actual Worker and native browser
// coverage must be reported separately; this test does not promote a model.
const candidateBytes = await readFile(new URL("../../tools/configs/hex-search-v5-candidate.json", import.meta.url));
const baseline = JSON.parse(await readFile(new URL("../assets/research-ai/hex-player-policy-v1.json", import.meta.url), "utf8"));
assert.equal(createHash("sha256").update(candidateBytes).digest("hex"), HEX_SEARCH_MODEL_SHA256);
assert.equal(HEX_SEARCH_MODEL_ID, "hex-player-search-v5");
const originalFetch = globalThis.fetch;
const requests = [];
let responseMode = "http-failure";
globalThis.fetch = async (url) => {
  const parsed = new URL(url);
  requests.push(parsed.pathname);
  if (parsed.pathname.endsWith("/hex-player-policy-v1.json")) return { ok: true, json: async () => structuredClone(baseline) };
  assert.ok(parsed.pathname.endsWith("/hex-player-search-v5.json"), "only the relative model asset may be fetched");
  if (responseMode === "http-failure") return { ok: false, status: 503 };
  const bytes = responseMode === "bad-hash" ? Buffer.concat([candidateBytes, Buffer.from(" ")]) : candidateBytes;
  return { ok: true, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
};

try {
  const engine = new GameEngine({ gridSize: 5, playerCount: 4, rulesVersion: "territory-v2" });
  await assert.rejects(loadHexPlayerRuntime(HEX_SEARCH_MODEL_ID, engine), /HTTP 503/);
  responseMode = "bad-hash";
  await assert.rejects(loadHexPlayerRuntime(HEX_SEARCH_MODEL_ID, engine), /完整性校验失败/);
  responseMode = "valid";
  const first = await loadHexSearchCandidate();
  const firstWeight = first.weights[0];
  first.weights[0] = 999; first.search.rootWidth = 999;
  const second = await loadHexSearchCandidate();
  assert.equal(second.weights[0], firstWeight, "one caller must not mutate the cached candidate");
  assert.notEqual(second.search.rootWidth, 999);
  assert.equal(requests.length, 3, "failed loads must be retryable and valid loads cached");
  for (const playerCount of [4, 5, 6]) {
    for (const gridSize of [5, 7]) {
      const current = new GameEngine({ gridSize, playerCount, rulesVersion: "territory-v2" });
      const runtime = await loadHexPlayerRuntime(HEX_SEARCH_MODEL_ID, current);
      assert.equal(runtime.modelInfo.id, HEX_SEARCH_MODEL_ID);
      assert.ok(runtime.ai instanceof HexFastSearchAI);
      assert.equal(runtime.ai.spec.id, HEX_SEARCH_MODEL_ID);
      assert.equal(runtime.ai.spec.schema.version, 5);
      assert.equal(runtime.modelInfo.candidateSha256, HEX_SEARCH_MODEL_SHA256);
      assert.equal(runtime.modelInfo.evidenceTier, "unpromoted-search-candidate");
      assert.equal(runtime.modelInfo.newGradientUpdates, 0);
      assert.equal(runtime.modelInfo.inheritedModelId, "hex-player-policy-v1");
      assert.deepEqual(runtime.modelInfo.runtimeBoardSizes, [5, 7]);
      assert.deepEqual(runtime.modelInfo.playerCounts, [4, 5, 6]);
    }
    for (let gridSize = 5; gridSize <= 15; gridSize++) {
      assert.deepEqual(localPlayerProfile({ choice: "hex-player" }, playerCount, gridSize),
        { strategy: "hex-player", modelId: "hex-player-policy-v1" }, "candidate preparation must not change default selection");
    }
  }
  for (const gridSize of [6, 8, 9, 10, 11, 12, 13, 14, 15]) {
    await assert.rejects(loadHexPlayerRuntime(HEX_SEARCH_MODEL_ID, { gridSize, playerCount: 4, boardShape: "hexagon", rulesVersion: "territory-v2" }), /仅支持/);
  }
  for (const context of [{ gridSize: 5, playerCount: 3, boardShape: "hexagon", rulesVersion: "territory-v2" },
    { gridSize: 5, playerCount: 4, boardShape: "hexagon", rulesVersion: "territory-v1" },
    { gridSize: 5.5, playerCount: 4, boardShape: "hexagon", rulesVersion: "territory-v2" }, null]) {
    await assert.rejects(loadHexPlayerRuntime(HEX_SEARCH_MODEL_ID, context), /4–6/);
  }
  for (const id of [HEX_SEARCH_MODEL_ID, "hex-player-policy-v1"]) for (const playerCount of [4, 5, 6]) {
    const triangle = new GameEngine({ gridSize: 5, playerCount, boardShape: "triangle", rulesVersion: "territory-v2" });
    await assert.rejects(loadHexPlayerRuntime(id, triangle), /六边形棋盘/);
    await assert.rejects(loadHexPlayerRuntime(id, { gridSize: 5, playerCount, rulesVersion: "territory-v2" }), /六边形棋盘/);
  }
  await assert.rejects(loadHexPlayerRuntime("hex-player-unknown", engine), /未找到/);
  await assert.rejects(loadHexPlayerRuntime("hex-player-search-v4", engine), /未找到/);
  await assert.rejects(loadHexSearchCandidate("hex-player-search-v4"), /未找到/);
  await assert.rejects(loadHexSearchCandidate("hex-player-policy-v1"), /未找到/);
  assert.equal(requests.length, 3, "unsupported explicit requests must not fetch or silently fall back");
  const baselineRuntime = await loadHexPlayerRuntime("hex-player-policy-v1", engine);
  assert.equal(baselineRuntime.modelInfo.id, "hex-player-policy-v1");
  assert.equal(baselineRuntime.ai.model.spec.id, "hex-player-policy-v1");
  const defaultRuntime = await loadHexPlayerRuntime(undefined, engine);
  assert.equal(defaultRuntime.modelInfo.id, "hex-player-policy-v1");
  assert.equal(requests.length, 4);
  console.log(JSON.stringify({ status: "PASS_HEX_V5_EXPLICIT_LOADER_DRAFT", candidateSha256: HEX_SEARCH_MODEL_SHA256,
    checks: ["http-and-hash-retry", "cache-clone-isolation", "exact-5-7-and-4-5-6-context",
      "v5-class-schema-and-inherited-parent", "nonhex-and-unspecified-shape-v1-v5-rejection", "unsupported-unknown-and-v4-explicit-request-rejection", "explicit-v1-preserved", "default-v1-unchanged"],
    limitations: "Controlled-fetch loader coverage only; actual Worker, native browser and promotion need separate evidence." }));
} finally { globalThis.fetch = originalFetch; }
