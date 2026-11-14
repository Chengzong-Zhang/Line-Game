import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { build } from '../../wechat/minigame/node_modules/esbuild/lib/main.js';
import { chromium } from '../../wechat/minigame/node_modules/playwright-core/index.mjs';
import { nativeWebCompatibility } from '../../wechat/minigame/tools/web-compat.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = path.resolve(process.argv[2] || repo);
const upgradedSource = await fs.stat(path.join(source, 'web/web前端/PresentationTokens.js')).then(() => true, () => false);
const output = path.resolve(process.argv[3] || path.join(repo, 'working/tmp/geometric-space-ui-20261114/after'));
const vue = await fs.readFile(path.join(repo, 'working/tmp/player-feedback-20261112/vue-test-deps/node_modules/vue/dist/vue.global.prod.js'));
await fs.mkdir(output, { recursive: true });
const sourceHashes = {};
async function hashSources(directory, recursive) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && recursive) await hashSources(file, true);
    if (entry.isFile() && /\.(?:js|mjs|css|html|md)$/.test(entry.name)) {
      sourceHashes[path.relative(source, file).replaceAll('\\', '/')] = createHash('sha256').update(await fs.readFile(file)).digest('hex');
    }
  }
}
await hashSources(path.join(source, 'web/web前端'), false);
await hashSources(path.join(source, 'web/web前端/guide'), true);
await hashSources(path.join(source, 'wechat/minigame/src'), true);
await hashSources(path.join(source, 'wechat/minigame/preview'), false);
const miniRoot = path.join(source, 'wechat/minigame');
const compatibility = await nativeWebCompatibility(source, new Set());
const bundles = {};
for (const [entry, route, globalName] of [
  ['src/app.js', '/preview/generated/app.js', 'Lifeline'],
  ['src/workers/index.js', '/dist/workers/index.js', undefined],
]) {
  const result = await build({ absWorkingDir: miniRoot, entryPoints: [entry], bundle: true, write: false,
    format: 'iife', globalName, minify: true, platform: 'browser', target: 'es2018', loader: { '.md': 'text' },
    nodePaths: [path.join(repo, 'wechat/minigame/node_modules')],
    define: { 'import.meta.url': 'undefined' }, plugins: [{ name: 'cache-query', setup(builder) {
      builder.onResolve({ filter: /\?v=/ }, args => ({ path: path.resolve(args.resolveDir, args.path.split('?')[0]) }));
    } }, compatibility.plugin] });
  bundles[route] = result.outputFiles[0].text;
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.md': 'text/plain', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    response.setHeader('Cache-Control', 'no-store');
    if (bundles[pathname]) return response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(bundles[pathname]);
    if (pathname === '/preview/runtime.json') return response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"onlineFixture":false}');
    const mini = pathname.startsWith('/preview/') || pathname.startsWith('/dist/');
    assert(mini || pathname.startsWith('/web/web前端/'));
    const base = mini ? miniRoot : path.join(source, 'web/web前端');
    const relative = mini ? pathname.slice(1) : pathname.slice('/web/web前端/'.length);
    let file = path.resolve(base, relative || 'index.html');
    assert(file.startsWith(`${base}${path.sep}`));
    if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
    if (pathname === '/preview/host.js') {
      const host = (await fs.readFile(file, 'utf8')).replace('frame: (fn) => requestAnimationFrame(fn)',
        'frame: fn => requestAnimationFrame(time => { const start = performance.now(); try { fn(time); } finally { (window.uiNativeFrames ??= []).push(performance.now() - start); } })');
      return response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(host);
    }
    response.writeHead(200, { 'Content-Type': `${types[path.extname(file)] || 'application/octet-stream'}; charset=utf-8` });
    response.end(await fs.readFile(file));
  } catch { response.writeHead(404).end('Unavailable in isolated UI check'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.LIFELINE_TEST_BROWSER_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const report = { source, environment: 'Windows isolated headless Chromium, real Web entry, Mini native Canvas via preview bridge and real browser Worker',
  browser: await browser.version(), sourceHashes, deviceScaleFactor: 1, cases: [], screenshots: [],
  limitations: ['WeChat host, physical device and public channel acceptance require their corresponding environment.'] };
const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function capture(page, name) {
  await page.waitForFunction(() => ![...document.querySelectorAll('[class]')].some(element =>
    /\b[\w-]+-(?:enter|leave)-active\b/.test(element.className)));
  await frame(page);
  const bytes = await page.screenshot({ path: path.join(output, `${name}.png`) });
  report.screenshots.push({ file: `${name}.png`, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
}
async function contextFor(width, height, language) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: language === 'zh' ? 'zh-CN' : 'en-US' });
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url.includes('/vue@3/dist/vue.global.prod.js')) return route.fulfill({ body: vue, contentType: 'text/javascript' });
    return url.startsWith(origin) ? route.continue() : route.abort();
  });
  await context.addInitScript(language => {
    localStorage.setItem('triaxis-language', language);
    localStorage.setItem('lifeline-wx-language', language);
    window.uiWorkerErrors = [];
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args);
        this.addEventListener('error', event => window.uiWorkerErrors.push({ message: event.message, filename: event.filename, line: event.lineno }));
      }
    };
  }, language);
  return context;
}
async function tapMini(page, id) {
  const button = await page.evaluate(id => previewApp.getButtons().find(item => item.id === id), id);
  assert(button && !button.disabled, `Mini active control ${id}`);
  const bounds = await page.locator('canvas').boundingBox();
  const logical = await page.evaluate(() => ({ width: +new URLSearchParams(location.search).get('width'), height: +new URLSearchParams(location.search).get('height') }));
  await page.mouse.click(bounds.x + (button.x + button.width / 2) * bounds.width / logical.width,
    bounds.y + (button.y + button.height / 2) * bounds.height / logical.height);
  await frame(page);
}
async function verifyWebMatchFlow(page, label) {
  await page.waitForSelector('.guide-overlay', { state: 'detached' });
  await frame(page);
  const feedbackMs = [];
  for (let index = 0; index < 2; index++) {
    const target = await page.evaluate(() => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      const point = vm.controller.engine.getLegalMoves()[0].point;
      const pixel = vm.controller.renderer.getPointPixelCoordinates(point);
      const rect = vm.controller.canvas.getBoundingClientRect();
      const layout = vm.controller.renderer.layout;
      window.uiActionAt = null;
      vm.controller.canvas.addEventListener('click', () => { window.uiActionAt = performance.now(); }, { once: true, capture: true });
      return { x: rect.left + pixel.x * rect.width / layout.cssWidth, y: rect.top + pixel.y * rect.height / layout.cssHeight,
        actions: vm.localGameActions.length };
    });
    await page.mouse.click(target.x, target.y);
    await page.waitForFunction(count => document.querySelector('#app')._vnode.component.proxy.localGameActions.length > count, target.actions);
    await frame(page);
    feedbackMs.push(await page.evaluate(() => performance.now() - window.uiActionAt));
  }
  const savedState = await page.evaluate(async () => {
    const vm = document.querySelector('#app')._vnode.component.proxy;
    const { serializeRuleState } = await import('./ReplayCodec.js');
    if (!vm.retryLocalSave()) throw new Error('Local save failed');
    return JSON.stringify(serializeRuleState(vm.controller.engine));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const vm = document.querySelector('#app')?._vnode?.component?.proxy;
    return vm?.controller?.engine && vm.localMatchStarted && vm.localGameActions.length === 2;
  });
  const restoredState = await page.evaluate(async () => {
    const vm = document.querySelector('#app')._vnode.component.proxy;
    const { serializeRuleState } = await import('./ReplayCodec.js');
    return JSON.stringify(serializeRuleState(vm.controller.engine));
  });
  assert.equal(restoredState, savedState, 'Browser reload must preserve the complete saved rule state');
  await page.evaluate(async () => {
    const vm = document.querySelector('#app')._vnode.component.proxy;
    await vm.handleSkip(); await vm.handleSkip();
  });
  await page.waitForSelector('.result-overlay');
  await capture(page, `${label}-result`);
  await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleClosePrompt());
  const downloadPromise = page.waitForEvent('download');
  await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleExportReplay());
  const download = await downloadPromise;
  await download.saveAs(path.join(output, `${label}-replay.json`));
  await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleStartReplay('current'));
  await page.waitForFunction(() => document.querySelector('#app')._vnode.component.proxy.replayMode);
  await capture(page, `${label}-replay`);
  await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleSeekReplay(1));
  await page.waitForFunction(() => document.querySelector('#app')._vnode.component.proxy.replayCursor === 1);
  await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleExitReplay());
  await page.waitForFunction(() => !document.querySelector('#app')._vnode.component.proxy.replayMode);
  return { realCanvasMoves: 2, inputToTwoFramesMs: feedbackMs, restoredFullState: true, passToResult: true, replayExport: true, replaySeekAndExit: true };
}
async function verifyWebPreferences(page) {
  await page.waitForSelector('.guide-overlay', { state: 'detached' });
  const before = await page.evaluate(async () => {
    const vm = document.querySelector('#app')._vnode.component.proxy;
    const { serializeRuleState } = await import('./ReplayCodec.js');
    vm.handleOpenUtilityDeck('display');
    return JSON.stringify(serializeRuleState(vm.controller.engine));
  });
  for (const level of ['quiet', 'off', 'full']) {
    await page.locator('#decoration-level').selectOption(level);
    await page.waitForFunction(level => document.querySelector('#app')._vnode.component.proxy.controller.renderer.presentation.decorationLevel === level, level);
  }
  await page.locator('#motion-level').selectOption('reduced');
  await page.waitForFunction(() => document.querySelector('#app')._vnode.component.proxy.controller.renderer.presentation.motion === 'reduced');
  const state = await page.evaluate(async () => {
    const vm = document.querySelector('#app')._vnode.component.proxy;
    const { serializeRuleState } = await import('./ReplayCodec.js');
    vm.handleCloseUtilityDeck();
    return JSON.stringify(serializeRuleState(vm.controller.engine));
  });
  assert.equal(state, before);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const vm = document.querySelector('#app')?._vnode?.component?.proxy;
    return vm?.controller?.renderer?.presentation?.motion === 'reduced' && vm.localMatchStarted;
  });
  const restored = await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.controller.renderer.presentation);
  assert.equal(restored.decorationLevel, 'full');
  return { levels: ['quiet', 'off', 'full'], motion: 'reduced', persistedAfterReload: true, fullRuleStatePreserved: true };
}
async function verifyMiniMatchFlow(page, label) {
  await tapMini(page, 'home');
  const preferences = {};
  if (upgradedSource) {
    const stateHash = await page.evaluate(() => previewApp.session.stateHash);
    await tapMini(page, 'cabin-board');
    await tapMini(page, 'display-open');
    for (const level of ['quiet', 'off', 'full']) {
      await tapMini(page, 'display-decoration');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('lifeline-wx-display-v1')).presentation.decorationLevel), level);
    }
    await tapMini(page, 'display-motion');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('lifeline-wx-display-v1')).presentation.motion), 'reduced');
    assert.equal(await page.evaluate(() => previewApp.session.stateHash), stateHash);
    await tapMini(page, 'display-back'); await tapMini(page, 'cabin-close');
    preferences.levels = ['quiet', 'off', 'full']; preferences.motion = 'reduced'; preferences.ruleStatePreserved = true;
  } else await tapMini(page, 'cabin-close');
  await page.evaluate(() => previewApp.session.newGame(5, 'human'));
  await frame(page);
  for (let index = 0; index < 2; index++) {
    const target = await page.evaluate(() => {
      const point = previewApp.session.snapshot.legalMoves[0].point;
      const layout = previewApp.getLayout();
      return { x: layout.left + (point[0] + point[1] / 2) * layout.spacing,
        y: layout.bottom + (layout.verticalSign || -1) * point[1] * layout.spacing * Math.sqrt(3) / 2 };
    });
    const bounds = await page.locator('canvas').boundingBox();
    const logical = await page.evaluate(() => ({ width: +new URLSearchParams(location.search).get('width'), height: +new URLSearchParams(location.search).get('height') }));
    await page.mouse.click(bounds.x + target.x * bounds.width / logical.width, bounds.y + target.y * bounds.height / logical.height);
    await frame(page);
    await tapMini(page, 'confirm');
    await page.waitForFunction(count => previewApp.session.actions.length === count && !previewApp.session.busy, index + 1);
  }
  const saved = await page.evaluate(() => {
    if (!previewApp.session.save()) throw new Error('Mini save failed');
    return previewApp.session.stateHash;
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.previewApp?.session?.snapshot && !previewApp.session.busy && previewApp.session.actions.length === 2);
  assert.equal(await page.evaluate(() => previewApp.session.stateHash), saved);
  if (upgradedSource) {
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('lifeline-wx-display-v1')).presentation.motion), 'reduced');
    preferences.persistedAfterReload = true;
  }
  if (await page.evaluate(() => previewApp.getButtons().some(button => button.id === 'pause-resume'))) await tapMini(page, 'pause-resume');
  for (let index = 0; index < 2; index++) {
    const count = await page.evaluate(() => previewApp.session.actions.length);
    await tapMini(page, 'skip');
    await page.waitForFunction(count => previewApp.session.actions.length > count && !previewApp.session.busy, count);
  }
  assert.equal(await page.evaluate(() => previewApp.session.snapshot.gameOver), true);
  await capture(page, `${label}-result`);
  await tapMini(page, 'replay');
  await page.waitForFunction(() => previewApp.session.replayIndex === 0 && !previewApp.session.busy);
  await capture(page, `${label}-replay`);
  await tapMini(page, 'exit-replay');
  await page.waitForFunction(() => previewApp.session.replayIndex === null && !previewApp.session.busy);
  return { humanFixture: { size: 5, players: 2 }, realCanvasSelectAndConfirm: 2, restoredRuleHash: true,
    passToResult: true, replayAndExit: true, preferences };
}
async function verifyWebPasswordForm(page, label) {
  let attempts = 0;
  const fixturePassword = 'synthetic-ui-password';
  await page.route('**/api/wechat/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    const respond = (body, status = 200) => route.fulfill({ status, json: body });
    if (pathname.endsWith('/status')) return respond({ enabled: true, webLogin: true, webAuthMode: 'password', passwordLogin: true });
    if (pathname.endsWith('/login/password-session')) {
      attempts++;
      const input = route.request().postDataJSON();
      if (input.password !== fixturePassword) return respond({ detail: 'LOGIN_FAILED' }, 401);
      assert.equal(input.username, 'ui-fixture');
      return respond({ protocol: 1, token: 'synthetic-ui-session', expiresIn: 3600, account: { uid: 'ui-fixture', displayName: 'UI fixture' } });
    }
    if (pathname.endsWith('/account/link-code')) return respond({ code: 'UIFIXTURE', expiresIn: 300 });
    return respond({ detail: 'ISOLATED_UI_FIXTURE_ROUTE' }, 404);
  });
  await page.evaluate(() => localStorage.setItem('triaxis-auth', JSON.stringify({ username: 'ui-fixture', token: 'synthetic-web-ui-token' })));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy?.controller?.engine);
  await page.evaluate(() => {
    const vm = document.querySelector('#app')._vnode.component.proxy;
    vm.handleClosePrompt(); vm.handleOpenUtilityDeck('network');
  });
  const launch = page.getByRole('button', { name: /生成一次性绑定码|Generate one-time code/ });
  await launch.click();
  const input = page.locator('#shared-password-input');
  await input.waitFor({ state: 'visible' });
  assert.equal(await page.locator('#shared-password-username').inputValue(), 'ui-fixture');
  await input.fill('incorrect-ui-fixture');
  await input.press('Enter');
  await page.waitForFunction(() => Boolean(document.querySelector('#app')._vnode.component.proxy.sharedPasswordError));
  assert.equal(await input.inputValue(), '');
  await input.fill(fixturePassword);
  await input.press('Enter');
  await page.waitForFunction(() => document.querySelector('#app')._vnode.component.proxy.accountLinkCode === 'UIFIXTURE');
  assert.equal(await input.count(), 0);
  assert.equal(attempts, 2);
  const stored = await page.evaluate(() => Object.values(localStorage).join(''));
  assert(!stored.includes(fixturePassword) && !stored.includes('incorrect-ui-fixture'));
  await capture(page, `${label}-network-form`);
  return { inputDriver: 'REAL_BROWSER_DOM', service: 'EXPLICIT_SYNTHETIC_HTTP_RESPONSES', wrongPasswordRetry: true,
    realFormSubmissions: attempts, passwordCleared: true, passwordAbsentFromStorage: true };
}
try {
  for (const [width, height, language] of [[1440, 900, 'zh'], [390, 844, 'zh'], [320, 568, 'en']]) {
    const context = await contextFor(width, height, language);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const start = performance.now();
    await page.goto(`${origin}/web/web前端/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy?.controller?.engine);
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      if (vm.tutorialActive) await vm.finishTutorial();
    });
    await frame(page);
    const initializedMs = performance.now() - start;
    await capture(page, `web-${language}-${width}-lobby`);
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleOpenUtilityDeck('board'));
    await capture(page, `web-${language}-${width}-setup`);
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleCloseUtilityDeck());
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      await vm.startLocalMatch();
    });
    await frame(page);
    await capture(page, `web-${language}-${width}-game`);
    const metrics = await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      const { serializeRuleState } = await import('./ReplayCodec.js');
      window.uiRuleState = JSON.stringify(serializeRuleState(vm.controller.engine));
      const renderer = vm.controller.renderer;
      const samples = [];
      for (let index = 0; index < 90; index++) {
        renderer.invalidate?.();
        const start = performance.now();
        renderer.render(renderer.lastSnapshot, { _immediate: true, force: true, skipResize: true });
        if (index >= 10) samples.push(performance.now() - start);
      }
      samples.sort((a, b) => a - b);
      return { renderMedianMs: samples[Math.floor(samples.length / 2)], renderP95Ms: samples[Math.floor(samples.length * .95)],
        heapBytes: performance.memory?.usedJSHeapSize ?? null, viewportOverflow: document.documentElement.scrollWidth > innerWidth + 1,
        canvas: { width: renderer.canvas.width, height: renderer.canvas.height }, samples: samples.length };
    });
    assert(!metrics.viewportOverflow);
    for (const entry of ['rules-essential', 'thanks']) {
      await page.evaluate(entry => document.querySelector('#app')._vnode.component.proxy.handleOpenGuideEntry(entry), entry);
      await page.waitForSelector('.guide-reader');
      await capture(page, `web-${language}-${width}-${entry}`);
      await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleCloseGuideEntry());
    }
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleOpenGuideEntry('topology'));
    await page.waitForSelector('#rulesMath-topology', { state: 'attached' });
    await page.waitForFunction(() => document.querySelector('.guide-reader-layout')?.scrollTop > 0);
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleCloseGuideEntry());
    const preserved = await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      const { serializeRuleState } = await import('./ReplayCodec.js');
      return JSON.stringify(serializeRuleState(vm.controller.engine)) === window.uiRuleState;
    });
    assert(preserved);
    const preferences = upgradedSource ? await verifyWebPreferences(page) : null;
    const matchFlow = await verifyWebMatchFlow(page, `web-${language}-${width}`);
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => ({ tag: document.activeElement.tagName, name: document.activeElement.getAttribute('aria-label') || document.activeElement.innerText?.slice(0, 80) }));
    assert.notEqual(focus.tag, 'BODY');
    assert.deepEqual(errors, []);
    const passwordForm = upgradedSource ? await verifyWebPasswordForm(page, `web-${language}-${width}`) : null;
    assert.deepEqual(errors, []);
    report.cases.push({ platform: 'web', width, height, language, initializedMs, ...metrics, ruleStatePreserved: preserved, topologyDirectChapter: true, preferences, matchFlow, keyboardFocus: focus, passwordForm, errors });
    await context.close();
  }
  for (const [width, height, language] of [[390, 844, 'zh'], [320, 568, 'en']]) {
    const context = await contextFor(width, height, language);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    const start = performance.now();
    await page.goto(`${origin}/preview/index.html?width=${width}&height=${height}`, { waitUntil: 'domcontentloaded' });
    try {
      await page.waitForFunction(() => window.previewApp?.session?.snapshot && !previewApp.session.busy);
    } catch (error) {
      await capture(page, `mini-${language}-${width}-startup-failure`);
      report.cases.push({ platform: 'mini', width, height, language, errors,
        diagnostics: await page.evaluate(() => ({ initialized: Boolean(window.previewApp), sessionError: window.previewApp?.session?.error, workerErrors: window.uiWorkerErrors, html: document.body.innerText })) });
      throw error;
    }
    const initializedMs = performance.now() - start;
    await capture(page, `mini-${language}-${width}-game`);
    const metrics = await page.evaluate(async () => {
      const capture = previewApp.session.capture({ checkpoint: true });
      delete capture.session.savedAt;
      window.uiRuleState = JSON.stringify(capture);
      window.uiNativeFrames = [];
      for (let index = 0; index < 50; index++) {
        previewApp.redraw();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      const samples = window.uiNativeFrames.slice(10);
      samples.sort((a, b) => a - b);
      return { renderMedianMs: samples[Math.floor(samples.length / 2)], renderP95Ms: samples[Math.floor(samples.length * .95)], samples: samples.length,
        heapBytes: performance.memory?.usedJSHeapSize ?? null, buttons: previewApp.getButtons().length };
    });
    assert(metrics.samples >= 35, 'Mini frame callback measurement must contain completed draws');
    await tapMini(page, 'cabin-board');
    await capture(page, `mini-${language}-${width}-setup`);
    await tapMini(page, 'cabin-guide');
    await capture(page, `mini-${language}-${width}-guide`);
    await page.mouse.move(width / 2, height / 2);
    for (let attempt = 0; attempt < 8 && !await page.evaluate(() => previewApp.getButtons().some(button => button.id === 'guide-credits')); attempt++) {
      await page.mouse.wheel(0, 400); await frame(page);
    }
    await tapMini(page, 'guide-credits');
    await capture(page, `mini-${language}-${width}-thanks`);
    const preserved = await page.evaluate(() => {
      const capture = previewApp.session.capture({ checkpoint: true });
      delete capture.session.savedAt;
      return JSON.stringify(capture) === window.uiRuleState;
    });
    assert(preserved);
    const matchFlow = await verifyMiniMatchFlow(page, `mini-${language}-${width}`);
    assert.deepEqual(errors, []);
    report.cases.push({ platform: 'mini', width, height, language, initializedMs, ...metrics, ruleStatePreserved: preserved, matchFlow, errors });
    await page.evaluate(() => previewApp.dispose());
    await context.close();
  }
  report.changedSinceStart = [];
  for (const [file, expected] of Object.entries(sourceHashes)) {
    if (createHash('sha256').update(await fs.readFile(path.join(source, file))).digest('hex') !== expected) report.changedSinceStart.push(file);
  }
  assert.deepEqual(report.changedSinceStart, [], 'Source inputs must remain stable throughout final browser acceptance');
  report.status = 'PASS_ISOLATED_BROWSER';
} catch (error) {
  report.status = 'FAIL'; report.error = error.stack; throw error;
} finally {
  await fs.writeFile(path.join(output, 'receipt.json'), `${JSON.stringify(report, null, 2)}\n`);
  await browser.close(); await new Promise(resolve => server.close(resolve));
  console.log(JSON.stringify({ status: report.status, cases: report.cases.length, screenshots: report.screenshots.length, output }));
}
