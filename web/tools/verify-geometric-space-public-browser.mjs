import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { chromium } from '../../wechat/minigame/node_modules/playwright-core/index.mjs';

const { values } = parseArgs({ options: {
  manifest: { type: 'string' }, output: { type: 'string' }, 'base-url': { type: 'string', default: 'https://lifelinegame.cn/' },
} });
assert(values.manifest && values.output);
const manifest = JSON.parse(await fs.readFile(values.manifest, 'utf8'));
const output = path.resolve(values.output);
await fs.mkdir(output, { recursive: true });
const base = new URL(values['base-url']);
const browser = await chromium.launch({ executablePath: process.env.LIFELINE_TEST_BROWSER_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--no-proxy-server'] });
const report = { releaseId: manifest.release_id, assetVersion: manifest.asset_version, baseUrl: base.href,
  browser: await browser.version(), network: 'Actual public HTTPS and external CDNs, no request interception', cases: [], resources: [], externalResources: [] };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
let activePage = null;
let lastTarget = null;
const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function screenshot(page, name) {
  await frames(page);
  const bytes = await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: true });
  return { file: `${name}.png`, sha256: hash(bytes), bytes: bytes.length };
}
async function savedState(page) {
  return page.evaluate(async version => {
    const { serializeRuleState } = await import(`./ReplayCodec.js?v=${version}`);
    return JSON.stringify(serializeRuleState(document.querySelector('#app')._vnode.component.proxy.controller.engine));
  }, manifest.asset_version);
}
try {
  for (const [width, height, language] of [[1440, 900, 'zh'], [390, 844, 'zh'], [320, 568, 'en']]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: language === 'zh' ? 'zh-CN' : 'en-US', acceptDownloads: true });
    await context.addInitScript(language => {
      localStorage.setItem('triaxis-language', language);
      window.publicWorkerErrors = [];
      const OriginalWorker = window.Worker;
      window.Worker = class extends OriginalWorker {
        constructor(...args) {
          super(...args);
          this.addEventListener('error', event => window.publicWorkerErrors.push(event.message));
        }
      };
    }, language);
    const page = await context.newPage();
    activePage = page;
    const errors = [], failedRequests = [], pending = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => failedRequests.push({ url: request.url(), failure: request.failure()?.errorText }));
    page.on('response', response => {
      const url = new URL(response.url());
      if (url.origin !== base.origin) {
        report.externalResources.push({ url: url.href, status: response.status() });
        return;
      }
      const name = decodeURIComponent(url.pathname.slice(base.pathname.length)) || 'index.html';
      if (manifest.files[name]) pending.push((async () => {
        const bytes = await response.body();
        const observedBodySha256 = hash(bytes);
        // Chrome's text response API omits an initial UTF-8 BOM. Check that
        // exact text decoding transformation against the raw manifest.
        const utf8BomOmittedByChrome = observedBodySha256 !== manifest.files[name]
          && hash(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes])) === manifest.files[name];
        assert(observedBodySha256 === manifest.files[name] || utf8BomOmittedByChrome, `Actual browser resource hash ${url.href}`);
        report.resources.push({ viewport: width, file: name, url: url.href, sha256: manifest.files[name],
          observedBodySha256, utf8BomOmittedByChrome, bytes: bytes.length });
      })().catch(error => errors.push(error.message)));
    });
    await page.goto(base.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy?.controller?.engine, null, { timeout: 60000 });
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      if (vm.tutorialActive) await vm.finishTutorial();
    });
    await page.waitForSelector('.geometric-brand-shell');
    const screenshots = [await screenshot(page, `web-${width}-lobby`)];
    await page.locator('.header-settings').click();
    await page.locator('#decoration-level').selectOption('quiet');
    await page.locator('#motion-level').selectOption('reduced');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.utility-modal-display', { state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('header-settings')), true);
    await page.evaluate(async () => {
      if (!await document.querySelector('#app')._vnode.component.proxy.startLocalMatch()) throw new Error('Normal match did not start');
    });
    await frames(page);
    for (let index = 0; index < 2; index++) {
      const target = await page.evaluate(() => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        const point = vm.controller.engine.getLegalMoves()[0].point;
        const pixel = vm.controller.renderer.getPointPixelCoordinates(point);
        const rect = vm.controller.canvas.getBoundingClientRect();
        const layout = vm.controller.renderer.layout;
        return { x: rect.left + pixel.x * rect.width / layout.cssWidth,
          y: rect.top + pixel.y * rect.height / layout.cssHeight, count: vm.localGameActions.length };
      });
      lastTarget = target;
      await page.mouse.click(target.x, target.y);
      await page.waitForFunction(count => document.querySelector('#app')._vnode.component.proxy.localGameActions.length > count, target.count);
    }
    const before = await savedState(page);
    await page.evaluate(() => {
      if (!document.querySelector('#app')._vnode.component.proxy.retryLocalSave()) throw new Error('Save failed');
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy?.localGameActions.length === 2);
    assert.equal(await savedState(page), before);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.decoration), 'quiet');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), 'reduced');
    screenshots.push(await screenshot(page, `web-${width}-game`));
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      vm.handleOpenGuideEntry('topology');
    });
    await page.waitForSelector('#rulesMath-topology', { state: 'attached' });
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleCloseGuideEntry());
    assert.equal(await savedState(page), before);
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      await vm.handleSkip(); await vm.handleSkip();
    });
    await page.waitForSelector('.result-overlay');
    screenshots.push(await screenshot(page, `web-${width}-result`));
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleClosePrompt());
    const downloadPromise = page.waitForEvent('download');
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleExportReplay());
    const download = await downloadPromise;
    const replayFile = path.join(output, `web-${width}-replay.json`);
    await download.saveAs(replayFile);
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleStartReplay('current'));
    await page.waitForFunction(() => document.querySelector('#app')._vnode.component.proxy.replayMode);
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleSeekReplay(1));
    await page.waitForFunction(() => document.querySelector('#app')._vnode.component.proxy.replayCursor === 1);
    screenshots.push(await screenshot(page, `web-${width}-replay`));
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleExitReplay());
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      vm.handleBoardShapeChange('custom');
      vm.selectTopologyPreset('cylinder');
      if (!await vm.startLocalMatch()) throw new Error('Topology match did not start');
      if (vm.controller.engine.boardDefinition.topology.movementStrategy !== 'simple-rays-v6') throw new Error('V6 topology runtime missing');
      await vm.handleSkip(); await vm.handleSkip();
    });
    await page.waitForSelector('.result-overlay');
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleClosePrompt());
    const topologyDownload = page.waitForEvent('download');
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleExportReplay());
    const topologyFile = path.join(output, `web-${width}-topology-replay.json`);
    await (await topologyDownload).saveAs(topologyFile);
    await page.evaluate(async text => document.querySelector('#app')._vnode.component.proxy.handleImportReplay(text), await fs.readFile(topologyFile, 'utf8'));
    await page.waitForFunction(() => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      return !vm.replayBusy && vm.replaySource === 'imported' && !vm.replayError;
    });
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleStartReplay('imported'));
    await page.waitForFunction(() => document.querySelector('#app')._vnode.component.proxy.replayMode);
    screenshots.push(await screenshot(page, `web-${width}-topology-replay`));
    await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleExitReplay());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    assert.deepEqual(await page.evaluate(() => window.publicWorkerErrors), []);
    await Promise.all(pending);
    assert.deepEqual(errors, []);
    report.cases.push({ width, height, language, realCanvasMoves: 2, fullSavedStateRestored: true,
      preferencesRestored: true, focusReturn: true, guidePreservedState: true, passToResult: true,
      exportedReplaySeekAndExit: true, v6TopologyStartAndResult: true, topologyReplayWorkerImport: true,
      screenshots, pageErrors: errors, failedRequests });
    await context.close();
    activePage = null;
  }
  const names = new Set(report.resources.map(item => item.file));
  for (const name of ['index.html', 'main.js', 'styles.css', 'OnlineApp.js', 'PresentationTokens.js', 'BoardPresentation.js', 'WebPresentation.js', 'ReplayValidationWorker.js']) assert(names.has(name), `Browser did not load ${name}`);
  report.status = 'PASS_PUBLIC_REAL_BROWSER_UI_STATE_REPLAY_AND_RESOURCE_HASHES';
} catch (error) {
  report.failure = { message: error.message, lastTarget };
  if (activePage && !activePage.isClosed()) {
    await screenshot(activePage, 'failure');
    report.failure.state = await activePage.evaluate(target => {
      const vm = document.querySelector('#app')?._vnode?.component?.proxy;
      return { actions: vm?.localGameActions, started: vm?.localMatchStarted, roomStatus: vm?.roomStatus,
        turn: vm?.controller?.engine?.currentPlayer, players: vm?.activeLocalPlayers,
        deck: vm?.activeUtilityDeck, feedback: vm?.actionFeedback, text: document.body.innerText.slice(0, 2000),
        targetElement: target ? document.elementFromPoint(target.x, target.y)?.outerHTML.slice(0, 1000) : null };
    }, lastTarget);
  }
  throw error;
} finally {
  await browser.close();
  await fs.writeFile(path.join(output, 'receipt.json'), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify({ status: report.status, cases: report.cases.length, hashedResponses: report.resources.length }));
