const moduleStarted = performance.now();
const send = self.postMessage.bind(self);
let computeStarted = null;
self.postMessage = message => send({ ...message,
  benchmarkComputeElapsedMs: computeStarted == null ? null : performance.now() - computeStarted });
await import("../AIWorker.js");
const compute = self.onmessage;
self.onmessage = event => {
  computeStarted = performance.now();
  return compute(event);
};
send({ type: "BENCHMARK_LOADED", moduleLoadMs: performance.now() - moduleStarted });
