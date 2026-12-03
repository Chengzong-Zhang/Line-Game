// Compare territory rendering against a Git revision in the same Chromium
// build. Optional arguments select a replay and legal continuations from it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../wechat/minigame/node_modules/playwright-core/index.mjs';
import '../web前端/TopologyGameEngine.js';
import GameEngine from '../web前端/GameEngine.js';
import { createProductSurfacePreset } from '../web前端/ProductSurfacePresets.js';
import { validateTopologyReplayDocument } from '../web前端/ReplayCodec.js';

const args = process.argv.slice(2);
const testSwitch = args.includes('--sparse-switch');
const [baseline = '75516ce', replayFile, ...continuations] = args.filter(arg => arg !== '--sparse-switch');
const root = fileURLToPath(new URL('../web前端/', import.meta.url));
const baselineDisplay = execFileSync('git', ['show', baseline + ':web/web前端/TerritoryDisplay.js'], { cwd: root });
const baselineFiles = new Map([['TerritoryDisplay.js', baselineDisplay]]);
for (const helper of ['DisplayContourFlood.js', 'DisplayFaceFlood.js']) {
  if (baselineDisplay.includes('./' + helper)) baselineFiles.set(helper, execFileSync('git',
    ['show', baseline + ':web/web前端/' + helper], { cwd: root }));
}
const snapshots = [];
if (replayFile) {
  let game;
  const result = await validateTopologyReplayDocument(JSON.parse(await readFile(replayFile, 'utf8')), {
    onValidatedState(engine) { game = engine; },
  });
  assert.ok(result.success, result.reason);
  for (const id of continuations) assert.equal(game.playMove(id).success, true, id);
  snapshots.push({ scenario: 'replay', snapshot: game.getSnapshot() });
}
for (const gridSize of [5, 15]) {
  const board = createProductSurfacePreset('torus', { gridSize });
  board.topology.movementStrategy = 'simple-rays-v6';
  const torus = new GameEngine({ boardDefinition: board, gridSize, playerCount: 2 });
  for (let i = 0; i <= 8; i++) {
    if ([0, 1, 2, 4, 8].includes(i)) snapshots.push({ scenario: 'torus-' + gridSize, snapshot: torus.getSnapshot() });
    const moves = torus.getLegalMoves();
    if (i === 8 || !moves.length) break;
    assert.ok(torus.playMove(moves[(i * 7 + 3) % moves.length].point).success);
  }
}

const html = `<!doctype html><style>*{margin:0}main{width:800px;height:640px;position:relative}</style>
<main><canvas id="board"></canvas></main><script type="module">
import './BoardView.js';
import Renderer from './Renderer.js';
const renderer = new Renderer(document.querySelector('#board'));
window.frame = (batch) => {
  const start = performance.now();
  for (let i = 0; i < batch; i++) renderer.render({...window.snapshot}, {force:true, _immediate:true});
  return (performance.now() - start) / batch;
};
window.pixelHashes = async () => Promise.all([...document.querySelectorAll('canvas')].map(async canvas => {
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join(',');
}));
</script>`;
// Only the benchmark uses this policy. Counting the existing per-seat node
// totals and choosing an implementation both happen inside the timed draw.
const switchModule = `
export * from '/after/TerritoryDisplay.js';
import { buildTopologyTerritoryDisplay as oldDisplay } from '/before/TerritoryDisplay.js';
import { buildTopologyTerritoryDisplay as newDisplay } from '/after/TerritoryDisplay.js';
export function buildTopologyTerritoryDisplay(snapshot) {
  let nodes = 0;
  for (const t of Object.values(snapshot.territories)) nodes += t.nodeCount;
  return nodes <= 4 ? oldDisplay(snapshot) : newDisplay(snapshot);
}`;
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const match = /^\/(before|after|switched)\/([^/]*)$/.exec(pathname);
    if (!match) { res.writeHead(404).end(); return; }
    const [, side, name] = match;
    if (!name) { res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }).end(html); return; }
    if (!/^[\w.-]+\.js$/.test(name)) { res.writeHead(404).end(); return; }
    const override = side === 'switched' && name === 'TerritoryDisplay.js' ? switchModule : undefined;
    const body = override ?? (side === 'before' ? baselineFiles.get(name) : undefined) ?? await readFile(path.join(root, name));
    res.writeHead(200, { 'Content-Type': 'text/javascript;charset=utf-8' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.LIFELINE_TEST_BROWSER_EXECUTABLE
      ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined),
    headless: true,
  });
  const pages = [];
  for (const side of testSwitch ? ['before', 'after', 'switched'] : ['before', 'after']) {
    const page = await browser.newPage({ viewport: { width: 900, height: 750 }, deviceScaleFactor: 1 });
    await page.goto('http://127.0.0.1:' + server.address().port + '/' + side + '/');
    await page.waitForFunction(() => typeof window.frame === 'function');
    pages.push(page);
  }
  for (const { scenario, snapshot } of snapshots) {
    const times = pages.map(() => []);
    const batch = snapshot.turnCount < 4 ? 4 : 1;
    for (const page of pages) await page.evaluate(s => { window.snapshot = s; }, snapshot);
    for (let i = 0; i < 40; i++) {
      for (let offset = 0; offset < pages.length; offset++) {
        const side = (i + offset) % pages.length;
        const ms = await pages[side].evaluate(n => window.frame(n), batch);
        if (i >= 5) times[side].push(ms);
      }
    }
    const [before, ...others] = await Promise.all(pages.map(page => page.evaluate(() => window.pixelHashes())));
    assert.equal(before.length, 3, 'static, game and hint layers must be present');
    assert.notEqual(before[1], before[2], 'the game layer must differ from the empty hint layer');
    for (const hashes of others) assert.deepEqual(before, hashes, 'every Canvas layer must match');
    const summarize = values => {
      values.sort((a, b) => a - b);
      return { p50: +values[17].toFixed(2), p95: +values[33].toFixed(2) };
    };
    console.log(JSON.stringify({ browser: await browser.version(), baseline, preset: snapshot.boardDefinition.topology.preset,
      scenario, turn: snapshot.turnCount,
      nodes: Object.values(snapshot.territories).reduce((n, t) => n + t.nodeCount, 0), batch, samples: times[0].length,
      beforeMs: summarize(times[0]), afterMs: summarize(times[1]),
      ...(testSwitch ? { switchedMs: summarize(times[2]) } : {}),
      pixelIdenticalLayers: before.length }));
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
