// Diagnostic-only wrapper: the actual production Worker handles every request.
// This file is not used by the game and does not alter search budgets or moves.
const epoch = () => performance.timeOrigin + performance.now();
const bootEpochMs = epoch(), pending = [], requests = new Map();
const send = self.postMessage.bind(self);
let loadedEpochMs = null, handle = null;
self.addEventListener('message', event => {
  if (event.data?.type === 'COMPUTE') requests.set(event.data.requestId, { receivedEpochMs: epoch() });
  if (!handle) { event.stopImmediatePropagation(); pending.push(event.data); }
});
self.postMessage = (data, ...rest) => {
  const request = requests.get(data?.requestId);
  if (request && ['READY', 'RESULT', 'ERROR'].includes(data.type)) {
    const sentEpochMs = epoch();
    if (data.type === 'READY') request.readySentEpochMs = sentEpochMs;
    const workerTiming = { bootEpochMs, loadedEpochMs, ...request, sentEpochMs };
    if (data.type !== 'READY') workerTiming.resources = performance.getEntriesByType('resource')
      .map(entry => ({ name: new URL(entry.name).pathname + new URL(entry.name).search,
        startMs: entry.startTime, durationMs: entry.duration, transferSize: entry.transferSize }));
    send({ ...data, workerTiming }, ...rest);
    if (data.type !== 'READY') requests.delete(data.requestId);
  } else send(data, ...rest);
};
await import('../AIWorker.js?v=20261022-multiplayer1');
loadedEpochMs = epoch();
const productionHandler = self.onmessage;
if (typeof productionHandler !== 'function') throw new Error('Production Worker handler was not installed');
handle = event => {
  const request = requests.get(event.data?.requestId);
  if (request) request.dispatchedEpochMs = epoch();
  return productionHandler.call(self, event);
};
self.onmessage = handle;
for (const data of pending) handle({ data });
