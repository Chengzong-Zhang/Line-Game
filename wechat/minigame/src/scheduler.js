import { checksum } from './integrity.js';

const verifiedStates = new WeakMap();
const FILE_TASKS = new Set(['IMPORT_REPLAY', 'EXPORT_REPLAY', 'VALIDATE_SAVE']);

function requestedSession(task) {
  if (task.kind === 'VALIDATE_SAVE') return task.payload.payload.session;
  if (!['STATE', 'APPLY'].includes(task.kind)) return null;
  const { settings, actions } = task.payload;
  return { settings, actions: task.kind === 'APPLY' ? [...actions, task.payload.action] : actions };
}

function rememberComputedState(task, result) {
  if (!result || typeof result !== 'object' || !/^sha256:[0-9a-f]{64}$/.test(result.stateHash)) return;
  let settings, actions;
  if (task.kind === 'IMPORT_REPLAY') ({ settings, actions } = result);
  else {
    const session = requestedSession(task);
    if (!session || !task.requestIdentity || checksum([session.settings, session.actions]) !== task.requestIdentity) return;
    ({ settings, actions } = session);
  }
  if (!settings || typeof settings !== 'object' || !Array.isArray(actions)) return;
  verifiedStates.set(result, { stateHash: result.stateHash,
    boardHash: result.boardHash, topologyProtocolVersion: result.topologyProtocolVersion,
    identity: checksum([settings, actions, result.stateHash]) });
}

// Only an authenticated response accepted by this scheduler can establish a
// rules-checked session. A copied or subsequently changed replay cannot reuse it.
export function isVerifiedComputedSession(result, session) {
  const verified = result && verifiedStates.get(result);
  return Boolean(verified && result.stateHash === verified.stateHash
    && session.format === 'lifeline-topology-local-session' && session.schemaVersion === 1
    && session.boardHash === verified.boardHash
    && session.topologyProtocolVersion === verified.topologyProtocolVersion
    && checksum([session.settings, session.actions, session.stateHash]) === verified.identity);
}

function sameContext(received, expected) {
  // Context is a flat record of primitive request metadata. Native Worker
  // bridges may reorder its keys; keep the key set and values strict.
  if (!received || !expected || typeof received !== 'object' || typeof expected !== 'object'
    || Array.isArray(received) || Array.isArray(expected)) return false;
  const keys = Object.keys(expected);
  return Object.keys(received).length === keys.length && keys.every(key =>
    Object.prototype.hasOwnProperty.call(received, key) && received[key] === expected[key]);
}

export class ComputeScheduler {
  constructor(createWorker, { timeoutMs = 15000, fileTimeoutMs = 180000 } = {}) {
    this.createWorker = createWorker;
    this.timeoutMs = timeoutMs;
    this.fileTimeoutMs = fileTimeoutMs;
    this.sequence = 0;
    this.queue = [];
    this.active = null;
    this.worker = null;
    this.generation = 0;
  }
  request(kind, payload, context, priority = 1, { onProgress } = {}) {
    return new Promise((resolve, reject) => {
      this.queue.push({ id: ++this.sequence, kind, payload, context, priority, resolve, reject, onProgress });
      this.queue.sort((a, b) => a.priority - b.priority || a.id - b.id);
      this.pump();
    });
  }
  pump() {
    if (this.active || !this.queue.length) return;
    const task = this.queue.shift();
    this.active = task;
    const generation = this.generation;
    try {
      if (!this.worker) {
        const instance = this.createWorker();
        this.worker = instance;
        instance.onMessage((message) => {
          if (this.worker !== instance || this.generation !== generation) return;
          const current = this.active;
          if (!current || message?.id !== current.id) return;
          if (!sameContext(message.context, current.context)) {
            this.fail(new Error('STALE_WORKER_CONTEXT')); return;
          }
          if (message.type === 'PROGRESS') {
            const progress = message.progress;
            if (!current.longTask || !Number.isSafeInteger(progress?.completed)
              || !Number.isSafeInteger(progress.total) || progress.completed < 0
              || progress.total < progress.completed || progress.total > 3000) return;
            clearTimeout(current.timer);
            current.timer = setTimeout(() => {
              if (this.active === current) this.fail(new Error('COMPUTE_TIMEOUT'));
            }, this.timeoutMs);
            try { current.onProgress?.(progress); } catch (_) { /* UI feedback cannot settle a task. */ }
            return;
          }
          clearTimeout(current.timer);
          clearTimeout(current.absoluteTimer);
          this.active = null;
          if (message.ok) {
            try {
              rememberComputedState(current, message.result);
              current.resolve(message.result);
            } catch (error) { current.reject(error); }
          }
          else current.reject(new Error(message.error || 'COMPUTE_FAILED'));
          this.pump();
        });
        instance.onError?.(() => this.worker === instance && this.fail(new Error('WORKER_ERROR')));
        instance.onProcessKilled?.(() => this.worker === instance && this.fail(new Error('WORKER_KILLED')));
      }
      task.longTask = FILE_TASKS.has(task.kind) || ['STATE', 'REPLAY_STEP'].includes(task.kind)
        && task.payload.settings?.rulesVersion === 'surface-v1' && task.payload.actions?.length > 64;
      task.timer = setTimeout(() => {
        if (this.active === task) this.fail(new Error('COMPUTE_TIMEOUT'));
      }, this.timeoutMs);
      if (task.longTask) task.absoluteTimer = setTimeout(() => {
        if (this.active === task) this.fail(new Error('COMPUTE_TIMEOUT'));
      }, this.fileTimeoutMs);
      const session = requestedSession(task);
      if (session?.settings?.rulesVersion === 'surface-v1') {
        task.requestIdentity = checksum([session.settings, session.actions]);
      }
      this.worker.postMessage({ id: task.id, kind: task.kind, payload: task.payload, context: task.context });
    } catch (error) { this.fail(error); }
  }
  fail(error) {
    const task = this.active;
    if (task) { clearTimeout(task.timer); clearTimeout(task.absoluteTimer); }
    this.active = null;
    this.destroyWorker();
    task?.reject(error);
    this.pump();
  }
  destroyWorker() {
    const instance = this.worker;
    this.worker = null;
    this.generation++;
    // A process-killed notification may arrive after the native Worker died.
    try { instance?.terminate(); } catch (_) { /* It is already detached. */ }
  }
  cancel({ keepIdle = false } = {}) {
    const tasks = [...(this.active ? [this.active] : []), ...this.queue];
    this.active = null; this.queue = [];
    // Normal turns arrive after the previous response. Keep that idle realm
    // warm; active cancellation, hide/dispose and failures still detach it.
    // Never retain a Worker which may still be executing cancelled work.
    if (!keepIdle || tasks.length) this.destroyWorker();
    for (const task of tasks) {
      clearTimeout(task.timer);
      clearTimeout(task.absoluteTimer);
      task.reject(new Error('CANCELLED'));
    }
  }
}
