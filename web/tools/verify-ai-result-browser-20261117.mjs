import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../wechat/minigame/node_modules/playwright-core/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FRONTEND = path.join(ROOT, 'web', 'web前端');
const args = parseArgs({ options: { output: { type: 'string' } } });
const OUTPUT = path.resolve(args.values.output ?? path.join(ROOT, 'working', 'docs', 'verification', 'ai-reliability-20261117', 'browser-result.json'));
const SCREENSHOTS = path.join(ROOT, 'working', 'tmp', 'ai-reliability-20261117', 'browser');
const BUDGET_MS = 88_000;
const startedAt = Date.now();
const deadline = startedAt + BUDGET_MS;
const report = {
  task: 'ai-result-empty-vs-explicit-pass',
  status: 'RUNNING',
  serverScope: '127.0.0.1 static files from web/web前端 only',
  browserProfile: 'isolated headless context; no user profile or login data',
  workerControl: 'four controlled cases replace only ordinary AIWorker COMPUTE; two normal cases use native AIWorker or the product Hard route',
  longTaskInterpretation: 'bounded in-window observation only; count/max/total are not percentile claims',
  evidenceHashes: {},
  cases: [],
  realCases: [],
  expectedConsoleErrors: [],
  unexpectedConsoleErrors: [],
  pageErrors: [],
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

try {
  await fs.access(OUTPUT);
  throw new Error(`Refusing to overwrite existing browser receipt: ${OUTPUT}. Supply --output with a new path.`);
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

for (const name of [
  'web/web前端/OnlineApp.js', 'web/web前端/AIWorker.js', 'web/web前端/LocalAIWorkerFactory.js',
  'web/web前端/MultiplayerHardWorkerEntry.js', 'web/web前端/MultiplayerHardWorkerRuntime.js',
  'web/web前端/MultiplayerHardRuntime.js', 'web/web前端/MultiplayerRuntime.js',
  'web/web前端/frozen-workers/web-topology-fix-20261030-r2/MultiplayerHardAIWorker.bundle.mjs',
]) {
  report.evidenceHashes[name] = sha256(await fs.readFile(path.join(ROOT, name)));
}
report.evidenceHashes['web/tools/verify-ai-result-browser-20261117.mjs'] = sha256(await fs.readFile(fileURLToPath(import.meta.url)));

const mime = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'], ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'], ['.ico', 'image/x-icon'], ['.woff2', 'font/woff2'],
]);

function staticServer() {
  const root = path.resolve(FRONTEND);
  return http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
      if (pathname === '/favicon.ico') {
        res.writeHead(204).end();
        return;
      }
      const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const target = path.resolve(root, relative);
      if (target !== root && !target.startsWith(root + path.sep)) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      const body = await fs.readFile(target);
      res.writeHead(200, {
        'content-type': mime.get(path.extname(target).toLowerCase()) ?? 'application/octet-stream',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(body);
    } catch (_) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
    }
  });
}

function bounded(promise, label, maxMs = 20_000) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) return Promise.reject(new Error(`Browser verification exceeded ${BUDGET_MS} ms before ${label}`));
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out after ${Math.min(remaining, maxMs)} ms: ${label}`)), Math.min(remaining, maxMs)); }),
  ]).finally(() => clearTimeout(timer));
}

async function appState(page) {
  return page.evaluate(async () => {
    const vm = document.querySelector('#app')?._vnode?.component?.proxy;
    const engine = vm?.controller?.engine;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('lifeline-local-game-session-v1') ?? 'null'); } catch (_) { /* captured as absent */ }
    const boardBytes = new TextEncoder().encode(JSON.stringify(engine ? [...engine.grid.entries()] : null));
    const digest = await crypto.subtle.digest('SHA-256', boardBytes);
    const boardSha256 = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const historyBytes = new TextEncoder().encode(JSON.stringify([...(engine?.historyHashes ?? [])].sort()));
    const historyDigest = await crypto.subtle.digest('SHA-256', historyBytes);
    const historySha256 = [...new Uint8Array(historyDigest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return {
      started: vm?.localMatchStarted,
      paused: vm?.aiDuelPaused,
      currentPlayer: engine?.currentPlayer,
      turnCount: engine?.turnCount,
      consecutiveSkips: engine?.consecutiveSkips,
      gameOver: engine?.gameOver,
      positionRevision: engine?.positionRevision,
      historySize: engine?.historyHashes?.size,
      historySha256,
      boardSha256,
      actionCount: vm?.localGameActions?.length,
      legalMoveCount: engine?.getLegalMoves?.(engine.currentPlayer)?.length,
      rulesVersion: engine?.rulesVersion,
      notice: vm?.localGameResumeNotice,
      savedSession: Boolean(saved),
      savedMatchPaused: saved?.match?.paused ?? null,
      savedActionCount: saved?.actions?.length ?? null,
    };
  });
}

async function runCase(browser, baseUrl, width, mode) {
  const height = width === 390 ? 844 : 900;
  const context = await bounded(browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1,
    locale: 'en-US', colorScheme: 'light',
  }), `create ${width}px context`);
  const page = await context.newPage();
  const consoleErrors = [], pageErrors = [], failedRequests = [];
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('requestfailed', request => failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
  await context.addInitScript(({ controlled }) => {
    // This is a fresh, isolated context. Do not read or import any browser profile.
    localStorage.setItem('triaxis-language', 'en');
    window.__aiResultBrowserRequests = [];
    window.__aiWorkerObservations = [];
    window.__aiLongTasks = [];
    window.__releaseAiResult = null;
    try {
      new PerformanceObserver(list => window.__aiLongTasks.push(...list.getEntries().map(entry => ({
        startTime: entry.startTime, duration: entry.duration,
      })))).observe({ type: 'longtask', buffered: true });
    } catch (_) { /* Browser may not implement longtask entries. */ }
    const NativeWorker = window.Worker;
    const isAIWorker = url => new URL(url, location.href).pathname.endsWith('/AIWorker.js');
    class ObservedWorker extends NativeWorker {
      constructor(url, options) {
        super(url, options);
        this.__aiProbe = isAIWorker(url) ? { url: new URL(url, location.href).href, request: null } : null;
        if (this.__aiProbe) {
          window.__aiWorkerObservations.push(this.__aiProbe);
          this.addEventListener('message', event => {
            if (!this.__aiProbe.request) return;
            const message = event.data;
            if (message?.requestId !== this.__aiProbe.request.requestId) return;
            this.__aiProbe.request.events.push({ type: message.type, at: performance.now(),
              fallbackReason: message.searchInfo?.fallbackReason ?? message.searchStats?.fallbackReason ?? null,
              partial: Boolean(message.searchInfo?.partial || message.searchStats?.partial),
              modelId: message.modelInfo?.id ?? null, moveCount: message.moves?.length ?? null,
              firstMove: message.moves?.[0] ? { type: message.moves[0].type ?? 'move', point: message.moves[0].point ?? null } : null });
          });
        }
      }
      postMessage(data, transfer) {
        if (this.__aiProbe && data?.type === 'COMPUTE') {
          const request = { requestId: data.requestId, strategy: data.strategy, modelId: data.modelId,
            at: performance.now(), events: [] };
          this.__aiProbe.request = request;
        }
        if (transfer === undefined) return super.postMessage(data);
        return super.postMessage(data, transfer);
      }
    }
    class ControlledAIWorker {
      constructor(url) {
        this.onmessage = null;
        this.onerror = null;
        this._listeners = new Map();
        this._terminated = false;
      }
      addEventListener(type, listener) {
        if (!this._listeners.has(type)) this._listeners.set(type, new Set());
        this._listeners.get(type).add(listener);
      }
      removeEventListener(type, listener) { this._listeners.get(type)?.delete(listener); }
      terminate() { this._terminated = true; }
      postMessage(data) {
        if (this._terminated || data?.type !== 'COMPUTE') return;
        window.__aiResultBrowserRequests.push({ worker: this, data });
        window.__releaseAiResult = kind => {
          const current = window.__aiResultBrowserRequests.at(-1);
          if (!current || current.worker !== this || this._terminated) throw new Error('No matching intercepted AI request');
          const request = current.data, state = request.serializedState;
          const common = {
            requestId: request.requestId,
            strategy: request.strategy,
            positionRevision: state.positionRevision ?? 0,
            rulesVersion: state.rulesVersion,
            protectionRule: state.protectionRule ?? 'symmetric-v1',
            currentPlayer: state.currentPlayer,
            rootStateIdentity: state.rootStateIdentity ?? null,
            ...(request.modelId ? { modelInfo: { id: request.modelId } } : {}),
          };
          if (request.strategy === 'multiplayer') this.onmessage?.({ data: { type: 'READY', ...common } });
          this.onmessage?.({ data: {
            type: 'RESULT', ...common,
            moves: kind === 'explicit-pass' ? [{ type: 'pass', point: null, score: 0 }] : [],
          } });
        };
      }
    }
    window.Worker = class AppWorker {
      constructor(url, options) {
        if (controlled && isAIWorker(url)) return new ControlledAIWorker(url);
        return new ObservedWorker(url, options);
      }
    };
  }, { controlled: true });
  try {
    await bounded(page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 18_000 }), `load ${width}px page`);
    await bounded(page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy?.controller?.engine, null, { timeout: 18_000 }), 'Vue application mount');
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      if (vm.tutorialActive) await vm.finishTutorial();
    });
    await page.evaluate(() => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      vm.selectedPlayerCount = 2;
      vm.handleGridSizeChange(5);
      vm.updateLocalPlayer({ color: 'BLACK', patch: { choice: 'minimax', depth: 2 } });
    });
    await bounded(page.waitForFunction(() => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      return vm.selectedPlayerCount === 2 && vm.selectedLocalPlayers?.BLACK?.choice === 'minimax'
        && vm.selectedLocalPlayers.BLACK.depth === 2 && vm.selectedGridSize === 5;
    }, null, { timeout: 8_000 }), 'select 2-player Minimax depth 2');
    const started = await bounded(page.evaluate(() => document.querySelector('#app')._vnode.component.proxy.startLocalMatch()), 'start controlled local match', 12_000);
    assert.equal(started, true, 'normal local match setup must start');
    await bounded(page.waitForFunction(() => window.__aiResultBrowserRequests.length > 0, null, { timeout: 15_000 }), 'normal scheduler COMPUTE request');

    const before = await appState(page);
    const requestSummary = await page.evaluate(() => {
      const data = window.__aiResultBrowserRequests.at(-1)?.data;
      return data ? { strategy: data.strategy, modelId: data.modelId, requestId: data.requestId, depth: data.depth,
        positionRevision: data.serializedState.positionRevision, rulesVersion: data.serializedState.rulesVersion,
        currentPlayer: data.serializedState.currentPlayer, rootStateIdentity: data.serializedState.rootStateIdentity ?? null } : null;
    });
    assert.equal(requestSummary?.strategy, 'minimax', 'must exercise the actual two-player Minimax local-app route');
    assert.equal(requestSummary?.depth, 2);
    assert.equal(before.currentPlayer, 'BLACK');
    assert.ok(before.legalMoveCount > 0, 'initial position must have legal placements, so PASS is voluntary');
    assert.ok(before.savedSession, 'starting the match must have persisted a local session');

    const passExpected = mode === 'explicit-pass' ? await page.evaluate(async () => {
      const engine = document.querySelector('#app')._vnode.component.proxy.controller.engine;
      const [{ GameEngine }, { saveState, restoreState }] = await Promise.all([
        import('./GameEngine.js?v=20261029-unified-r1'), import('./AIEngine.js?v=20261029-unified-r1'),
      ]);
      const isolated = new GameEngine({ gridSize: engine.gridSize, playerCount: engine.playerCount,
        boardShape: engine.boardShape, startPlayer: engine.startPlayer,
        ...(engine.explicitTurnOrder ? { turnOrder: [...engine.turnOrder] } : {}),
        initialPositions: engine.initialPositions, initialRoots: engine.initialRoots,
        rootMode: engine.rootMode, rootRulesVersion: engine.rootRulesVersion,
        rulesVersion: engine.rulesVersion, protectionRule: engine.protectionRule,
        deferTerritoryUpdates: true });
      restoreState(isolated, saveState(engine));
      const result = isolated.skipTurn();
      if (!result.success) throw new Error(`Isolated PASS reference failed: ${result.reason}`);
      const hash = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256',
        new TextEncoder().encode(JSON.stringify(value))))].map(byte => byte.toString(16).padStart(2, '0')).join('');
      return { currentPlayer: isolated.currentPlayer, consecutiveSkips: isolated.consecutiveSkips,
        gameOver: isolated.gameOver, positionRevision: isolated.positionRevision, turnCount: isolated.turnCount,
        historySize: isolated.historyHashes.size, historySha256: await hash([...isolated.historyHashes].sort()),
        boardSha256: await hash([...isolated.grid.entries()]) };
    }) : null;

    const screenshotName = `ai-result-${width}-${mode}.png`;
    await page.evaluate(modeName => window.__releaseAiResult(modeName), mode);
    let after;
    if (mode === 'empty-result') {
      await bounded(page.waitForFunction(() => document.querySelector('#app')._vnode.component.proxy.aiDuelPaused === true), 'empty-result pause handling');
      after = await appState(page);
      assert.equal(after.currentPlayer, before.currentPlayer, 'empty result must not advance the actor');
      assert.equal(after.turnCount, before.turnCount, 'empty result must not increment turn count');
      assert.equal(after.positionRevision, before.positionRevision, 'empty result must not change the position');
      assert.equal(after.historySize, before.historySize, 'empty result must not mutate history');
      assert.equal(after.boardSha256, before.boardSha256, 'empty result must not mutate board occupancy');
      assert.equal(after.actionCount, before.actionCount, 'empty result must not append a game action');
      assert.equal(after.paused, true, 'AI should pause on invalid empty multiplayer output');
      assert.equal(after.savedSession, true, 'the match should remain saved after AI failure');
      assert.equal(after.savedMatchPaused, true, 'the persisted match must retain the paused AI state');
      assert.equal(after.savedActionCount, before.actionCount, 'the saved match must not append an action');
      assert.match(after.notice ?? '', /AI stopped|AI.*停止/i, 'user-visible failure feedback should be present');
      await bounded(page.waitForFunction(() => document.body.innerText.includes('AI stopped'), null, { timeout: 4_000 }), 'visible AI failure notice');
    } else {
      await bounded(page.waitForFunction(initialCount => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        return vm.localGameActions.length > initialCount || vm.aiDuelPaused;
      }, before.actionCount ?? 0, { timeout: 5_000 }), 'explicit PASS application');
      after = await appState(page);
      assert.equal(after.paused, false, 'an explicit PASS is an ordinary AI action');
      assert.ok(after.positionRevision > before.positionRevision);
      assert.ok(after.consecutiveSkips > before.consecutiveSkips || after.gameOver,
        'PASS should advance skip state or reach its normal terminal boundary');
      assert.ok(after.actionCount > before.actionCount, 'PASS should be recorded as a local action');
      assert.equal(after.boardSha256, before.boardSha256, 'PASS must not place a node');
      for (const field of ['currentPlayer', 'consecutiveSkips', 'gameOver', 'positionRevision', 'turnCount',
        'historySize', 'historySha256', 'boardSha256']) {
        assert.equal(after[field], passExpected[field], `App PASS state must match isolated GameEngine reference: ${field}`);
      }
    }
    await fs.mkdir(SCREENSHOTS, { recursive: true });
    const screenshot = await page.screenshot({ path: path.join(SCREENSHOTS, screenshotName), fullPage: true });
    const expected = mode === 'empty-result'
      ? consoleErrors.filter(message => message.includes('AI result could not be applied.'))
      : [];
    const unexpected = consoleErrors.filter(message => !message.includes('AI result could not be applied.'));
    if (mode === 'empty-result') assert.equal(expected.length, 1, 'record the one expected App error for empty AI output');
    assert.deepEqual(unexpected, [], 'unexpected browser console errors');
    assert.deepEqual(pageErrors, [], 'unexpected page errors');
    report.expectedConsoleErrors.push(...expected.map(message => ({ width, mode, message })));
    report.unexpectedConsoleErrors.push(...unexpected.map(message => ({ width, mode, message })));
    report.pageErrors.push(...pageErrors.map(message => ({ width, mode, message })));
    report.cases.push({ width, height, mode, requestSummary, before, after,
      ...(passExpected ? { isolatedPassReference: passExpected } : {}),
      screenshot: path.relative(ROOT, path.join(SCREENSHOTS, screenshotName)).replaceAll('\\', '/'),
      screenshotBytes: screenshot.length,
      expectedConsoleErrors: expected, unexpectedConsoleErrors: unexpected, pageErrors, failedRequests });
  } finally {
    await context.close();
  }
}

async function runRealCase(browser, baseUrl, { name, width, playerCount, choice, depth = null }) {
  const height = width === 390 ? 844 : 900;
  const context = await bounded(browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'en-US' }), `create ${name} context`);
  const page = await context.newPage();
  const consoleErrors = [], pageErrors = [], failedRequests = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('requestfailed', request => failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
  await context.addInitScript(() => {
    localStorage.setItem('triaxis-language', 'en');
    window.__aiWorkerObservations = [];
    window.__aiLongTasks = [];
    try {
      new PerformanceObserver(list => window.__aiLongTasks.push(...list.getEntries().map(entry => ({
        startTime: entry.startTime, duration: entry.duration,
      })))).observe({ type: 'longtask', buffered: true });
    } catch (_) { /* PerformanceObserver longtask may be unavailable. */ }
    const NativeWorker = window.Worker;
    window.Worker = class ObservedNativeWorker extends NativeWorker {
      constructor(url, options) {
        super(url, options);
        const resolved = new URL(url, location.href);
        this.__probe = ['/AIWorker.js', '/MultiplayerHardWorkerEntry.js', '/MultiplayerHardAIWorker.bundle.mjs']
          .some(suffix => resolved.pathname.endsWith(suffix))
          ? { url: resolved.href, request: null } : null;
        if (this.__probe) {
          window.__aiWorkerObservations.push(this.__probe);
          this.addEventListener('message', event => {
            const request = this.__probe?.request, message = event.data;
            if (!request || message?.requestId !== request.requestId) return;
            request.events.push({ type: message.type, at: performance.now(),
              fallbackReason: message.searchInfo?.fallbackReason ?? message.searchStats?.fallbackReason ?? null,
              partial: Boolean(message.searchInfo?.partial || message.searchStats?.partial),
              searchInfo: message.searchInfo ?? null, searchStats: message.searchStats ?? null,
              modelId: message.modelInfo?.id ?? null, moveCount: message.moves?.length ?? null,
              firstMove: message.moves?.[0] ? { type: message.moves[0].type ?? 'move', point: message.moves[0].point ?? null } : null });
          });
        }
      }
      postMessage(data, transfer) {
        if (this.__probe && data?.type === 'COMPUTE') {
          this.__probe.request = { requestId: data.requestId, strategy: data.strategy, modelId: data.modelId, depth: data.depth,
            aiPlayer: data.aiPlayer, topN: data.topN, enableProgress: data.enableProgress,
            playerCount: data.serializedState?.playerCount ?? null,
            explicitTurnOrder: data.serializedState?.turnOrder !== undefined,
            at: performance.now(), events: [] };
        }
        if (transfer === undefined) return super.postMessage(data);
        return super.postMessage(data, transfer);
      }
    };
  });
  try {
    await bounded(page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 18_000 }), `load ${name} page`);
    await bounded(page.waitForFunction(() => document.querySelector('#app')?._vnode?.component?.proxy?.controller?.engine, null, { timeout: 18_000 }), `${name} Vue mount`);
    await page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      if (vm.tutorialActive) await vm.finishTutorial();
    });
    await page.evaluate(({ choice: selectedChoice, depth: selectedDepth }) => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      vm.selectedPlayerCount = selectedChoice === 'minimax' ? 2 : 3;
      vm.handleGridSizeChange(5);
      vm.updateLocalPlayer({ color: 'BLACK', patch: selectedChoice === 'minimax'
        ? { choice: selectedChoice, depth: selectedDepth } : { choice: selectedChoice } });
    }, { choice, depth });
    await bounded(page.waitForFunction(({ playerCount: count, choice: selectedChoice, depth: selectedDepth }) => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      return vm.selectedPlayerCount === count && vm.selectedLocalPlayers?.BLACK?.choice === selectedChoice
        && vm.selectedGridSize === 5 && (selectedDepth == null || vm.selectedLocalPlayers.BLACK.depth === selectedDepth);
    }, { playerCount, choice, depth }, { timeout: 8_000 }), `${name} selected AI setup`);
    const before = await appState(page);
    const start = await bounded(page.evaluate(async () => {
      const vm = document.querySelector('#app')._vnode.component.proxy;
      window.__aiMatchStartAt = performance.now();
      return { ok: await vm.startLocalMatch(), at: window.__aiMatchStartAt };
    }), `start ${name} match`, 12_000);
    assert.equal(start.ok, true, `${name} normal match must start`);
    await bounded(page.waitForFunction(() => window.__aiWorkerObservations.some(worker => worker.request?.topN === 5
      && worker.request?.aiPlayer === 'BLACK' && worker.request?.enableProgress === true), null, { timeout: 15_000 }), `${name} normal App AI COMPUTE`);
    const worker = await page.evaluate(() => {
      const probe = window.__aiWorkerObservations.find(candidate => candidate.request?.topN === 5
        && candidate.request?.aiPlayer === 'BLACK' && candidate.request?.enableProgress === true);
      const vm = document.querySelector('#app')._vnode.component.proxy;
      const engine = vm.controller.engine;
      return probe ? { url: probe.url, request: probe.request, longTasks: window.__aiLongTasks,
        activeSeat: vm.activeLocalPlayers.BLACK,
        derivedProfile: { strategy: vm.activeLocalPlayers.BLACK.choice === 'minimax' ? 'minimax' : 'multiplayer',
          depth: vm.activeLocalPlayers.BLACK.depth, modelId: vm.activeLocalPlayers.BLACK.choice === 'ai-hard' ? 'multiplayer-hard-v1' : null },
        playerCount: engine.playerCount, boardShape: engine.boardShape, gridSize: engine.gridSize } : null;
    });
    assert.ok(worker, `${name} must create a native AI worker request`);
    assert.equal(worker.request.strategy, choice === 'minimax' ? 'minimax' : 'multiplayer');
    if (choice === 'ai-hard') {
      assert.equal(worker.request.modelId, 'multiplayer-hard-v1', 'native 3-player hard must retain its product model identity');
      assert.equal(worker.derivedProfile.modelId, 'multiplayer-hard-v1');
      assert.equal(worker.playerCount, 3);
      assert.equal(worker.gridSize, 5);
      assert.match(worker.url, /MultiplayerHardAIWorker\.bundle\.mjs|MultiplayerHardWorkerEntry\.js/,
        'record the actual native hard bundle or source Worker URL; generic AIWorker Minimax is not this test');
    } else {
      assert.equal(worker.derivedProfile.strategy, 'minimax');
      assert.equal(worker.derivedProfile.depth, 2, 'selected product Minimax profile must remain depth 2');
      assert.equal(worker.request.depth, 2, 'two-player product Minimax request must retain depth 2');
      assert.equal(worker.playerCount, 2);
      assert.equal(worker.gridSize, 5);
      assert.match(worker.url, /\/AIWorker\.js\?/, 'two-player Minimax must use the ordinary AIWorker route');
    }

    let waitOutcome = 'completed';
    try {
      await bounded(page.waitForFunction(initialCount => {
        const vm = document.querySelector('#app')._vnode.component.proxy;
        return vm.localGameActions.length > initialCount || vm.aiDuelPaused || vm.controller.engine.gameOver;
      }, before.actionCount ?? 0, { timeout: 13_000 }), `${name} result or app watchdog`);
    } catch (error) {
      if (String(error?.message).startsWith('Timed out after')) waitOutcome = 'bounded-observation-timeout';
      else throw error;
    }
    const after = await appState(page);
    const finalTrace = await page.evaluate(() => {
      const probe = window.__aiWorkerObservations.find(candidate => candidate.request?.topN === 5
        && candidate.request?.aiPlayer === 'BLACK' && candidate.request?.enableProgress === true);
      const vm = document.querySelector('#app')._vnode.component.proxy;
      return { workerUrl: probe?.url ?? null, request: probe?.request ?? null,
        matchStartedAt: window.__aiMatchStartAt,
        actionAppliedAt: performance.now(), lastAction: vm.localGameActions.at(-1) ?? null,
        longTasks: window.__aiLongTasks };
    });
    const request = finalTrace.request;
    const events = request?.events ?? [];
    const eventTime = type => {
      const event = events.find(entry => entry.type === type);
      return event ? { fromComputeMs: Math.round((event.at - request.at) * 100) / 100,
        fromMatchStartMs: Math.round((event.at - finalTrace.matchStartedAt) * 100) / 100,
        fallbackReason: event.fallbackReason, partial: event.partial,
        modelId: event.modelId, moveCount: event.moveCount, firstMove: event.firstMove } : null;
    };
    const actionAccepted = (after.actionCount ?? 0) > (before.actionCount ?? 0);
    const resultEvent = events.find(entry => entry.type === 'RESULT') ?? null;
    const resultSearchInfo = resultEvent?.searchInfo ?? null;
    const resultSearchStats = resultEvent?.searchStats ?? null;
    const resultFallbackReason = resultSearchInfo?.fallbackReason ?? resultSearchStats?.fallbackReason ?? null;
    const resultFallbackFlag = resultSearchInfo?.fallback === true || resultSearchStats?.fallback === true
      || resultSearchStats?.usedFallback === true
      || ['fallback', 'legal-fallback', 'verified-progress-fallback'].includes(resultSearchStats?.decisionSource)
      || Boolean(resultFallbackReason);
    const actuallyUsedFallback = actionAccepted && resultEvent ? resultFallbackFlag : null;
    const workerAssetPath = path.join(FRONTEND, decodeURIComponent(new URL(worker.url).pathname).replace(/^\/+/, ''));
    const workerAssetSha256 = sha256(await fs.readFile(workerAssetPath));
    const screenshotName = `ai-result-real-${width}-${name}.png`;
    const screenshotPath = path.join(SCREENSHOTS, screenshotName);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    const unexpectedConsoleErrors = consoleErrors;
    report.unexpectedConsoleErrors.push(...unexpectedConsoleErrors.map(message => ({ width, name, message })));
    report.pageErrors.push(...pageErrors.map(message => ({ width, name, message })));
    const caseResult = {
      name, width, height, playerCount, rulesVersion: after.rulesVersion,
      selectedStrategy: choice === 'minimax' ? 'minimax' : 'multiplayer-hard-v1',
      workerUrl: worker.url, workerAssetSha256,
      request: { strategy: request?.strategy, modelId: request?.modelId, depth: request?.depth,
        aiPlayer: request?.aiPlayer, topN: request?.topN, enableProgress: request?.enableProgress,
        playerCount: request?.playerCount, requestId: request?.requestId,
        explicitTurnOrder: request?.explicitTurnOrder,
        activeSeat: worker.activeSeat, derivedProfile: worker.derivedProfile,
        boardShape: worker.boardShape, gridSize: worker.gridSize },
      timingMs: {
        computeDispatchFromMatchStart: request ? Math.round((request.at - finalTrace.matchStartedAt) * 100) / 100 : null,
        ready: eventTime('READY'), firstProgress: eventTime('PROGRESS'), result: eventTime('RESULT'), error: eventTime('ERROR'),
        firstFeedback: eventTime('PROGRESS') ?? eventTime('READY'),
        firstFeedbackDefinition: 'first Worker PROGRESS, or READY when no progress event was emitted',
        actionAppliedFromMatchStart: Math.round((finalTrace.actionAppliedAt - finalTrace.matchStartedAt) * 100) / 100,
        resultToActionApplied: eventTime('RESULT')
          ? Math.round((finalTrace.actionAppliedAt - (request.at + eventTime('RESULT').fromComputeMs)) * 100) / 100 : null,
      },
      searchOutcome: { waitOutcome,
        progressAvailability: { count: events.filter(event => event.type === 'PROGRESS').length,
          fallbackReasons: [...new Set(events.filter(event => event.type === 'PROGRESS')
            .map(event => event.fallbackReason).filter(Boolean))] },
        executedResult: resultEvent ? { acceptedByApp: actionAccepted,
          partial: Boolean(resultSearchInfo?.partial || resultSearchStats?.partial),
          fallback: resultFallbackFlag, fallbackReason: resultFallbackReason,
          decisionSource: resultSearchStats?.decisionSource ?? null,
          searchInfo: resultSearchInfo, searchStats: resultSearchStats } : null,
        actuallyUsedFallback,
        fallbackKind: resultSearchStats?.fallbackKind ?? null,
        retainedCompletedBasePolicy: resultFallbackFlag && resultSearchStats?.fallbackKind === 'base-policy'
          && resultSearchStats?.fallbackSearch?.baselineComplete === true,
        timeoutGuardTriggered: waitOutcome === 'bounded-observation-timeout' || after.paused,
        watchdogOrPause: after.paused, legalActionAcceptedByApp: actionAccepted,
        lastAction: finalTrace.lastAction ? { type: finalTrace.lastAction.type, point: finalTrace.lastAction.point ?? null } : null },
      state: { before: { currentPlayer: before.currentPlayer, turnCount: before.turnCount, positionRevision: before.positionRevision, boardSha256: before.boardSha256 },
        after: { currentPlayer: after.currentPlayer, turnCount: after.turnCount, positionRevision: after.positionRevision, boardSha256: after.boardSha256, paused: after.paused } },
      longTasks: { count: finalTrace.longTasks.length,
        totalMs: Math.round(finalTrace.longTasks.reduce((sum, entry) => sum + entry.duration, 0) * 100) / 100,
        maxMs: finalTrace.longTasks.length ? Math.round(Math.max(...finalTrace.longTasks.map(entry => entry.duration)) * 100) / 100 : null,
        entries: finalTrace.longTasks.map(entry => ({ startTime: entry.startTime, duration: entry.duration })) },
      screenshot: path.relative(ROOT, screenshotPath).replaceAll('\\', '/'),
      consoleErrors, unexpectedConsoleErrors, pageErrors, failedRequests,
    };
    report.realCases.push(caseResult);
  } finally {
    await context.close();
  }
}

let server, browser;
try {
  await fs.mkdir(SCREENSHOTS, { recursive: true });
  server = staticServer();
  await bounded(new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  }), 'start internal frontend-only server', 5_000);
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/`;
  const executablePath = process.env.LIFELINE_TEST_BROWSER_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  browser = await bounded(chromium.launch({ executablePath, headless: true, args: ['--no-proxy-server'] }), 'launch isolated Chrome', 15_000);
  report.baseUrl = baseUrl;
  report.browser = await browser.version();
  report.executablePath = executablePath;
  for (const width of [1440, 390]) {
    await runCase(browser, baseUrl, width, 'empty-result');
    await runCase(browser, baseUrl, width, 'explicit-pass');
  }
  await runRealCase(browser, baseUrl, { name: 'two-player-g5-minimax-depth2', width: 1440, playerCount: 2, choice: 'minimax', depth: 2 });
  await runRealCase(browser, baseUrl, { name: 'three-player-g5-product-hard', width: 1440, playerCount: 3, choice: 'ai-hard' });
  const controlledOkay = report.cases.length === 4 && report.cases.every(item => item.pageErrors.length === 0
    && item.unexpectedConsoleErrors.length === 0);
  const minimaxOkay = report.realCases[0]?.searchOutcome.legalActionAcceptedByApp === true
    && report.realCases[0]?.consoleErrors.length === 0 && report.realCases[0]?.pageErrors.length === 0;
  const hardOkay = report.realCases[1]?.searchOutcome.legalActionAcceptedByApp === true
    && report.realCases[1]?.consoleErrors.length === 0 && report.realCases[1]?.pageErrors.length === 0;
  const hardOnlyBudgetStop = !hardOkay && (report.realCases[1]?.searchOutcome.watchdogOrPause
    || report.realCases[1]?.searchOutcome.waitOutcome === 'bounded-observation-timeout')
    && report.realCases[1]?.consoleErrors.length === 0 && report.realCases[1]?.pageErrors.length === 0;
  report.status = controlledOkay && minimaxOkay && hardOkay
    ? 'PASS_CONTROLLED_RESULTS_AND_TWO_REAL_AI_ACTIONS'
    : controlledOkay && minimaxOkay && hardOnlyBudgetStop
      ? 'PARTIAL_NATIVE_HARD_WATCHDOG_OR_TIME_BUDGET_NO_ACTION'
      : 'FAIL_BROWSER_AI_RESULT_ACCEPTANCE';
  if (!['PASS_CONTROLLED_RESULTS_AND_TWO_REAL_AI_ACTIONS', 'PARTIAL_NATIVE_HARD_WATCHDOG_OR_TIME_BUDGET_NO_ACTION'].includes(report.status)) {
    process.exitCode = 1;
  }
} catch (error) {
  report.status = 'FAIL';
  report.failure = { message: error?.stack ?? String(error), elapsedMs: Date.now() - startedAt };
  throw error;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server?.listening) await new Promise(resolve => server.close(() => resolve()));
  report.elapsedMs = Date.now() - startedAt;
  await fs.mkdir(path.dirname(OUTPUT), { recursive: true });
  await fs.writeFile(OUTPUT, JSON.stringify(report, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
}

console.log(JSON.stringify({ status: report.status, controlledCases: report.cases.length, realCases: report.realCases.length,
  elapsedMs: report.elapsedMs, output: OUTPUT }));
