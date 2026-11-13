import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../wechat/minigame/node_modules/playwright-core/index.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = path.resolve(process.argv[2] || path.join(repo, 'working/tmp/topology-reading-20261113/browser'));
const browserPath = process.env.LIFELINE_TEST_BROWSER_EXECUTABLE
  || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const vuePath = process.env.LIFELINE_TEST_VUE_BROWSER
  || path.join(repo, 'working/tmp/player-feedback-20261112/vue-test-deps/node_modules/vue/dist/vue.global.prod.js');
const vue = await fs.readFile(vuePath);
await fs.mkdir(output, { recursive: true });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const report = {
  startedAt: new Date().toISOString(),
  environment: 'Isolated headless Chromium. Web production entry and bundled Mini preview App with browser platform bridge.',
  scope: 'Reading navigation, responsive layout, credit coverage, real Canvas wheel/drag input and game-state preservation.',
  limitations: ['WeChat host and physical devices are separate acceptance.', 'MathJax CDN is disabled in this isolated check. Formula rendering has separate guide tests.'],
  cases: [], screenshots: [],
};
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json',
  '.css': 'text/css', '.md': 'text/plain', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    if (pathname === '/preview/runtime.json') {
      response.setHeader('Content-Type', 'application/json');
      response.end('{"onlineFixture":false}');
      return;
    }
    const mini = pathname.startsWith('/preview/') || pathname.startsWith('/dist/');
    assert(mini || pathname.startsWith('/web/web前端/'));
    const base = path.join(repo, mini ? 'wechat/minigame' : 'web/web前端');
    const relative = mini ? pathname.slice(1) : pathname.slice('/web/web前端/'.length);
    let file = path.resolve(base, relative || 'index.html');
    assert(file.startsWith(`${base}${path.sep}`));
    if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
    response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    response.setHeader('Cache-Control', 'no-store');
    response.end(await fs.readFile(file));
  } catch {
    response.writeHead(404).end('Unavailable in isolated reading test');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function screenshot(page, name) {
  if (await page.locator('.guide-overlay').count()) {
    await page.waitForFunction(() => {
      const element = document.querySelector('.guide-overlay');
      return element && getComputedStyle(element).opacity === '1' && !element.classList.contains('fade-enter-active');
    });
  }
  const filename = `${name}.png`;
  const bytes = await page.screenshot({ path: path.join(output, filename) });
  report.screenshots.push({ filename, bytes: bytes.length, sha256: hash(bytes) });
}
async function contextFor(width, height, language) {
  const context = await browser.newContext({ viewport: { width, height }, locale: language === 'zh' ? 'zh-CN' : 'en-US' });
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url.includes('/vue@3/dist/vue.global.prod.js')) return route.fulfill({ body: vue, contentType: 'text/javascript' });
    return url.startsWith(origin) ? route.continue() : route.abort();
  });
  await context.addInitScript(language => {
    localStorage.setItem('triaxis-language', language);
    localStorage.setItem('lifeline-wx-language', language);
    window.readingDrawText = [];
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    const fillRect = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (x, y, width, height) {
      if (x === 0 && y === 0 && width >= 300 && height >= 500) window.readingDrawText = [];
      return fillRect.apply(this, arguments);
    };
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      window.readingDrawText.push({ text: String(text), x, y, font: this.font, width: this.measureText(String(text)).width });
      return fillText.apply(this, arguments);
    };
  }, language);
  return context;
}
async function tapMini(page, id) {
  const button = await page.evaluate(id => window.previewApp.getButtons().find(button => button.id === id), id);
  assert(button && !button.disabled, `Missing active Mini button ${id}`);
  const bounds = await page.locator('canvas').boundingBox();
  const logical = await page.evaluate(() => ({ width: Number(new URLSearchParams(location.search).get('width')) || 390,
    height: Number(new URLSearchParams(location.search).get('height')) || 844 }));
  await page.mouse.click(bounds.x + (button.x + button.width / 2) * bounds.width / logical.width,
    bounds.y + (button.y + button.height / 2) * bounds.height / logical.height);
  await frames(page);
}
try {
  for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) {
    for (const language of ['zh', 'en']) {
      const context = await contextFor(width, height, language);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${origin}/web/web前端/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy);
      await page.evaluate(async () => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        if (vm.tutorialActive) await vm.finishTutorial();
        const { serializeRuleState } = await import('./ReplayCodec.js');
        window.readingStateBefore = JSON.stringify(serializeRuleState(vm.controller.engine));
        vm.handleOpenGuideEntry('rules-essential');
      });
      await page.waitForSelector('.guide-reader');
      const geometry = await page.evaluate(() => {
        const reader = document.querySelector('.guide-reader');
        const body = reader.querySelector('.guide-reader-body');
        const rect = reader.getBoundingClientRect();
        return { width: rect.width, left: rect.left, right: rect.right, height: rect.height,
          viewportWidth: innerWidth, viewportHeight: innerHeight, bodyFont: parseFloat(getComputedStyle(body).fontSize),
          text: body.innerText.length, pageOverflow: document.documentElement.scrollWidth > innerWidth + 1 };
      });
      assert(geometry.left >= -1 && geometry.right <= width + 1 && geometry.height <= height + 1);
      assert(!geometry.pageOverflow && geometry.text > 500 && geometry.bodyFont >= 15);
      await screenshot(page, `web-${language}-${width}-rules`);
      await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleOpenGuideEntry('rules-math'));
      await frames(page);
      await page.waitForSelector('#rulesMath-topology', { state: 'attached' });
      const chapters = page.locator(width >= 981 ? '.guide-chapter-sidebar button' : '.guide-chapter-nav button');
      assert.equal(await chapters.count(), 4);
      if (width < 981) await page.locator('.guide-chapter-contents summary').click();
      await chapters.last().click();
      assert(await page.locator('.guide-reader-layout').evaluate(element => element.scrollTop) > 0);
      await page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.handleOpenGuideEntry('thanks'));
      await frames(page);
      assert.equal(await page.locator('.guide-reader-layout').evaluate(element => element.scrollTop), 0,
        'A newly opened credits article starts at the first contributor');
      const creditText = (await page.locator('.guide-reader').innerText()).replace(/\s/g, '');
      const source = await fs.readFile(path.join(repo, `web/web前端/guide/Thanks${language === 'en' ? '.en' : ''}.md`), 'utf8');
      for (const line of source.trim().split(/\r?\n/).filter(Boolean)) {
        const parts = line.split(/[:：]/);
        assert(parts.every(part => creditText.includes(part.replace(/\s/g, ''))), `Missing Web credit ${parts[0]}`);
      }
      await screenshot(page, `web-${language}-${width}-credits`);
      const preserved = await page.evaluate(async () => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        vm.handleCloseGuideEntry();
        const { serializeRuleState } = await import('./ReplayCodec.js');
        return JSON.stringify(serializeRuleState(vm.controller.engine)) === window.readingStateBefore;
      });
      assert(preserved);
      assert.deepEqual(errors, []);
      report.cases.push({ platform: 'web', language, width, height, geometry, chapterJumps: 4, creditsComplete: true, ruleStatePreserved: preserved, errors });
      await context.close();
    }
  }
  for (const [width, height] of [[320, 568], [390, 844]]) {
    for (const language of ['zh', 'en']) {
      const context = await contextFor(width, height, language);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${origin}/preview/index.html?width=${width}&height=${height}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.previewApp?.session?.snapshot);
      const stateBefore = await page.evaluate(() => {
        const session = window.previewApp.session;
        const savedGame = session.capture({ checkpoint: true });
        delete savedGame.session.savedAt;
        return JSON.stringify({ savedGame, ruleSnapshot: session.snapshot });
      });
      await tapMini(page, 'cabin-guide');
      const canvas = await page.locator('canvas').boundingBox();
      await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height * 0.6);
      if (!(await page.evaluate(() => window.previewApp.getButtons().some(button => button.id === 'guide-credits')))) {
        await page.mouse.wheel(0, 500);
        await frames(page);
      }
      await tapMini(page, 'guide-credits');
      await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
      assert.equal(await page.evaluate(() => window.previewApp.getScene()), 'reader');
      assert(!(await page.evaluate(() => window.previewApp.getButtons().some(button => ['reader-prev', 'reader-next'].includes(button.id)))));
      await screenshot(page, `mini-${language}-${width}-credits`);
      const seenText = new Set();
      let reachedEnd = false;
      for (let attempt = 0; attempt < 80; attempt++) {
        const drawn = await page.evaluate(() => window.readingDrawText);
        for (const item of drawn) if (item.y >= 0 && item.y < height) seenText.add(item.text);
        if (drawn.some(item => item.text === '100%')) { reachedEnd = true; break; }
        await page.mouse.wheel(0, Math.round(height * 0.42));
        await frames(page);
      }
      assert(reachedEnd, `Mini credits must scroll to the end ${language}/${width}`);
      assert([...seenText].some(text => text.includes(language === 'zh' ? '内测用户' : 'Beta Testers')));
      assert([...seenText].some(text => text.includes('jhd')));
      await screenshot(page, `mini-${language}-${width}-credits-end`);
      await tapMini(page, 'reader-back');
      await tapMini(page, 'guide-rules-essential');
      await screenshot(page, `mini-${language}-${width}-rules`);
      await tapMini(page, 'reader-contents');
      const contents = await page.evaluate(() => window.previewApp.getButtons().filter(button => button.id.startsWith('reader-section-')));
      assert(contents.length > 0);
      await tapMini(page, contents[0].id);
      assert(await page.evaluate(() => window.previewApp.getButtons().some(button => button.id === 'reader-contents')));
      const stateAfter = await page.evaluate(() => {
        const session = window.previewApp.session;
        const savedGame = session.capture({ checkpoint: true });
        delete savedGame.session.savedAt;
        return JSON.stringify({ savedGame, ruleSnapshot: session.snapshot });
      });
      assert.equal(stateAfter, stateBefore);
      assert.deepEqual(errors, []);
      report.cases.push({ platform: 'mini-browser-bridge', language, width, height, creditsScrolledToEnd: true,
        visibleCreditTextRows: seenText.size, contentsJump: true, ruleStatePreserved: true, errors });
      await page.evaluate(() => window.previewApp.dispose());
      await context.close();
    }
  }
  report.status = 'PASS_ISOLATED_READING_BROWSER_ACCEPTANCE';
} catch (error) {
  report.status = 'FAIL_ISOLATED_READING_BROWSER_ACCEPTANCE';
  report.error = String(error.stack || error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(output, 'receipt.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ status: report.status, cases: report.cases.length, screenshots: report.screenshots.length, output,
    ...(report.error ? { error: report.error.slice(0, 1600) } : {}) }));
}
