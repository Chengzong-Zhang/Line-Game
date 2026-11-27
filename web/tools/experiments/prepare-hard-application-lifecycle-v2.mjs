// Static source derivation only. Does not start a host, Worker, game or model.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const base = new URL('../../web前端/tests/', import.meta.url);
const worker = await readFile(new URL('multiplayer-hard-application-game.mjs', base));
assert.equal(sha(worker), '3240f6110c55bbef17c3708d570aff9d0873fe3004709f7119863276a6c89edd');
let text = worker.toString();
const replace = (a, b) => { assert.equal(text.split(a).length, 2, a); text = text.replace(a, b); };
replace("await import('../main.js?v=20261023-hardbundle1');", "const { observeApplicationLifecycle } = await import('./multiplayer-hard-application-lifecycle.mjs');\nconst lifecycle = observeApplicationLifecycle({ GameController, serializeEngineState, rows, workers });\nawait import('../main.js?v=20261023-hardbundle2');");
replace("sourceHashes,userAgent:navigator.userAgent,workers,rows,errors,status:'INCOMPLETE'", "sourceHashes,userAgent:navigator.userAgent,workers,rows,errors,lifecycle:lifecycle.captureReport(),status:'INCOMPLETE'");
await writeFile(new URL('multiplayer-hard-application-game-lifecycle.mjs', base), text, { flag: 'wx' });
const page = (await readFile(new URL('multiplayer-hard-application-game.html', base), 'utf8'))
  .replace('./multiplayer-hard-application-game.mjs', './multiplayer-hard-application-game-lifecycle.mjs')
  .replace('困难 AI 本地实局验收', '困难 AI 生命周期补充验收');
await writeFile(new URL('multiplayer-hard-application-game-lifecycle.html', base), page, { flag: 'wx' });
let host = await readFile(new URL('./hard-application-browser-v1.mjs', import.meta.url), 'utf8');
assert.equal(host.split("'tests/multiplayer-hard-application-game.html','tests/multiplayer-hard-application-game.mjs'").length, 2);
host = host.replace("'tests/multiplayer-hard-application-game.html','tests/multiplayer-hard-application-game.mjs'",
  "'tests/multiplayer-hard-application-game.html','tests/multiplayer-hard-application-game.mjs',\n    'tests/multiplayer-hard-application-game-lifecycle.html','tests/multiplayer-hard-application-game-lifecycle.mjs',\n    'tests/multiplayer-hard-application-lifecycle.mjs'")
  .replaceAll('20261023-hardbundle1', '20261023-hardbundle2')
  .replace('gameUrl:`http://127.0.0.1:${port}/tests/multiplayer-hard-application-game.html`',
    'gameUrl:`http://127.0.0.1:${port}/tests/multiplayer-hard-application-game-lifecycle.html`');
await writeFile(new URL('./hard-application-browser-v2.generated.mjs', import.meta.url), host, { flag: 'wx' });
console.log(JSON.stringify({ status: 'PREPARED_NOT_RUN', sources: 3 }));
