// Loading/identity checks only. Never calls AI getTopMoves or model.evaluate.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadMultiplayerRuntime } from '../MultiplayerRuntime.js';
import { createMultiplayerWarmupLoader } from '../MultiplayerAIWarmup.js';
const originalFetch = globalThis.fetch;
globalThis.fetch = async url => new Response(await readFile(new URL(url)), { status: 200 });
const rows = [];
try {
  const warmup = createMultiplayerWarmupLoader();
  for (const playerCount of [3,4,5,6]) {
    const context = { playerCount, gridSize: 5, boardShape: playerCount === 3 ? 'triangle' : 'hexagon', rulesVersion: 'territory-v2' };
    const before = JSON.stringify(context);
    await assert.rejects(loadMultiplayerRuntime('multiplayer-ultimate-v1', context), error => error.code === 'ULTIMATE_NOT_QUALIFIED');
    await assert.rejects(warmup({ type: 'WARMUP', strategy: 'multiplayer', modelId: 'multiplayer-ultimate-v1', context }), error => error.code === 'ULTIMATE_NOT_QUALIFIED');
    for (const tier of ['easy','medium','hard']) {
      const id = `multiplayer-${tier}-v1`;
      const runtime = await loadMultiplayerRuntime(id, context);
      assert.equal(runtime.modelInfo.id, id);
      assert.equal(typeof runtime.ai.getTopMoves, 'function');
    }
    assert.equal(JSON.stringify(context), before);
    rows.push({ playerCount, ultimateRejected: true, warmupRejected: true, otherTiersLoad: true });
  }
  console.log(JSON.stringify({ status: 'PASS_MULTIPLAYER_RUNTIME_ADMISSION', rows,
    scope: 'Module/model loading only; no AI decisions, performance or strength claim' }));
} finally { globalThis.fetch = originalFetch; }
