// Experimental bootstrap around the exact original AIWorker module. Runtime
// loading starts in parallel with the original engine/worker dependency graph.
// The parent harness still starts timing BEFORE Worker creation and waits for
// the entire original RESULT; these phase values never replace that duration.
const bootstrapEnteredMs = performance.now(), requests = new Map(), pendingEvents = [], forwardedEvents = [];
const originalPostMessage = self.postMessage.bind(self);
let moduleReadyMs = null, runtimeModule = null, originalHandler = null, originalHandlerRegisteredMs = null;
const runtimePromise = import('../../web前端/MultiplayerRuntime.js?v=20261022-multiplayer1')
  .then(module => { runtimeModule = module; moduleReadyMs = performance.now(); return module; });
// Formal requests retain the original Worker's normal import/error path.
runtimePromise.catch(() => {});
function beginResourcePreparation(context) {
  return runtimeModule ? runtimeModule.prepareHardResources(context)
    : runtimePromise.then(module => module.prepareHardResources(context));
}
function dispatchOriginal(event) {
  const forwarding = forwardedEvents.find(row => row.event === event);
  if (forwarding) { forwarding.dispatchCount++; forwarding.dispatchedMs = performance.now(); }
  const row = requests.get(event.data?.requestId);
  if (row && event.data?.type === 'COMPUTE') {
    row.formalDispatchMs = performance.now();
    row.formalDispatchCount++;
  }
  return originalHandler.call(self, event);
}
// Registered before the original onmessage. Always stop browser propagation,
// then dispatch exactly once ourselves after the original handler is captured.
// This does not assume that browsers defer messages during module top-level await.
self.addEventListener('message', event => {
  event.stopImmediatePropagation();
  const data = event.data;
  if (data?.type === 'GET_HARD_STARTUP_DIAGNOSTICS') {
    originalPostMessage({ type: 'HARD_STARTUP_DIAGNOSTICS', diagnosticRequestId: data.diagnosticRequestId,
      originalHandlerRegisteredMs, pendingCount: pendingEvents.length,
      forwarded: forwardedEvents.map(({ event: ignored, ...row }) => row) });
    return;
  }
  if (data?.type === 'PREPARE_HARD_RESOURCES') {
    const started = performance.now();
    beginResourcePreparation(data.context).then(value => originalPostMessage({
      type: 'HARD_RESOURCES_READY', resourceRequestId: data.resourceRequestId,
      modelId: runtimeModule.EXPERIMENT_MODEL_ID, context: value.context,
      elapsedMs: performance.now() - started, resourcePromiseReused: value.resourcePromiseReused,
    }), error => originalPostMessage({ type: 'HARD_RESOURCES_FAILED', resourceRequestId: data.resourceRequestId,
      message: error instanceof Error ? error.message : String(error) }));
    return;
  }
  if (data?.type === 'COMPUTE' && data.strategy === 'multiplayer') {
    const row = { requestReceivedMs: performance.now(), resourcePreparationCompletedMs: null,
      queuedBeforeHandler: originalHandler === null, formalDispatchMs: null, formalDispatchCount: 0 };
    requests.set(data.requestId, row);
    // Errors are delivered by the original formal COMPUTE path, never converted
    // into a successful warmup or fallback model.
    beginResourcePreparation(data.serializedState).then(() => {
      row.resourcePreparationCompletedMs = performance.now();
    }).catch(() => {});
  }
  forwardedEvents.push({ event, type: data?.type, requestId: data?.requestId ?? null,
    queuedBeforeHandler: originalHandler === null, dispatchCount: 0, dispatchedMs: null });
  if (originalHandler) dispatchOriginal(event);
  else pendingEvents.push(event);
});
self.postMessage = (message, ...rest) => {
  const row = requests.get(message?.requestId);
  if (!row || !['READY','RESULT','ERROR'].includes(message?.type)) return originalPostMessage(message, ...rest);
  const now = performance.now();
  if (message.type === 'READY') row.readyMs = now;
  const startupStats = { bootstrapEnteredMs, moduleReadyMs, originalHandlerRegisteredMs,
    requestReceivedMs: row.requestReceivedMs, resourcePreparationCompletedMs: row.resourcePreparationCompletedMs,
    queuedBeforeHandler: row.queuedBeforeHandler, formalDispatchMs: row.formalDispatchMs, formalDispatchCount: row.formalDispatchCount,
    readyMs: row.readyMs ?? null, untilReadyWithinWorkerMs: row.readyMs == null ? null : row.readyMs - row.requestReceivedMs,
    stateRestoreAndRuntimeImportMs: message.modelInfo?.startup?.loaderEnteredMs == null ? null
      : message.modelInfo.startup.loaderEnteredMs - row.formalDispatchMs,
    resourceAndFactory: message.modelInfo?.startup ?? null,
    resources: performance.getEntriesByType('resource').map(entry => ({ name: entry.name,
      initiatorType: entry.initiatorType, startTime: entry.startTime, duration: entry.duration, responseEnd: entry.responseEnd })),
    clock: 'Worker performance.now; parent creation-to-RESULT timing remains authoritative' };
  if (message.type === 'RESULT' || message.type === 'ERROR') requests.delete(message.requestId);
  return originalPostMessage({ ...message, startupStats }, ...rest);
};
await import('../../web前端/AIWorker.js?v=hard-v2-frozen');
originalHandler = self.onmessage;
if (typeof originalHandler !== 'function') throw new Error('Original AIWorker handler was not installed');
self.onmessage = null;
originalHandlerRegisteredMs = performance.now();
for (const event of pendingEvents.splice(0)) dispatchOriginal(event);
