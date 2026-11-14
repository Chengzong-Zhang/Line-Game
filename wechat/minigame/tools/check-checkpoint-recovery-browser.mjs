// Production bundles + real browser Workers in an isolated, simulated wx host.
// Never opens the user's browser profile or reads real device/account storage.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright-core';
import { startOfflineServer } from './offline-server.mjs';

assert.ok(process.argv[2], 'Supply an output directory');
const output = path.resolve(process.argv[2]);
await fs.mkdir(output, { recursive: true });
const host = await startOfflineServer();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 700, height: 1000 }, serviceWorkers: 'block' });
const prefix = 'lifeline-offline-host-v1:lifeline-wechat-session-v1-';
const errors = [], checks = [];
let page;
const trace = () => page.evaluate(() => globalThis.offlineProbe.read());
async function open(fault = null) {
  page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(fault => {
    globalThis.checkpointFault = fault;
    let wxHost;
    Object.defineProperty(globalThis, 'wx', { configurable: true, get: () => wxHost, set: value => {
      wxHost = value;
      const get = value.getStorageSync, set = value.setStorageSync, create = value.createWorker;
      value.getStorageSync = key => {
        if (checkpointFault === 'read' && key.startsWith('lifeline-wechat-session-v1-')) throw Error('synthetic read failure');
        return get(key);
      };
      value.setStorageSync = (key, raw) => {
        if (checkpointFault === 'torn' && key.startsWith('lifeline-wechat-session-v1-')) {
          set(key, raw.slice(0, 30)); throw Error('synthetic interrupted write');
        }
        return set(key, raw);
      };
      value.createWorker = entry => {
        const w = create(entry), post = w.postMessage, on = w.onMessage, requests = new Map();
        w.postMessage = message => { requests.set(message.id, message.kind); post(message); };
        w.onMessage = listener => on(message => {
          if (checkpointFault === 'load' && ['STATE', 'VALIDATE_SAVE'].includes(requests.get(message.id)))
            listener({ ...message, ok: false, result: undefined, error: 'UNEXPECTED_COMPUTE' });
          else listener(message);
        });
        return w;
      };
    } });
  }, fault);
  await page.goto(host.origin);
  await page.waitForFunction(() => globalThis.offlineProbe?.read().texts.length);
}
async function click(point) {
  await page.locator('#game').scrollIntoViewIfNeeded();
  const state = await trace(), box = await page.locator('#game').boundingBox();
  await page.mouse.click(box.x + point.x * box.width / state.metrics.width, box.y + point.y * box.height / state.metrics.height);
  await page.waitForTimeout(180);
}
async function text(pattern, scroll = false) {
  for (let i = 0; i < (scroll ? 24 : 4); i++) {
    const state = await trace();
    const row = state.texts.find(row => pattern.test(row.text) && (!scroll || !state.clip
      || row.y > state.clip.y + 23 && row.y < state.clip.y + state.clip.height - 23));
    if (row) return click(row);
    if (scroll) {
      const box = await page.locator('#game').boundingBox();
      await page.mouse.move(box.x + box.width * .9, box.y + box.height * .8);
      await page.mouse.wheel(0, 210);
    }
    await page.waitForTimeout(150);
  }
  throw Error(`Visible text missing: ${pattern}`);
}
const records = () => page.evaluate(prefix => [0, 1].map(slot => ({ slot, raw: localStorage.getItem(prefix + slot) })), prefix);
async function state(turn) {
  await page.waitForFunction(turn => globalThis.offlineProbe.read().lastState?.snapshot?.turnCount === turn, turn);
  return (await trace()).lastState;
}
async function move(turn) {
  await page.waitForFunction(() => globalThis.offlineProbe.read().circles.some(c => c.fill === '#8ab397'));
  await click((await trace()).circles.find(c => c.fill === '#8ab397'));
  await text(/^确认落子$/);
  return state(turn);
}
async function pending() {
  await page.waitForFunction(() => globalThis.offlineProbe.read().texts.some(row => row.text === '重试读取'));
}
try {
  await open();
  await page.waitForFunction(() => globalThis.offlineProbe.read().lastState?.snapshot);
  await text(/^棋盘舱$/);
  await text(/^拓扑棋盘/, true); await text(/^环面$/, true);
  await text(/^按当前配置重置$/, true);
  await page.waitForFunction(() => globalThis.offlineProbe.read().lastState?.snapshot?.rulesVersion === 'surface-v1');
  await move(1); const second = await move(2), twoSlots = await records();
  assert.ok(twoSlots.every(({ raw }) => JSON.parse(raw).payload.session.topologyState === undefined));
  await page.locator('#background').click(); await page.locator('#background').click();
  assert.deepEqual(await records(), twoSlots);
  await page.close(); await open();
  assert.equal((await state(2)).stateHash, second.stateHash);
  assert.deepEqual(await records(), twoSlots);
  checks.push('two moves, background/foreground and a new page/Worker preserve identical checkpoints and complete hash');

  const third = await move(3), threeSlots = await records();
  await page.close(); await open('load'); await pending();
  assert.deepEqual(await records(), threeSlots);
  await page.locator('#background').click(); await page.locator('#background').click();
  assert.deepEqual(await records(), threeSlots);
  await page.evaluate(() => { checkpointFault = null; }); await text(/^重试读取$/);
  assert.equal((await state(3)).stateHash, third.stateHash);
  assert.deepEqual(await records(), threeSlots);
  assert.ok((await trace()).tasks.filter(t => t.kind === 'STATE').every(t => t.payload.actions.length === 3));
  assert.ok((await trace()).tasks.some(t => t.kind === 'VALIDATE_SAVE' && t.payload.payload.session.actions.length === 3));
  checks.push('save-validation failure preserves newest record through background; retry validates and restores three moves without an empty/older STATE');

  await page.close(); await open('read'); await pending();
  assert.deepEqual(await records(), threeSlots);
  await page.locator('#game').screenshot({ path: path.join(output, 'retry-loading.png') });
  await page.evaluate(() => { checkpointFault = null; }); await text(/^重试读取$/);
  assert.equal((await state(3)).stateHash, third.stateHash);
  assert.deepEqual(await records(), threeSlots);
  checks.push('native read failure offers retry loading and restores exactly the same three moves');

  await page.evaluate(() => { checkpointFault = 'torn'; }); await move(4);
  await page.waitForFunction(() => globalThis.offlineProbe.read().texts.some(row => row.text === '重试保存'));
  await page.close(); await open();
  assert.equal((await state(3)).stateHash, third.stateHash);
  await page.locator('#background').click(); await page.locator('#background').click();
  const repaired = await records(); assert.ok(repaired.every(({ raw }) => JSON.parse(raw).payload));
  await page.close(); await open();
  assert.equal((await state(3)).stateHash, third.stateHash);
  await move(4);
  await page.close(); await open(); const fourth = await state(4);
  await page.locator('#game').screenshot({ path: path.join(output, 'restored-four-moves.png') });
  checks.push('interrupted fourth write recovers last complete third move, repairs redundancy and persists the next move across another new Worker');
  assert.deepEqual(errors, []);
  const observed = await trace(); assert.deepEqual(observed.errors, []);
  assert.equal(observed.loginCalls + observed.requestCalls + observed.socketCalls, 0);
  const packageInfo = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const hashes = {};
  for (const name of ['game.js', 'workers/index.js', 'build-manifest.json'])
    hashes[name] = createHash('sha256').update(await fs.readFile(new URL('../dist/' + name, import.meta.url))).digest('hex');
  const receipt = { status: 'PASS_BROWSER_CHECKPOINT_RECOVERY', version: packageInfo.version,
    browser: browser.version(), scope: 'Production offline bundles; real Canvas and browser Workers; simulated native wx storage/lifecycle/faults; fresh isolated profile.',
    deviceVerified: false, realCrashReproduced: false, finalTurn: fourth.snapshot.turnCount,
    finalStateHash: fourth.stateHash, checks, hashes, errors,
    screenshots: ['retry-loading.png', 'restored-four-moves.png'] };
  await fs.writeFile(path.join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  console.log(JSON.stringify({ status: receipt.status, checks: checks.length, output }));
} catch (error) {
  if (page && !page.isClosed()) {
    await fs.writeFile(path.join(output, 'failure.json'), JSON.stringify({ message: error.message, trace: await trace() }, null, 2));
    await page.locator('#game').screenshot({ path: path.join(output, 'failure.png') });
  }
  throw error;
} finally { await context.close(); await browser.close(); await host.close(); }
