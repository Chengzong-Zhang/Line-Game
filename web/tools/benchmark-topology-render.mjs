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

const [baseline = '75516ce', replayFile, ...continuations] = process.argv.slice(2);
const root = fileURLToPath(new URL('../web前端/', import.meta.url));
const baselineDisplay = execFileSync('git', ['show', baseline + ':web/web前端/TerritoryDisplay.js'], { cwd: root });
const snapshots = [];
if (replayFile) {
  let game;
  const result = await validateTopologyReplayDocument(JSON.parse(await readFile(replayFile, 'utf8')), {
    onValidatedState(engine) { game = engine; },
  });
  assert.ok(result.success, result.reason);
  for (const id of continuations) assert.equal(game.playMove(id).success, true, id);
  snapshots.push(game.getSnapshot());
}
const board = createProductSurfacePreset('torus', { gridSize: 15 });
board.topology.movementStrategy = 'simple-rays-v6';
const torus = new GameEngine({ boardDefinition: board, gridSize: 15, playerCount: 2 });
for (let i = 0; i < 8; i++) {
  const moves = torus.getLegalMoves();
  assert.ok(torus.playMove(moves[(i * 7 + 3) % moves.length].point).success);
}
snapshots.push(torus.getSnapshot());

const html = `<!doctype html><style>*{margin:0}main{width:800px;height:640px;position:relative}</style>
<main><canvas id="board"></canvas></main><script type="module">
import './BoardView.js';
import Renderer from './Renderer.js';
const renderer = new Renderer(document.querySelector('#board'));
window.frame = () => {
  const start = performance.now();
  renderer.render({...window.snapshot}, {force:true, _immediate:true});
  return performance.now() - start;
};
window.pixelHashes = async () => Promise.all([...document.querySelectorAll('canvas')].map(async canvas => {
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join(',');
}));
</script>`;
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const match = /^\/(before|after)\/([^/]*)$/.exec(pathname);
    if (!match) { res.writeHead(404).end(); return; }
    const [, side, name] = match;
    if (!name) { res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }).end(html); return; }
    if (!/^[\w.-]+\.js$/.test(name)) { res.writeHead(404).end(); return; }
    const body = side === 'before' && name === 'TerritoryDisplay.js' ? baselineDisplay : await readFile(path.join(root, name));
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
  for (const side of ['before', 'after']) {
    const page = await browser.newPage({ viewport: { width: 900, height: 750 }, deviceScaleFactor: 1 });
    await page.goto('http://127.0.0.1:' + server.address().port + '/' + side + '/');
    await page.waitForFunction(() => typeof window.frame === 'function');
    pages.push(page);
  }
  for (const snapshot of snapshots) {
    const times = [[], []];
    for (const page of pages) await page.evaluate(s => { window.snapshot = s; }, snapshot);
    for (let i = 0; i < 40; i++) {
      for (const side of [i % 2, 1 - i % 2]) {
        const ms = await pages[side].evaluate(() => window.frame());
        if (i >= 5) times[side].push(ms);
      }
    }
    const [before, after] = await Promise.all(pages.map(page => page.evaluate(() => window.pixelHashes())));
    assert.equal(before.length, 3, 'static, game and hint layers must be present');
    assert.notEqual(before[1], before[2], 'the game layer must differ from the empty hint layer');
    assert.deepEqual(before, after, 'every Canvas layer must match');
    const summarize = values => {
      values.sort((a, b) => a - b);
      return { p50: +values[17].toFixed(2), p95: +values[33].toFixed(2) };
    };
    console.log(JSON.stringify({ browser: await browser.version(), baseline, preset: snapshot.boardDefinition.topology.preset,
      turn: snapshot.turnCount, samples: times[0].length, beforeMs: summarize(times[0]), afterMs: summarize(times[1]),
      pixelIdenticalLayers: before.length }));
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
