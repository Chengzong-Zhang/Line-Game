import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, webcrypto } from 'node:crypto';
import vm from 'node:vm';

const workerTemplate = await readFile(new URL('../../tools/offline-preview-20261118/worker.js.txt', import.meta.url), 'utf8');
const body = 'preview bytes';
const file = { path: 'index.html', size: Buffer.byteLength(body), sha256: createHash('sha256').update(body).digest('hex') };
const source = workerTemplate.replace('__VERSION__', JSON.stringify('test-version')).replace('__FILES__', JSON.stringify([file]));
const stores = new Map();
const caches = {
  async open(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name);
    return { async put(key, value) { map.set(String(key), value.clone()); }, async match(key) { return map.get(String(key))?.clone(); } };
  },
  async delete(name) { return stores.delete(name); },
};
let networkBody = body;
const listeners = new Map();
const self = { registration: { scope: 'http://localhost:9123/test-version/' }, clients: { async claim() {} }, async skipWaiting() {}, addEventListener(type, listener) { listeners.set(type, listener); } };
vm.runInNewContext(source, { self, caches, crypto: webcrypto, fetch: async () => new Response(networkBody), URL, Response, Uint8Array, Map, Array, Error });
async function dispatch(type, extra = {}) {
  let work;
  listeners.get(type)({ ...extra, waitUntil(promise) { work = promise; } });
  return work;
}
await dispatch('install');
await dispatch('activate');
async function status() {
  let value;
  await dispatch('message', { data: { type: 'OFFLINE_PREVIEW_STATUS' }, ports: [{ postMessage(v) { value = v; } }] });
  return value;
}
assert.equal((await status()).ready, true);
networkBody = 'wrong bytes';
await assert.rejects(dispatch('install'), /Integrity mismatch/);
assert.equal((await status()).ready, true, 'failed reinstall must preserve active cache');
let fetchResult;
listeners.get('fetch')({ request: { url: `${self.registration.scope}index.html?v=old`, method: 'GET' }, respondWith(promise) { fetchResult = promise; } });
assert.equal(await (await fetchResult).text(), body);
listeners.get('fetch')({ request: { url: `${self.registration.scope}missing.js`, method: 'GET' }, respondWith(promise) { fetchResult = promise; } });
assert.equal((await fetchResult).status, 404);
const stageName = [...stores.keys()].find((name) => name.includes('-stage-'));
stores.get(stageName).set(`${self.registration.scope}index.html`, new Response('corrupt cache'));
assert.equal((await status()).ready, false, 'corrupt cached resource cannot claim readiness');
stores.get(stageName).delete(`${self.registration.scope}index.html`);
assert.equal((await status()).ready, false, 'missing cached resource cannot claim readiness');
console.log('offline preview worker integrity, failed reinstall, cache-only routing and readiness: PASS');
