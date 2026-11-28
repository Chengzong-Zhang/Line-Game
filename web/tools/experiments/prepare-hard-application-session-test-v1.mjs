// Preserve the existing orchestration suite, then add application bundle route
// and terminated-Worker identity regressions. This only writes test source.
import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const input='web/web前端/tests/verify-multiplayer-ui-session.mjs';
const frozenInput=process.argv[2]??'local_artifacts/multiplayer-20261023/hard-application-source-preparation-v1/verify-multiplayer-ui-session.before.mjs';
const output='web/web前端/tests/verify-multiplayer-hard-application-session.generated.mjs';
let source=await readFile(frozenInput,'utf8');const sha=createHash('sha256').update(source).digest('hex');
assert.equal(sha,'fbfc75832464cca81f45622657a1f1b000325116dc5e54a0525e57509d369abc');
const change=(a,b)=>{assert.equal(source.split(a).length,2);source=source.replace(a,b);};
change('import assert from "node:assert/strict";',`// Derived from ${input}; source SHA256 ${sha}.\nimport assert from "node:assert/strict";\nimport { localAIWorkerRoute } from "../LocalAIWorkerFactory.js";`);
change('  assert.match(worker.url, /AIWorker\\.js\\?v=20261023-admission1/);',
 `  const profiles = LOCAL_PLAYER_COLORS.slice(0, controller.engine.playerCount).map(player => localPlayerProfile(app.activeLocalPlayers.value[player], controller.engine.playerCount, controller.engine.gridSize, controller.engine.boardShape));
  assert.equal(worker.url, localAIWorkerRoute(controller.engine, profiles).url.href);`);
change('    const visited = new Set();','    const visited = new Set(), createdBefore = workers.length;');
change('    assert.equal(visited.size, count, "available mixed difficulty seats must advance independently");',
 `    assert.equal(visited.size, count, "available mixed difficulty seats must advance independently");
    assert.equal(workers.length-createdBefore,1,"mixed seats must retain one Hard-capable Worker");`);
change('  const retryLoading = [...timers].find(([, timer]) => timer.delay === 15000);',
 `  const retryLoading = [...timers].find(([, timer]) => timer.delay === 15000);
  const beforeForeignWorker = state();
  const foreignWorkerWithCurrentId = { worker: pending.worker, message: afterRetry.message };
  ready(foreignWorkerWithCurrentId); reply(foreignWorkerWithCurrentId, {}, false);
  assert.equal(state(),beforeForeignWorker,"terminated Worker cannot use a current request identity");
  assert.equal(timers.has(retryLoading[0]),true); assert.equal(app.aiLoading.value,true);`);
change('  const contribution = new TrainingContribution',
 `  await configure(4,"triangle","ai-hard");
  const genericRequest=nextRequest(); assert.match(genericRequest.worker.url,/\\/AIWorker\\.js\\?/); reply(genericRequest); app.toggleAiDuel();
  await configure(6,"hexagon","ai-hard");
  const oldMatchRequest=nextRequest();
  await configure(3,"triangle","ai-hard");
  assert.equal(oldMatchRequest.worker.terminated,true);
  const newMatchRequest=nextRequest(),beforeRestartReply=state();
  reply({worker:oldMatchRequest.worker,message:newMatchRequest.message});
  assert.equal(state(),beforeRestartReply,"restart/player-count change must reject old Worker replies");
  reply(newMatchRequest);app.toggleAiDuel();
  const contribution = new TrainingContribution`);
change('status: "PASS_MULTIPLAYER_UI_SESSION"','status: "PASS_MULTIPLAYER_HARD_APPLICATION_SESSION"');
change('"four distinct profiles across 3–6 seats"','"actual app factory routes native Hard and mixed seats to one bundle", "generic Hard stays on ordinary worker", "old worker cannot forge new request identity after retry or restart", "four distinct profiles across 3–6 seats"');
await writeFile(output,source,{flag:'wx'});console.log(output);
