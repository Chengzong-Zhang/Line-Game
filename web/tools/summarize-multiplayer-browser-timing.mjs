// Diagnostic decomposition; never upgrades the original browser gate.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, relative, sep } from 'node:path';
const [input, output] = process.argv.slice(2);
assert(input && output, 'Provide a diagnostic raw receipt and a new compact path');
const bytes = await readFile(input), raw = JSON.parse(bytes), digest = value => createHash('sha256').update(value).digest('hex');
assert.equal(raw.schema, 'lifeline-multiplayer-browser-v1');
assert.equal(raw.diagnostic?.version, 2);
assert.equal(raw.diagnostic.workerClockTiming, true);
assert.equal(raw.coldWorkers, true);
assert.deepEqual(raw.tiers, ['hard', 'ultimate']);
const expected = new Set([3,4,5,6].flatMap(p => [`initial-${p}-15`, `complex-${p}-128`, `terminal-threat-${p}-15`])
  .flatMap(name => ['hard','ultimate'].map(tier => `${name}/${tier}`)));
const issues = [...raw.errors], seen = new Set(), frontend = resolve('web/web前端'), sourceChecks = [];
for (const [name, hash] of Object.entries(raw.sourceHashes)) {
  const path = resolve(frontend, name), inside = relative(frontend, path);
  assert(inside !== '..' && !inside.startsWith('..' + sep), 'Source escaped frontend');
  const actual = digest(await readFile(path));
  sourceChecks.push({name, hash, actual, matched:hash===actual});
  if (hash !== actual) issues.push(`Current source drift: ${name}`);
}
const rows = [];
for (const row of raw.rows) {
  const id = `${row.case}/${row.tier}`;
  if (!expected.has(id) || seen.has(id)) issues.push(`Unknown or duplicate request: ${id}`);
  seen.add(id);
  const messages = row.diagnostic?.messages ?? [], ready = messages.filter(m=>m.type==='READY'), results = messages.filter(m=>m.type==='RESULT');
  if (ready.length !== 1 || results.length !== 1) { issues.push(`Missing exact READY/RESULT pair: ${id}`); continue; }
  const first = ready[0].workerTiming, last = results[0].workerTiming;
  const fields = ['bootEpochMs','loadedEpochMs','receivedEpochMs','dispatchedEpochMs','readySentEpochMs','sentEpochMs'];
  if (!first || !last || !fields.every(key=>Number.isFinite(first[key])&&Number.isFinite(last[key]))) {
    issues.push(`Missing finite Worker timestamps: ${id}`); continue;
  }
  for (const key of fields.filter(key=>key!=='sentEpochMs')) if(first[key]!==last[key]) issues.push(`Worker identity timing mismatch: ${id}/${key}`);
  if (!(last.bootEpochMs<=last.loadedEpochMs && last.loadedEpochMs<=last.dispatchedEpochMs
    && last.receivedEpochMs<=last.dispatchedEpochMs && last.dispatchedEpochMs<=last.readySentEpochMs
    && last.readySentEpochMs<=last.sentEpochMs && first.sentEpochMs===last.readySentEpochMs)) issues.push(`Invalid Worker time order: ${id}`);
  const start = row.diagnostic.startEpochMs;
  if (!Number.isFinite(start)) { issues.push(`Missing client clock: ${id}`); continue; }
  rows.push({id, elapsedMs:row.elapsedMs, readyElapsedMs:row.readyElapsedMs,
    createToWrapperBootMs:last.bootEpochMs-start,
    moduleImportMs:last.loadedEpochMs-last.bootEpochMs,
    dispatchWaitMs:last.dispatchedEpochMs-Math.max(last.loadedEpochMs,last.receivedEpochMs),
    restoreAndLoadMs:last.readySentEpochMs-last.dispatchedEpochMs,
    workerAfterReadyMs:last.sentEpochMs-last.readySentEpochMs,
    reportedSearchMs:row.stats?.elapsedMs ?? null,
    workerOutsideReportedSearchMs:last.sentEpochMs-last.readySentEpochMs-(row.stats?.elapsedMs ?? 0),
    readyDeliveryMs:start+row.readyElapsedMs-last.readySentEpochMs,
    resultDeliveryMs:start+row.elapsedMs-last.sentEpochMs,
    resources:last.resources});
}
if (seen.size !== expected.size) issues.push(`Completed ${seen.size}/${expected.size}`);
if (raw.status !== 'PASS') issues.push(`Harness status: ${raw.status}`);
const summary = key => {
  const values=rows.map(row=>row[key]).filter(Number.isFinite).sort((a,b)=>a-b);
  return {count:values.length,p50:values[Math.floor((values.length-1)*.5)]??null,
    p95:values[Math.floor((values.length-1)*.95)]??null,max:values.at(-1)??null};
};
const metrics=Object.fromEntries(['elapsedMs','readyElapsedMs','createToWrapperBootMs','moduleImportMs',
  'restoreAndLoadMs','workerAfterReadyMs','reportedSearchMs','workerOutsideReportedSearchMs','readyDeliveryMs','resultDeliveryMs'].map(key=>[key,summary(key)]));
const receipt={schema:'lifeline-multiplayer-browser-timing-v2',status:issues.length?'DIAGNOSTIC_TIMING_INVALID':'DIAGNOSTIC_TIMING_OBSERVED',
  input,rawSha256:digest(bytes),sourceChecks,timestamp:raw.timestamp,browser:raw.userAgent,
  coverage:{completed:seen.size,planned:expected.size},metrics,overOneSecond:rows.filter(row=>row.elapsedMs>=1000).map(row=>row.id),
  rows,failedRequest:raw.diagnostic.failedRequest,longTasks:raw.diagnostic.longTasks,visibilityChanges:raw.diagnostic.visibilityChanges,
  issues,command:['node','web/tools/summarize-multiplayer-browser-timing.mjs',input,output],
  limits:['Diagnostic wrapper adds import/message overhead; production Worker source and algorithms are unchanged.',
    'Within-Worker intervals use one clock; delivery estimates use performance.timeOrigin and may include clock precision error.',
    'Fresh Workers with existing browser caches; this is not a cleared-cache or network benchmark.',
    'This observation cannot cancel previous failures or replace the original latency/playing-strength gates.']};
await writeFile(output,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:receipt.status,coverage:receipt.coverage,metrics,overOneSecond:receipt.overOneSecond,issues}));
if(issues.length)process.exitCode=1;
