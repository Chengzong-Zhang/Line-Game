import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { build } from '../tools/native-build.mjs';
import { sut } from './helpers.mjs';
Error.stackTraceLimit = 0;
const root = fileURLToPath(new URL('../', import.meta.url));
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const baselineRef = 'ba666b1b';
const baselineSource = execFileSync('git', ['show', `${baselineRef}:wechat/minigame/src/worker-runtime.js`], { cwd: repo, encoding: 'utf8' });
const currentSource = await readFile(new URL('../src/worker-runtime.js', import.meta.url), 'utf8');
const output = await build({ stdin: { contents: `export * from './src/core.js';\nexport * from './src/state.js';\nexport * from './src/worker-runtime.js';`, resolveDir: root }, bundle: true, format: 'esm', platform: 'node', write: false,
  define: { 'import.meta.url': JSON.stringify(pathToFileURL(path.resolve(root, '../../web/web前端/__wechat_test_runtime__.mjs')).href) },
  plugins: [{ name: 'baseline-runtime', setup(builder) {
    builder.onLoad({ filter: /[\\/]src[\\/]worker-runtime\.js$/ }, () => ({ contents: baselineSource, loader: 'js', resolveDir: path.join(root, 'src') }));
    builder.onResolve({ filter: /\?v=/ }, args => ({ path: path.resolve(args.resolveDir, args.path.split('?')[0]) }));
  } }] });
const baseline = await import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text).toString('base64')}`);
const settings = sut.settingsFor(9, 3), engine = sut.restoreGame(settings), actions = [];
for (let turn = 0; turn < 32 && !engine.gameOver; turn++) {
  const legal = engine.getLegalMoves();
  if (!legal.length) break;
  const action = { type: 'move', point: [...legal[(turn * 7 + 3) % legal.length].point] };
  assert.equal(sut.applyAction(engine, action).success, true);
  actions.push(action);
}
assert.equal(actions.length, 32);
const cursors = [24, 23, 24, 10, 32, 1, 0, 20, 19, 32];
const input = cursor => ({ kind: 'REPLAY_STEP', payload: { settings, actions, cursor }, context: {} });
const expected = await Promise.all(cursors.map(cursor => sut.createTaskRuntime()(input(cursor))));
async function trial(module) {
  const run = module.createTaskRuntime();
  const original = module.GameEngine.prototype.playMove;
  let played = 0;
  module.GameEngine.prototype.playMove = function (...args) { played++; return original.apply(this, args); };
  const started = performance.now();
  try {
    for (let index = 0; index < cursors.length; index++) assert.deepEqual(await run(input(cursors[index])), expected[index]);
    return { elapsedMs: performance.now() - started, playedActions: played };
  } finally { module.GameEngine.prototype.playMove = original; }
}
await trial(baseline); await trial(sut);
const samples = { baseline: [], current: [] };
for (let round = 0; round < 5; round++) for (const [name, module] of (round % 2 ? [['current', sut], ['baseline', baseline]] : [['baseline', baseline], ['current', sut]])) samples[name].push(await trial(module));
const result = { measuredAt: new Date().toISOString(), baselineRef, node: process.version, cpu: os.cpus()[0].model,
  sourceSha256: { baseline: createHash('sha256').update(baselineSource).digest('hex'), current: createHash('sha256').update(currentSource).digest('hex') },
  fixture: { settings, actionCount: actions.length, actionGenerator: 'legal[(turn*7+3)%legal.length]', inputSha256: createHash('sha256').update(JSON.stringify([settings, actions])).digest('hex'), cursors },
  scope: 'Node bundled native Worker runtime with actual rules; all outputs checked against fresh replay; renderer/host transport excluded',
  measurements: Object.fromEntries(Object.entries(samples).map(([name, rows]) => [name, { samples: rows, p50Ms: rows.map(row => row.elapsedMs).sort((a,b)=>a-b)[2], worstMs: Math.max(...rows.map(row=>row.elapsedMs)) }])) };
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
