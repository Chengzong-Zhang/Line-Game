let sequence = 0;

function failure(code) {
  return Object.assign(new Error(code), { code });
}

function freezeDocument(value) {
  if (!value || typeof value !== 'object') return value;
  if (!Object.isFrozen(value)) Object.freeze(value);
  for (const item of Object.values(value)) freezeDocument(item);
  return value;
}

/** One private, validated document and its bounded checkpoint cache per Worker. */
export class ReplayValidationSession {
  constructor(createWorker = () => new globalThis.Worker(
    new URL('./ReplayValidationWorker.js?v=20261113-player-feedback-r1', import.meta.url), { type: 'module' },
  )) {
    this.createWorker = createWorker;
    this.worker = null;
    this.active = null;
    this.document = null;
    this.disposed = false;
    this.verifiedStates = new WeakSet();
  }

  request(type, payload, { signal, onProgress } = {}) {
    if (this.disposed || signal?.aborted) return Promise.reject(failure('REPLAY_CANCELLED'));
    if (this.active) return Promise.reject(failure('REPLAY_WORKER_BUSY'));
    return new Promise((resolve, reject) => {
      const requestId = ++sequence;
      const active = { requestId, resolve, reject, onProgress, signal, startedAt: Date.now() };
      this.active = active;
      const settle = (error, value) => {
        if (this.active !== active) return;
        clearTimeout(active.timer);
        clearTimeout(active.absoluteTimer);
        signal?.removeEventListener('abort', active.abort);
        this.active = null;
        if (error) { this.dispose(); reject(error); }
        else resolve(value);
      };
      const watchdog = () => {
        clearTimeout(active.timer);
        active.timer = setTimeout(() => settle(failure('REPLAY_WORKER_TIMEOUT')), 30000);
      };
      active.abort = () => settle(failure('REPLAY_CANCELLED'));
      active.settle = settle;
      active.watchdog = watchdog;
      active.absoluteTimer = setTimeout(() => settle(failure('REPLAY_WORKER_TIMEOUT')), 10 * 60 * 1000);
      signal?.addEventListener('abort', active.abort, { once: true });
      try {
        if (!this.worker) {
          this.worker = this.createWorker();
          this.worker.onmessage = event => {
            const current = this.active;
            const message = event?.data;
            if (!current || message?.requestId !== current.requestId) return;
            if (Date.now() - current.startedAt > 10 * 60 * 1000) {
              current.settle(failure('REPLAY_WORKER_TIMEOUT')); return;
            }
            if (message.type === 'PROGRESS') {
              try { current.onProgress?.(message.progress); }
              catch (_error) { current.settle(failure('REPLAY_WORKER_FAILED')); return; }
              current.watchdog(); return;
            }
            if (message.type === 'ERROR') { current.settle(failure(message.code ?? 'REPLAY_WORKER_FAILED')); return; }
            if (message.type !== 'RESULT') return;
            if (message.result?.reviewState) this.verifiedStates.add(message.result.reviewState);
            current.settle(null, message.result);
          };
          this.worker.onerror = () => this.active?.settle(failure('REPLAY_WORKER_FAILED'));
          this.worker.onmessageerror = () => this.active?.settle(failure('REPLAY_WORKER_FAILED'));
        }
        watchdog();
        this.worker.postMessage({ type, requestId, ...payload });
      } catch (_error) { settle(failure('REPLAY_WORKER_UNAVAILABLE')); }
    });
  }

  async verify(document, options) {
    if (this.active) throw failure('REPLAY_WORKER_BUSY');
    this.document = null;
    this.verifiedStates = new WeakSet();
    freezeDocument(document);
    const result = await this.request('VERIFY', { document }, options);
    if (result.success) {
      this.document = result.document.engineFamily === document.engineFamily
        && result.document.integrity?.canonicalDocumentHash === document.integrity?.canonicalDocumentHash
        ? document : freezeDocument(result.document);
      result.document = this.document;
    }
    return result;
  }

  async build(settings, actions, options) {
    if (this.active) throw failure('REPLAY_WORKER_BUSY');
    this.document = null;
    this.verifiedStates = new WeakSet();
    const result = await this.request('BUILD', { settings, actions }, options);
    if (result.success) this.document = freezeDocument(result.document);
    return result;
  }

  seek(cursor, options) {
    if (!this.document) return Promise.reject(failure('REPLAY_WORKER_UNVERIFIED'));
    return this.request('SEEK', { cursor }, options);
  }

  install(controller, state) {
    if (!this.verifiedStates.has(state) || !this.document || this.disposed) {
      return { success: false, reason: 'REPLAY_WORKER_STATE_UNVERIFIED' };
    }
    return controller.restoreVerifiedTopologyReplayState(state);
  }

  dispose() {
    this.disposed = true;
    const active = this.active;
    this.active = null;
    if (active) {
      clearTimeout(active.timer);
      clearTimeout(active.absoluteTimer);
      active.signal?.removeEventListener('abort', active.abort);
      active.reject(failure('REPLAY_CANCELLED'));
    }
    try { this.worker?.terminate(); } catch (_error) {}
    this.worker = null;
  }
}
