// Offline research session. This is not a product admission or a v1 adapter replacement.
import { createHash, randomUUID } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Worker } from 'node:worker_threads';

const failure = (code, message) => Object.assign(new Error(message), { code: `NATIVE_PV_${code}` });
const check = (ok, message, code = 'PROTOCOL') => { if (!ok) throw failure(code, message); };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const searchKeys = ['searchTimeMs', 'maxSimulations', 'maxNodes', 'maxDepth', 'cPuct', 'priorMix', 'proofTimeMs'];
function validSearch(s) {
  return s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).length === searchKeys.length
    && searchKeys.every(k => Object.hasOwn(s, k))
    && Number.isFinite(s.searchTimeMs) && s.searchTimeMs >= 0 && s.searchTimeMs <= 10000
    && Number.isInteger(s.maxSimulations) && s.maxSimulations >= 0 && s.maxSimulations <= 10000
    && Number.isInteger(s.maxNodes) && s.maxNodes >= 1 && s.maxNodes <= 10000
    && Number.isInteger(s.maxDepth) && s.maxDepth >= 1 && s.maxDepth <= 1000
    && Number.isFinite(s.cPuct) && s.cPuct > 0 && s.cPuct <= 100
    && Number.isFinite(s.priorMix) && s.priorMix >= 0 && s.priorMix <= 1
    && Number.isFinite(s.proofTimeMs) && s.proofTimeMs >= 0 && s.proofTimeMs <= s.searchTimeMs;
}

export function createNativePvSessionV2({ candidatePath, candidateSha256, identity, testOnly, workerFactory } = {}) {
  check(typeof candidatePath === 'string' && isAbsolute(candidatePath) && hex(candidateSha256)
    && typeof identity === 'string' && identity.length > 0 && typeof testOnly === 'boolean', 'Invalid pinned candidate', 'INPUT');
  check(workerFactory === undefined || (testOnly && typeof workerFactory === 'function'),
    'Worker injection is restricted to testOnly sessions', 'INPUT');
  const pin = Object.freeze({ candidatePath: resolve(candidatePath), candidateSha256, identity, testOnly });
  const sessionId = randomUUID(), usedIds = new Set();
  let worker = null, pending = null, closed = false, ready = false, initTimes = null, embeddedBodySha256 = null;
  let termination = Promise.resolve();

  function shutdown(error) {
    if (closed) return termination;
    closed = true;
    const current = pending; pending = null;
    if (current) { clearTimeout(current.timer); current.signal?.removeEventListener('abort', current.abort); current.reject(error); }
    if (worker) {
      const target = worker; worker = null;
      try { termination = Promise.resolve(target.terminate()).catch(() => {}); } catch { termination = Promise.resolve(); }
    }
    return termination;
  }
  function sendSearch() {
    if (!pending || closed) return;
    if (performance.now() >= pending.deadline) { shutdown(failure('TIMEOUT', 'Session deadline exceeded')); return; }
    pending.searchSentAt = performance.now();
    try { worker.postMessage({ type: 'search', sessionId, ...pending.request, deadline: pending.deadline }); }
    catch (error) { shutdown(pending && performance.now() >= pending.deadline ? failure('TIMEOUT', 'Session deadline exceeded')
      : failure('WORKER', `Worker send failed: ${String(error)}`)); }
  }
  function onMessage(message) {
    if (closed) return;
    try {
      check(pending, 'Unexpected worker response');
      check(performance.now() < pending.deadline, 'Session deadline exceeded', 'TIMEOUT');
      check(message && message.sessionId === sessionId, 'Worker session mismatch');
      if (!ready) {
        check(message.type === 'ready' && message.candidateSha256 === pin.candidateSha256
          && message.candidateIdentity === pin.identity && message.testOnly === pin.testOnly && hex(message.embeddedBodySha256),
        'Worker ready model identity mismatch');
        check(message.times && Number.isFinite(message.times.initMs) && message.times.initMs >= 0,
          'Invalid worker initialization timing');
        ready = true; initTimes = structuredClone(message.times); embeddedBodySha256 = message.embeddedBodySha256;
        pending.readyAt = performance.now(); sendSearch(); return;
      }
      const r = pending.request;
      check(message.type === 'result' && pending.searchSentAt !== null && message.requestId === r.requestId
        && message.stateHash === r.stateHash && message.actor === r.actor
        && message.candidateSha256 === pin.candidateSha256 && message.candidateIdentity === pin.identity
        && message.testOnly === pin.testOnly && message.embeddedBodySha256 === embeddedBodySha256
        && isDeepStrictEqual(message.searchSpec, r.search)
        && message.search?.root_state_sha256 === r.stateHash && message.search?.root_player === r.actor,
      'Worker result identity or search mismatch');
      check(message.times && Number.isFinite(message.times.totalMs) && message.times.totalMs >= 0,
        'Invalid worker request timing');
      const now = performance.now();
      check(now < pending.deadline, 'Session deadline exceeded', 'TIMEOUT');
      const completed = pending; pending = null; clearTimeout(completed.timer);
      completed.signal?.removeEventListener('abort', completed.abort);
      const timings = { ...message.times, init: initTimes,
        sessionRequestMs: now - completed.started, readyWaitMs: (completed.readyAt ?? completed.started) - completed.started,
        responseWaitMs: now - completed.searchSentAt };
      completed.resolve({ ...message, times: timings, timings });
    } catch (error) { shutdown(error.code ? error : failure('PROTOCOL', String(error))); }
  }
  function startWorker() {
    const options = { workerData: { ...pin, sessionId } };
    worker = workerFactory ? workerFactory(new URL('./native-pv-arena-worker-v2.mjs', import.meta.url), options)
      : new Worker(new URL('./native-pv-arena-worker-v2.mjs', import.meta.url), options);
    check(worker && typeof worker.on === 'function' && typeof worker.postMessage === 'function'
      && typeof worker.terminate === 'function', 'Invalid worker transport');
    worker.on('message', onMessage);
    const workerFailure = message => pending && performance.now() >= pending.deadline
      ? failure('TIMEOUT', 'Session deadline exceeded') : failure('WORKER', message);
    worker.on('error', error => shutdown(workerFailure(`Worker error: ${String(error)}`)));
    worker.on('exit', code => { if (!closed) shutdown(workerFailure(`Worker exited: ${code}`)); });
  }
  async function decide({ requestId, state, stateHash, actor, deadline, search, signal } = {}) {
    const started = performance.now();
    let request;
    try {
      check(!closed, 'Session closed', 'CLOSED');
      check(!pending, 'Session already has an in-flight request', 'BUSY');
      check(typeof requestId === 'string' && requestId.length > 0, 'Invalid request ID', 'INPUT');
      check(!usedIds.has(requestId), 'Duplicate request ID', 'DUPLICATE');
      check(state && typeof state === 'object' && hex(stateHash) && digest(state) === stateHash
        && typeof actor === 'string' && actor.length > 0 && state.currentPlayer === actor, 'Invalid state or actor', 'INPUT');
      check(Number.isFinite(deadline) && validSearch(search), 'Invalid deadline or search specification', 'INPUT');
      check(signal === undefined || (signal && typeof signal.addEventListener === 'function'
        && typeof signal.removeEventListener === 'function'), 'Invalid cancellation signal', 'INPUT');
      request = structuredClone({ requestId, state, stateHash, actor, search });
    } catch (error) {
      const e = error.code ? error : failure('INPUT', String(error));
      if (e.code === 'NATIVE_PV_BUSY') throw e;
      await shutdown(e); throw e;
    }
    usedIds.add(requestId);
    if (signal?.aborted || performance.now() >= deadline) {
      const error = signal?.aborted ? failure('ABORTED', 'Session request aborted') : failure('TIMEOUT', 'Session deadline exceeded');
      await shutdown(error); throw error;
    }
    return new Promise((resolveRequest, reject) => {
      const expire = () => {
        if (!pending || closed) return;
        const remaining = deadline - performance.now();
        if (remaining > 0) { pending.timer = setTimeout(expire, Math.min(remaining, 2147483647)); return; }
        shutdown(failure('TIMEOUT', 'Session deadline exceeded'));
      };
      const abort = () => shutdown(failure('ABORTED', 'Session request aborted'));
      pending = { request, deadline, started, searchSentAt: null, readyAt: null, resolve: resolveRequest, reject,
        timer: null, signal, abort };
      signal?.addEventListener('abort', abort, { once: true });
      pending.timer = setTimeout(expire, Math.min(Math.max(0, deadline - performance.now()), 2147483647));
      try { if (!worker) startWorker(); else if (ready) sendSearch(); }
      catch (error) { shutdown(performance.now() >= deadline ? failure('TIMEOUT', 'Session deadline exceeded')
        : failure('WORKER', `Worker startup failed: ${String(error)}`)); }
    });
  }
  async function close() { await shutdown(failure('CLOSED', 'Session closed')); }
  return Object.freeze({ decide, close });
}
