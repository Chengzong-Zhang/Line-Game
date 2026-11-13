import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../wechat/minigame/node_modules/playwright-core/index.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const webRoot = path.join(repo, 'web/web前端');
const output = path.resolve(process.argv[2] || path.join(repo, 'working/tmp/topology-reading-20261113/reader-lifecycle'));
const vue = await fs.readFile(process.env.LIFELINE_TEST_VUE_BROWSER
  || path.join(repo, 'working/tmp/player-feedback-20261112/vue-test-deps/node_modules/vue/dist/vue.global.prod.js'));
const contentTypes = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.md': 'text/plain', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(webRoot, `.${pathname === '/' ? '/index.html' : pathname}`);
    assert(file.startsWith(`${webRoot}${path.sep}`));
    response.setHeader('Content-Type', contentTypes[path.extname(file)] || 'application/octet-stream');
    response.setHeader('Cache-Control', 'no-store');
    response.end(await fs.readFile(file));
  } catch { response.writeHead(404).end('Unavailable in isolated lifecycle test'); }
});
await fs.mkdir(output, { recursive: true });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.LIFELINE_TEST_BROWSER_EXECUTABLE
  || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const report = { startedAt: new Date().toISOString(), environment: 'Isolated headless Chromium and the Web production entry',
  scope: 'Reader route, subedition, language, topology direct link and same-article contents lifecycle', cases: [],
  limitations: ['External CDN requests blocked; local Vue supplied and MathJax disabled', 'Real WeChat and device acceptance recorded separately'] };
const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const readerTop = page => page.locator('.guide-reader-layout').evaluate(element => element.scrollTop);
const atTop = async (page, label) => assert(await readerTop(page) <= 1, `${label} must start at the top`);
async function open(page, key) {
  await page.evaluate(key => document.querySelector('#app')._vnode.component.proxy.handleOpenGuideEntry(key), key);
  await page.waitForSelector('.guide-reader-layout');
  await frames(page);
}
async function lastChapter(page) {
  if (page.viewportSize().width >= 981) {
    const last = page.locator('.guide-chapter-sidebar button').last();
    const title = await last.innerText();
    await last.click();
    await frames(page);
    assert.equal(await page.locator('.guide-chapter-sidebar button[aria-current="location"]').count(), 1);
    assert.equal(await page.locator('.guide-chapter-sidebar button[aria-current="location"]').innerText(), title);
    assert(await readerTop(page) > 200, 'a real sidebar chapter jump must leave the top');
    return;
  }
  const contents = page.locator('.guide-chapter-contents');
  if (!(await contents.evaluate(element => element.open))) await page.locator('.guide-header-action').click();
  await page.locator('.guide-chapter-nav button').last().click();
  await frames(page);
  assert(await readerTop(page) > 200, 'a real chapter jump must leave the top');
}
try {
  for (const language of ['zh', 'en']) for (const width of [320, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: width === 320 ? 568 : 900 } });
    try {
      await context.route('**/*', route => route.request().url().includes('/vue@3/dist/vue.global.prod.js')
        ? route.fulfill({ body: vue, contentType: 'text/javascript' })
        : route.request().url().startsWith(origin) ? route.continue() : route.abort());
      await context.addInitScript(language => localStorage.setItem('triaxis-language', language), language);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy);
      await page.evaluate(async () => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        if (vm.tutorialActive) await vm.finishTutorial();
        const { serializeRuleState } = await import('./ReplayCodec.js');
        window.readerLifecycleInitialState = JSON.stringify(serializeRuleState(vm.controller.engine));
      });
      await open(page, 'rules-math');
      await lastChapter(page);
      await open(page, 'thanks');
      await atTop(page, 'Switching from the last mathematics chapter to credits');
      const founder = await page.locator('.guide-block-meta-label').first().innerText();
      assert.equal(founder, language === 'zh' ? '创始人' : 'Founder');
      await open(page, 'rules-math');
      await atTop(page, 'Opening another article');
      assert.equal(await page.locator('.guide-chapter-contents').evaluate(element => element.open), false);
      await lastChapter(page);
      if (width < 981) {
        if (await page.locator('.guide-chapter-contents').evaluate(element => element.open)) await page.locator('.guide-header-action').click();
        const beforeContents = await readerTop(page);
        await page.locator('.guide-header-action').click();
        await page.locator('.guide-header-action').click();
        await frames(page);
        assert(Math.abs(await readerTop(page) - beforeContents) <= 1, 'opening and cancelling contents restores the same article offset');
      }
      await page.locator('.guide-sub-tab').first().click();
      await frames(page);
      await atTop(page, 'Changing the rule edition');
      assert.equal(await page.locator('.guide-chapter-contents').evaluate(element => element.open), false);
      await page.locator('.guide-reader-layout').evaluate(element => { element.scrollTop = 500; });
      if (width < 981) await page.locator('.guide-header-action').click();
      await page.evaluate(language => { document.querySelector('#app')._vnode.component.proxy.language = language === 'zh' ? 'en' : 'zh'; }, language);
      await frames(page);
      await atTop(page, 'Changing language');
      assert.equal(await page.locator('.guide-chapter-contents').evaluate(element => element.open), false);
      await open(page, 'topology');
      report.topologyDiagnostic = await page.evaluate(() => ({
        scrollTop: document.querySelector('.guide-reader-layout').scrollTop,
        anchorPresent: Boolean(document.getElementById('rulesMath-topology')),
        activeEdition: document.querySelector('.guide-sub-tab.is-active')?.innerText,
        language: document.documentElement.lang,
        activeEntry: document.querySelector('#app')._vnode.component.proxy.activeGuideEntry?.key,
        headings: [...document.querySelectorAll('.guide-reader h4')].map(heading => ({ id: heading.id, title: heading.textContent })),
      }));
      assert(await readerTop(page) > 200, 'explicit topology route preserves its historical direct anchor');
      const anchorVisible = await page.locator('#rulesMath-topology').evaluate(element => {
        const reader = element.closest('.guide-reader-layout').getBoundingClientRect();
        const rect = element.getBoundingClientRect();
        return rect.top >= reader.top - 2 && rect.top < reader.bottom;
      });
      assert(anchorVisible, 'the topology chapter heading must be visible');
      await open(page, 'rules-math');
      await atTop(page, 'Ordinary article route after topology direct link');
      await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleCloseGuideEntry());
      await frames(page);
      const statePreserved = await page.evaluate(async () => {
        const { serializeRuleState } = await import('./ReplayCodec.js');
        return window.readerLifecycleInitialState === JSON.stringify(serializeRuleState(document.querySelector('#app')._vnode.component.proxy.controller.engine));
      });
      assert(statePreserved);
      assert.deepEqual(errors, []);
      report.cases.push({ language, width, creditsStartAtFounder: true, routeReset: true, editionReset: true, languageReset: true,
        cancelledContentsRestoresOffset: width < 981 ? true : 'Desktop uses persistent sidebar', topologyAnchorVisible: true,
        desktopSidebar: width >= 981, gameStatePreserved: true, errors });
    } finally { await context.close(); }
  }
  report.status = 'PASS_READER_LIFECYCLE_REAL_BROWSER';
} catch (error) {
  report.status = 'FAIL_READER_LIFECYCLE_REAL_BROWSER';
  report.error = error.message;
  process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  await browser.close();
  await new Promise(resolve => server.close(resolve));
  await fs.writeFile(path.join(output, 'result.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ status: report.status, cases: report.cases.length, error: report.error, output }));
}
