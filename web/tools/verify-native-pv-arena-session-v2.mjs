// Transport-only fixture: no real worker, engine, model, inference or search is run.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { createNativePvSessionV2 } from './native-pv-arena-session-v2.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const state = { currentPlayer: 'BLACK', example: 1 }, stateHash = digest(state);
const search = { searchTimeMs: 100, maxSimulations: 3, maxNodes: 20, maxDepth: 3,
  cPuct: 1.5, priorMix: 0.2, proofTimeMs: 0 };
const pin = { candidatePath: resolve('mock-candidate'), candidateSha256: 'a'.repeat(64), identity: 'mock', testOnly: true };
const embedded = 'b'.repeat(64), instances = [];
class MockWorker extends EventEmitter {
  constructor(options) { super(); this.pin = options.workerData; this.sent = []; this.terminated = 0; instances.push(this); }
  postMessage(message) { this.sent.push(structuredClone(message)); }
  terminate() { this.terminated++; return Promise.resolve(0); }
  ready(overrides = {}) { this.emit('message', { type: 'ready', sessionId: this.pin.sessionId,
    candidateSha256: this.pin.candidateSha256, candidateIdentity: this.pin.identity, testOnly: this.pin.testOnly,
    embeddedBodySha256: embedded, times: { initMs: 2 }, ...overrides }); }
  result(overrides = {}) {
    const r = this.sent.at(-1);
    this.emit('message', { type: 'result', sessionId: this.pin.sessionId, requestId: r.requestId,
      stateHash: r.stateHash, actor: r.actor, candidateSha256: this.pin.candidateSha256,
      candidateIdentity: this.pin.identity, testOnly: this.pin.testOnly, embeddedBodySha256: embedded,
      searchSpec: r.search, search: { root_state_sha256: r.stateHash, root_player: r.actor },
      times: { totalMs: 1 }, ...overrides });
  }
}
const factory = () => createNativePvSessionV2({ ...pin, workerFactory: (_, options) => new MockWorker(options) });
const request = (id, deadline = performance.now() + 1000, extra = {}) => ({ requestId: id, state, stateHash,
  actor: 'BLACK', deadline, search, ...extra });
const code = expected => error => { assert.equal(error.code, `NATIVE_PV_${expected}`); return true; };

assert.throws(() => createNativePvSessionV2({ ...pin, testOnly: false, workerFactory: () => {} }), code('INPUT'));
{
  const n = instances.length, session = factory();
  assert.equal(instances.length, n, 'factory must not start worker');
  const start = performance.now(), first = session.decide(request('first'));
  const w = instances.at(-1);
  assert.equal(w.sent.length, 0, 'search must wait for ready');
  await new Promise(r => setTimeout(r, 20));
  w.ready(); assert.equal(w.sent.length, 1); w.result();
  const a = await first;
  assert.ok(a.times.sessionRequestMs >= 15 && a.times.readyWaitMs >= 15 && performance.now() >= start);
  assert.equal(a.embeddedBodySha256, embedded); assert.deepEqual(a.times, a.timings);
  const second = session.decide(request('second')); assert.equal(instances.length, n + 1);
  assert.equal(w.sent.length, 2); w.result(); const b = await second;
  assert.equal(a.sessionId, b.sessionId); assert.equal(b.requestId, 'second');
  assert.deepEqual(w.sent.map(x => x.requestId), ['first', 'second']);
  await session.close(); assert.equal(w.terminated, 1);
  await assert.rejects(session.decide(request('third')), code('CLOSED'));
}
{
  const n = instances.length, s = factory();
  await assert.rejects(s.decide(request('late', performance.now() - 1)), code('TIMEOUT'));
  assert.equal(instances.length, n); await assert.rejects(s.decide(request('after')), code('CLOSED'));
}
{
  const s = factory(), p = s.decide(request('initialization-timeout', performance.now() + 25)), w = instances.at(-1);
  await assert.rejects(p, code('TIMEOUT')); assert.equal(w.terminated, 1); assert.equal(w.sent.length, 0);
  w.ready(); assert.equal(w.sent.length, 0); await assert.rejects(s.decide(request('after')), code('CLOSED'));
}
{
  const s = factory(), p = s.decide(request('search-timeout', performance.now() + 25)), w = instances.at(-1);
  w.ready(); await assert.rejects(p, code('TIMEOUT')); assert.equal(w.terminated, 1); w.result();
  const other = factory(), p2 = other.decide(request('new-session')), w2 = instances.at(-1);
  w2.ready(); w2.result(); assert.equal((await p2).requestId, 'new-session'); await other.close();
}
for (const mismatch of [{ candidateIdentity: 'wrong' }, { candidateSha256: 'c'.repeat(64) },
  { testOnly: false }, { sessionId: 'other' }]) {
  const s = factory(), p = s.decide(request('ready')), w = instances.at(-1);
  w.ready(mismatch); await assert.rejects(p, code('PROTOCOL')); assert.equal(w.terminated, 1); assert.equal(w.sent.length, 0);
}
for (const mismatch of [{ requestId: 'other' }, { stateHash: 'd'.repeat(64) }, { actor: 'WHITE' },
  { sessionId: 'other' }, { candidateIdentity: 'wrong' }, { embeddedBodySha256: 'c'.repeat(64) },
  { searchSpec: { ...search, maxDepth: 4 } }, { search: { root_state_sha256: stateHash, root_player: 'WHITE' } }]) {
  const s = factory(), p = s.decide(request('result')), w = instances.at(-1);
  w.ready(); w.result(mismatch); await assert.rejects(p, code('PROTOCOL')); assert.equal(w.terminated, 1);
}
{
  const s = factory(), p = s.decide(request('duplicate')), w = instances.at(-1); w.ready(); w.result(); await p;
  await assert.rejects(s.decide(request('duplicate')), code('DUPLICATE')); assert.equal(w.terminated, 1);
}
{
  const s = factory(), p = s.decide(request('inflight')), w = instances.at(-1);
  await assert.rejects(s.decide(request('other')), code('BUSY'));
  assert.equal(w.terminated, 0); w.ready(); w.result(); assert.equal((await p).requestId, 'inflight');
  await s.close(); assert.equal(w.terminated, 1);
}
for (const event of ['error', 'exit']) {
  const s = factory(), p = s.decide(request(event)), w = instances.at(-1);
  w.emit(event, event === 'error' ? new Error('fixture') : 7);
  await assert.rejects(p, code('WORKER')); assert.equal(w.terminated, 1);
}
// If the timer callback and worker failure race, the absolute deadline wins.
for (const event of ['error', 'exit']) {
  const s = factory(), deadline = performance.now() + 15;
  const p = s.decide(request(`deadline-${event}`, deadline)), w = instances.at(-1);
  while (performance.now() < deadline) { /* hold the event loop, exercising the race */ }
  w.emit(event, event === 'error' ? new Error('worker deadline') : 1);
  await assert.rejects(p, code('TIMEOUT')); assert.equal(w.terminated, 1);
}
{
  const s = factory(), p = s.decide(request('close')), w = instances.at(-1);
  const rejected = assert.rejects(p, code('CLOSED')); await s.close(); await rejected; assert.equal(w.terminated, 1);
  await assert.rejects(s.decide(request('after-close')), code('CLOSED'));
}
{
  const s = factory(), controller = new AbortController(), p = s.decide(request('abort', undefined, { signal: controller.signal }));
  const w = instances.at(-1); controller.abort(); await assert.rejects(p, code('ABORTED')); assert.equal(w.terminated, 1);
}
console.log('PASS native-pv-arena-session-v2 mock transport only');
