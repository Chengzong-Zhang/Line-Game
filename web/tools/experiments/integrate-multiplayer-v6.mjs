// Narrow, hash-guarded integration; frozen runtimes and model weights stay put.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const web = new URL('../../web前端/', import.meta.url);
const rolloutUrl = new URL('MultiplayerRollout.js',web), workerUrl = new URL('AIWorker.js',web);
const oldRollout = await readFile(rolloutUrl), oldWorker = await readFile(workerUrl);
assert.equal(sha(oldRollout),'7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd');
assert.equal(sha(oldWorker),'06ea847818f03d1f06368000a7f4f63bdde9179d075977e519fcc72244356926');
const candidate = await readFile(new URL('./MultiplayerRootDeadlineRollout.generated.mjs',import.meta.url),'utf8');
assert.equal(sha(candidate),'6d4fc60a6a22d78c4ec4918869c5d8a1e853f239fcd18bc6088951faae0ce1ae');
let rollout = candidate.replaceAll('from "../../web前端/','from "./');
const marker = '        for (const move of fallback) {';
assert.equal(rollout.split(marker).length,2);
rollout = rollout.replace(marker,'        const validationNodes = engine._getPlayerNodes(player), validationHashOrder = engine._getStateHashOrder();\n'+marker)
  .replace('engine._evaluateMove(move.point, player).legal','engine._evaluateMove(move.point, player, validationNodes, validationHashOrder).legal')
  .replace('engine._evaluateMove(completeLinearRanking[index].point, player).legal','engine._evaluateMove(completeLinearRanking[index].point, player, validationNodes, validationHashOrder).legal');
const lazy = await readFile(new URL('./AIWorkerLazy.generated.mjs',import.meta.url),'utf8');
assert.equal(sha(lazy),'5cbc08d6fbc9db8f0ac847f0ec31f05e7eb04730f5fb6775eea0df5977ffe9ca');
const worker = lazy.replaceAll('"../../web前端/','"./').replace(/(?:\r?\n){3,}/g,'\r\n\r\n');
// Restrict the worker delta to moving the same five model imports into their
// strategy branch. Independent protocol verification precedes this operation.
assert.equal((worker.match(/await import\(/g)||[]).length,5);
assert.equal((worker.match(/^import /gm)||[]).length,3);
await writeFile(rolloutUrl,rollout);
await writeFile(workerUrl,worker);
console.log(JSON.stringify({status:'INTEGRATED_LOCAL_MULTIPLAYER_V6',before:{rollout:sha(oldRollout),worker:sha(oldWorker)},after:{rollout:sha(rollout),worker:sha(worker)},unchanged:'Search, Engine, Runtime, model and all weights'}));
