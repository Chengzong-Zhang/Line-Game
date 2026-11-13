import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import test from 'node:test';
import '../TopologyGameEngine.js?v=20261029-unified-r1';
import GameEngine from '../GameEngine.js?v=20261029-unified-r1';
import { canonicalize } from '../ReplayCodec.js';
import { ReplayValidationSession } from '../ReplayValidationSession.js';
import { NodeReplayValidationWorker } from './fixtures/replay-validation-node-worker.mjs';

const workerUrl = new URL('../ReplayValidationWorker.js', import.meta.url);
const fixture = JSON.parse(await readFile(new URL(
  '../../../working/docs/verification/player-feedback-20261112/fixtures/F06-torus-territory-61-v4.json', import.meta.url), 'utf8'));

test('actual replay Worker retains strict commitments, checkpoints and repeated navigation', async () => {
  const session = new ReplayValidationSession(() => new NodeReplayValidationWorker(workerUrl));
  try {
    const input = Object.freeze(structuredClone(fixture));
    assert.equal(Object.isFrozen(input.actions), false);
    const result = await session.verify(input);
    assert.equal(Object.isFrozen(input.actions), true, 'a frozen document root still freezes mutable descendants');
    assert.equal(result.success, true, result.reason);
    assert.deepEqual(result.document, fixture);
    assert.equal(result.effects.length, fixture.actions.length);
    let previousState;
    for (const cursor of [0, fixture.actions.length, fixture.actions.length - 1, 1, fixture.actions.length]) {
      const state = await session.seek(cursor);
      assert.equal(state.reviewState.cursor, cursor);
      assert.equal(state.reviewState.snapshot.boardHash, fixture.boardHash);
      assert.ok(state.cacheBytes <= 4 * 1024 * 1024);
      assert.equal(state.reviewState.ruleState.historyHashes instanceof Set, true);
      previousState = state.reviewState;
    }
    assert.equal(session.install({}, { snapshot: {} }).success, false, 'external JSON cannot become a trusted worker result');
    assert.equal((await session.verify(fixture)).success, true);
    assert.equal(session.install({}, previousState).success, false, 'a new verified document generation rejects old states');
  } finally { session.dispose(); }
});

test('checkpoint budget exhaustion retains exact Worker navigation without extra caches', async () => {
  const source = (await readFile(workerUrl, 'utf8'))
    .replace('const CACHE_BUDGET = 4 * 1024 * 1024;', 'const CACHE_BUDGET = 128;')
    .replace(/(from\s+|import\s+)(['"])(\.\/[^'"]+)\2/g,
      (_match, prefix, quote, relative) => prefix + quote + new URL(relative, workerUrl).href + quote);
  const isolatedUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  const session = new ReplayValidationSession(() => new NodeReplayValidationWorker(isolatedUrl));
  try {
    const result = await session.verify(fixture);
    assert.equal(result.success, true);
    assert.equal(result.effects, null, 'large metadata switches to on-demand Worker effects');
    assert.ok(result.cacheBytes <= 128);
    const visited = await session.seek(fixture.actions.length);
    assert.ok(visited.cacheBytes <= 128);
    assert.ok(visited.effect);
    const engine = new GameEngine({ boardDefinition: fixture.initialState.topologyState.boardDefinition,
      playerCount: 2, rulesVersion: 'surface-v1' });
    engine._restoreTopologyState(visited.reviewState.ruleState);
    const stateHash = 'sha256:' + createHash('sha256').update(canonicalize(engine.encodeTopologyState())).digest('hex');
    assert.equal(stateHash, fixture.integrity.finalStateHash, 'fallback retains the full history and committed final state');
  } finally { session.dispose(); }
});

test('cancel terminates its Worker and ignores late and mismatched messages', async () => {
  let worker;
  const session = new ReplayValidationSession(() => worker = { postMessage(message) { this.message = message; }, terminate() { this.terminated = true; } });
  const abort = new AbortController();
  let progress = 0;
  const pending = session.verify(fixture, { signal: abort.signal, onProgress() { progress++; } });
  worker.onmessage({ data: { requestId: worker.message.requestId + 1, type: 'PROGRESS', progress: { completed: 999 } } });
  assert.equal(progress, 0);
  const late = worker.onmessage;
  abort.abort();
  await assert.rejects(pending, { code: 'REPLAY_CANCELLED' });
  assert.equal(worker.terminated, true);
  late({ data: { requestId: worker.message.requestId, type: 'RESULT', result: { success: true, document: fixture } } });
  assert.equal(session.document, null);
});

test('progress renews only the watchdog and both timeout paths terminate the Worker', async () => {
  const nativeTimeout = globalThis.setTimeout, nativeClear = globalThis.clearTimeout;
  const timers = new Map();
  let nextId = 0;
  globalThis.setTimeout = (callback, delay) => { const id = ++nextId; timers.set(id, { callback, delay }); return id; };
  globalThis.clearTimeout = id => timers.delete(id);
  try {
    for (const timeoutDelay of [30000, 10 * 60 * 1000]) {
      let worker;
      const session = new ReplayValidationSession(() => worker = {
        postMessage(message) { this.message = message; }, terminate() { this.terminated = true; },
      });
      const pending = session.verify(fixture);
      const absolute = [...timers].find(([, timer]) => timer.delay === 10 * 60 * 1000);
      const watchdog = [...timers].find(([, timer]) => timer.delay === 30000);
      worker.onmessage({ data: { type: 'PROGRESS', requestId: worker.message.requestId,
        progress: { completed: 1, total: fixture.actions.length } } });
      assert.equal(timers.has(watchdog[0]), false, 'confirmed progress renews the watchdog');
      assert.equal(timers.has(absolute[0]), true, 'confirmed progress preserves the original absolute deadline');
      [...timers.values()].find(timer => timer.delay === timeoutDelay).callback();
      await assert.rejects(pending, { code: 'REPLAY_WORKER_TIMEOUT' });
      assert.equal(worker.terminated, true);
      assert.equal(timers.size, 0);
    }
  } finally { globalThis.setTimeout = nativeTimeout; globalThis.clearTimeout = nativeClear; }
});
