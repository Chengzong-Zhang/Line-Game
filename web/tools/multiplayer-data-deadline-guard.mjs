// Supplement an existing supervisor without mutating its frozen source/identity.
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, seal, atomic, lease, sha } from './multiplayer-data-lib.mjs';

const option = name => process.argv[process.argv.indexOf(name) + 1];
assert(process.argv.includes('--run-root') && process.argv.includes('--deadline-ms'));
const run = resolve(option('--run-root')), deadline = Number(option('--deadline-ms'));
assert(Number.isSafeInteger(deadline) && deadline > 0);
const unlock = await lease(resolve(run, 'original-deadline-guard'));
const initial = unseal(await json(resolve(run, 'supervisor-state.json')));
const job = await json(resolve(run, 'supervised-job.json'));
assert.equal(resolve(job.run_root), run);
// Stop early enough to allow the existing checkpoint grace and supervisor poll.
const marginMs = ((job.stop_grace_seconds ?? 3) + 7) * 1000;
const stopAt = deadline - marginMs;
const receiptPath = resolve(run, 'original-deadline-guard.json');
const receipt = { schema: 'lifeline-original-deadline-guard-v1', status: 'RUNNING',
  run, originalDeadlineEpochMs: deadline, stopMarkerAtEpochMs: stopAt,
  supervisorIdentity: initial.identity, workerIdentity: initial.worker_identity,
  startedEpochMs: Date.now(), pid: process.pid,
  guardSha256: sha(await readFile(new URL(import.meta.url))), command: process.argv };
await atomic(receiptPath, seal(receipt));
let sent = false;
try {
  for (;;) {
    const state = unseal(await json(resolve(run, 'supervisor-state.json')));
    assert.equal(state.identity, initial.identity);
    assert.equal(state.worker_identity, initial.worker_identity);
    if (['COMPLETE', 'FATAL', 'RETRY_EXHAUSTED', 'BUDGET_EXHAUSTED', 'STOPPED'].includes(state.status)) {
      receipt.status = state.status === 'COMPLETE' ? 'COMPLETE_BEFORE_ORIGINAL_DEADLINE' : 'TERMINAL_SUPERVISOR';
      receipt.supervisorStatus = state.status;
      receipt.finishedEpochMs = Date.now(); receipt.progressUnits = state.progress_units;
      receipt.completedWithinOriginalDeadline = state.status === 'COMPLETE' && state.updated_epoch_ms <= deadline;
      if (state.status === 'COMPLETE') assert(receipt.completedWithinOriginalDeadline);
      break;
    }
    if (!sent && Date.now() >= stopAt) {
      await writeFile(resolve(run, 'STOP'), 'Original absolute evaluation budget reached.\n', { flag: 'a' });
      sent = true; receipt.status = 'STOP_SENT'; receipt.stopSentEpochMs = Date.now();
      await atomic(receiptPath, seal(receipt));
    }
    if (Date.now() > deadline + 1000) throw new Error('Original deadline passed without a terminal supervisor receipt');
    await new Promise(done => setTimeout(done, sent ? 500 : Math.min(500, Math.max(1, stopAt - Date.now()))));
  }
} catch (error) {
  await writeFile(resolve(run, 'STOP'), `Deadline guard stopped on integrity/error: ${error.message}\n`, { flag: 'a' });
  receipt.status = 'FAILED_CLOSED'; receipt.error = error.message; process.exitCode = 1;
} finally {
  receipt.finishedEpochMs ??= Date.now(); await atomic(receiptPath, seal(receipt)); await unlock();
}
console.log(JSON.stringify(receipt));
