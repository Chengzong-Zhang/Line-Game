import { Worker } from 'node:worker_threads';

export class NodeReplayValidationWorker {
  constructor(url) {
    this.thread = new Worker(`
      const { parentPort, workerData } = require('node:worker_threads');
      let ready = false;
      const pending = [];
      globalThis.self = { postMessage: message => parentPort.postMessage(message) };
      parentPort.on('message', data => ready ? self.onmessage({ data }) : pending.push(data));
      import(workerData.url).then(() => {
        ready = true;
        for (const data of pending) self.onmessage({ data });
      });
    `, { eval: true, workerData: { url: String(url) },
      execArgv: process.execArgv.filter(argument => !argument.startsWith('--input-type')) });
    this.thread.on('message', data => this.onmessage?.({ data }));
    this.thread.on('error', error => this.onerror?.(error));
    this.thread.unref();
  }
  postMessage(message) { this.thread.postMessage(message); }
  terminate() { this.terminated = true; return this.thread.terminate(); }
}

export function installReplayValidationWorkerForTests() {
  const PreviousWorker = globalThis.Worker;
  globalThis.Worker = class {
    constructor(url, options) {
      if (String(url).includes('ReplayValidationWorker.js')) return new NodeReplayValidationWorker(url);
      if (PreviousWorker) return new PreviousWorker(url, options);
      throw new Error('This test only provisions replay validation Workers');
    }
  };
}
