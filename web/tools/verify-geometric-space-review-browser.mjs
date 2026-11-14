import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../wechat/minigame/node_modules/playwright-core/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = path.join(root, 'working/tmp/geometric-space-ui-20261114/f-review', process.argv.includes('--canvas') ? 'canvas' : 'webgl');
await fs.mkdir(output, { recursive: true });
const vue = await fs.readFile(path.join(root, 'working/tmp/player-feedback-20261112/vue-test-deps/node_modules/vue/dist/vue.global.prod.js'));
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    assert(pathname.startsWith('/web/web前端/'));
    let file = path.join(root, pathname);
    assert(file.startsWith(`${path.join(root, 'web/web前端')}${path.sep}`));
    if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
    const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.md': 'text/plain', '.json': 'application/json' };
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    response.end(await fs.readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: process.argv.includes('--canvas') ? ['--disable-webgl'] : [] });
const report = { environment: 'Windows isolated headless Chrome, external requests blocked', cases: [] };
try {
  for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await context.route('**/*', route => route.request().url().includes('/vue@3/dist/vue.global.prod.js')
      ? route.fulfill({ body: vue, contentType: 'text/javascript' })
      : route.request().url().startsWith(origin) ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${origin}/web/web前端/`);
    await page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy?.controller?.engine);
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      if (vm.tutorialActive) await vm.finishTutorial();
    });
    await page.locator('.header-settings').click();
    await page.locator('#decoration-level').selectOption('off');
    await page.locator('#motion-level').selectOption('reduced');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.decoration), 'off');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), 'reduced');
    const controls = page.locator('.utility-modal-display button, .utility-modal-display select');
    await controls.last().focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('utility-close')), true);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.utility-modal-display', { state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('header-settings')), true);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy?.controller?.engine);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.decoration), 'off');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), 'reduced');
    const ruleBefore = await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      const { serializeEngineState } = await import('./AIStateProtocol.js');
      return JSON.stringify(serializeEngineState(vm.controller.engine));
    });
    await page.locator('.header-settings').click();
    await page.locator('#decoration-level').selectOption('full');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      const { serializeEngineState } = await import('./AIStateProtocol.js');
      return JSON.stringify(serializeEngineState(vm.controller.engine));
    }), ruleBefore);
    await page.screenshot({ path: path.join(output, `web-${width}.png`) });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      if (vm.tutorialActive) await vm.finishTutorial();
      vm.selectedPlayerCount = 15;
      vm.handleBoardShapeChange('hexagon');
      await Vue.nextTick();
      if (!await vm.startLocalMatch()) throw new Error('15-seat normal match setup failed ' + JSON.stringify({feedback: vm.actionFeedback, count: vm.selectedPlayerCount, shape: vm.selectedBoardShape, starts: vm.selectedStartingPoints,locked:vm.settingsLocked,tutorial:vm.tutorialActive}));
      await Vue.nextTick();
    });
    const identities = await page.evaluate(() => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      const cards = [...document.querySelectorAll('.board-score-strip .score-card')];
      return {
        players: vm.controller.engine.activePlayers,
        nodeColors: vm.controller.engine.activePlayers.map(player => vm.controller.renderer._getPlayerStyle(player, 'Node')),
        cards: cards.map(card => ({ text: card.innerText, color: getComputedStyle(card.querySelector('strong')).color })),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    assert.equal(identities.players.length, 15);
    assert.equal(new Set(identities.nodeColors).size, 15);
    assert.equal(identities.cards.length, 15);
    assert.equal(new Set(identities.cards.map(card => card.color)).size, 15);
    assert.equal(identities.overflow, false);
    await page.screenshot({ path: path.join(output, `web-${width}-15-seats.png`), fullPage: true });
    assert.deepEqual(errors, []);
    report.cases.push({ width, height, preferenceReload: true, focusTrapAndReturn: true, escapeClose: true, fullRuleStatePreserved: true, overflow: false, fifteenSeatColors: true, errors });
    await context.close();
  }
  const context = await browser.newContext();
  await context.route('**/*', route => route.request().url().includes('/vue@3/dist/vue.global.prod.js')
    ? route.fulfill({ body: vue, contentType: 'text/javascript' })
    : route.request().url().startsWith(origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  await page.goto(`${origin}/web/web前端/`);
  await page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy?.controller?.engine);
  report.surface = await page.evaluate(async () => {
    const { mountTopologySurface3D } = await import('./TopologySurface3D.js');
    const { GameEngine } = await import('./GameEngine.js');
    const { createSurfacePreset } = await import('./BoardPresets.js');
    const host = document.createElement('div'); host.style.width = '500px'; document.body.append(host);
    let nextFrame = 1;
    const frames = new Map();
    const oldRaf = window.requestAnimationFrame, oldCancel = window.cancelAnimationFrame;
    window.requestAnimationFrame = fn => { const id = nextFrame++; frames.set(id, fn); return id; };
    window.cancelAnimationFrame = id => frames.delete(id);
    const game = new GameEngine({ boardDefinition: createSurfacePreset('sphere', { gridSize: 5 }) });
    const snapshot = game.getSnapshot();
    const viewer = mountTopologySurface3D(host, snapshot, { language: 'en' });
    const canvas = host.querySelector('canvas');
    const rotate = [...host.querySelectorAll('button')].find(button => button.textContent === 'Start rotation');
    const result = { backend: viewer.backend, staticFrames: frames.size };
    rotate.click(); result.startedFrames = frames.size;
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange')); result.hiddenFrames = frames.size;
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange')); result.resumedFrames = frames.size;
    viewer.update(snapshot, { presentation: { motion: 'reduced' } });
    result.rotationDisabled = rotate.disabled;
    for (const [id, fn] of [...frames]) { frames.delete(id); fn(); }
    result.reducedFrames = frames.size;
    rotate.dispatchEvent(new MouseEvent('click')); result.forcedReducedClickFrames = frames.size;
    const before = JSON.stringify(snapshot);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    result.manualViewRuleStateIntact = JSON.stringify(snapshot) === before;
    viewer.destroy(); result.destroyFrames = frames.size; result.removed = !host.firstChild;
    window.requestAnimationFrame = oldRaf; window.cancelAnimationFrame = oldCancel;
    delete document.hidden;
    return result;
  });
  assert.equal(report.surface.staticFrames, 0);
  assert.equal(report.surface.startedFrames, 1);
  assert.equal(report.surface.hiddenFrames, 0);
  assert.equal(report.surface.resumedFrames, 1);
  assert.equal(report.surface.rotationDisabled, true);
  assert.equal(report.surface.reducedFrames, 0);
  assert.equal(report.surface.forcedReducedClickFrames, 0);
  assert.equal(report.surface.manualViewRuleStateIntact, true);
  assert.equal(report.surface.destroyFrames, 0);
  assert.equal(report.surface.removed, true);
  await context.close();
  report.status = 'PASS';
} finally {
  await browser.close(); server.close();
  await fs.writeFile(path.join(output, 'receipt.json'), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify(report));
