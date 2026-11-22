import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { engineFromTrainingState } from '../../tools/defensive-training-data-v1.mjs';
import { serializeEngineState } from '../AIStateProtocol.js';
import { prepare, verifyPlan, validateAuthorization, runWorkerBounded, runUnits } from '../../tools/native-opponent-reply-probe-v1.mjs';
const sha = x => createHash('sha256').update(x).digest('hex');
const root = await mkdtemp(resolve('working/tmp/opponent-probe-test-'));
const run = resolve(root, 'prepared');
const prepared = await prepare(run);
assert.equal(prepared.positions, 2); assert.equal(prepared.inference_executed, false);
const { plan, planHash } = await verifyPlan(run, prepared.plan_sha256);
assert.equal(plan.inputs.length, 2); assert.equal(plan.units.length, 4);
const inputs = await Promise.all(plan.inputs.map(x => readFile(resolve(run,x.name),'utf8').then(JSON.parse)));
assert.deepEqual(inputs.map(x => x.actual_action.point), [[4,4],[7,0]]);
assert.deepEqual(inputs.map(x => x.actual_response.point), [[7,2],[2,7]]);
for (const input of inputs) {
  const restored = engineFromTrainingState(input.state);
  assert.equal(sha(JSON.stringify(serializeEngineState(restored))), input.state_sha256);
}
await assert.rejects(() => prepare(run), /EEXIST/);

// No real authorization is created: this expired fixture must fail before a
// nonexistent plan can be loaded, and before a worker/model module is started.
const expired = { schema:'lifeline-opponent-reply-probe-authorization-v1', plan_sha256:planHash,
  start_epoch_ms:1795133873220, end_epoch_ms:1795133893220 };
assert.throws(() => validateAuthorization(expired,planHash), /expired|window/);
const authPath = resolve(root,'expired-test-only.json'), bytes = Buffer.from(JSON.stringify(expired));
await writeFile(authPath,bytes,{flag:'wx'});
const proc = spawnSync(process.execPath, ['web/tools/native-opponent-reply-probe-v1.mjs','--run',
  '--run-root',resolve(root,'missing'), '--plan-sha256',planHash,
  '--authorization',authPath,'--authorization-sha256',sha(bytes)], {encoding:'utf8'});
assert.notEqual(proc.status, 0); assert.match(proc.stderr,/expired|window/); assert.doesNotMatch(proc.stderr,/ENOENT/);

// Tampering a copied prepared input is detected against its fixed plan hash.
const original = await readFile(resolve(run,'input-1.json'));
await writeFile(resolve(run,'input-1.json'), Buffer.concat([original,Buffer.from(' ')]));
await assert.rejects(() => verifyPlan(run,planHash), /Input hash mismatch/);

// Independent synthetic workers demonstrate hard cancellation, per-unit
// incremental receipts, interruption/recovery and no rerun of completed work.
const workerPath = resolve(root,'synthetic-worker.mjs');
await writeFile(workerPath, `import {parentPort,workerData} from 'node:worker_threads';\nif(workerData.hang) while(true) {}\nparentPort.postMessage({unit:workerData.id});\n`, {flag:'wx'});
const timed = await runWorkerBounded(workerPath, {hang:true}, 80);
assert.equal(timed.status,'TIMEOUT'); assert.ok(timed.total_ms < 3000);
const timeoutRoot = resolve(root,'timeout'); await mkdir(timeoutRoot);
const timeoutUnits = { units: [{id:'timeout'}] }; let timeoutCalls = 0;
assert.equal(await runUnits(timeoutRoot,timeoutUnits,'p',async()=>{},async()=>{timeoutCalls++;return timed;}),1);
assert.equal(await runUnits(timeoutRoot,timeoutUnits,'p',async()=>{},async()=>{timeoutCalls++;return timed;}),0);
assert.equal(timeoutCalls,1);
assert.equal(JSON.parse(await readFile(resolve(timeoutRoot,'results/timeout.json'),'utf8')).body.status,'TIMEOUT');
const recovery = resolve(root,'recovery'); await mkdir(recovery);
const units = { units: [{id:'a'}, {id:'b'}] }, calls = [];
await assert.rejects(() => runUnits(recovery,units,'p',async()=>{},async u=>{
  calls.push(u.id); if (u.id === 'b') throw Error('simulated interruption');
  return runWorkerBounded(workerPath,{id:u.id},2000);
}), /simulated interruption/);
assert.deepEqual(calls,['a','b']);
calls.length=0;
assert.equal(await runUnits(recovery,units,'p',async()=>{},async u=>{
  calls.push(u.id); return runWorkerBounded(workerPath,{id:u.id},2000);
}),1);
assert.deepEqual(calls,['b']);
calls.length=0;
assert.equal(await runUnits(recovery,units,'p',async()=>{},async u=>{calls.push(u.id);}),0);
assert.deepEqual(calls,[]);
const receiptPath = resolve(recovery,'results/a.json'), receipt = JSON.parse(await readFile(receiptPath,'utf8'));
receipt.body.status = 'TIMEOUT'; await writeFile(receiptPath,JSON.stringify(receipt));
await assert.rejects(() => runUnits(recovery,units,'p',async()=>{},async()=>{}), /corruption/);
console.log(JSON.stringify({status:'PASS_OPPONENT_REPLY_PROBE_FIXTURES', scope:'rule replay and synthetic workers only; no model or match'}));
