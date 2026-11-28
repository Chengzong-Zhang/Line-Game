// Observation summary for the separate diagnostic page. This does not replace
// the original browser verifier or reinterpret a previous failed run.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const [input, output] = process.argv.slice(2);
assert(input && output, 'Supply raw diagnostic receipt and a new output file');
const bytes = await readFile(input), raw = JSON.parse(bytes);
assert.equal(raw.schema, 'lifeline-multiplayer-browser-v1');
assert.equal(raw.diagnostic?.version, 1);
assert.equal(raw.coldWorkers, true, 'This compact summary covers the 24 fresh-Worker cases');
assert.deepEqual(raw.tiers, ['hard', 'ultimate']);
const expected = new Set([3,4,5,6].flatMap(p => [`initial-${p}-15`, `complex-${p}-128`, `terminal-threat-${p}-15`])
  .flatMap(name => ['hard','ultimate'].map(tier => `${name}/${tier}`)));
const observed = new Set(), issues = [...raw.errors];
for (const row of raw.rows) {
  const key = `${row.case}/${row.tier}`;
  if (!expected.has(key) || observed.has(key)) issues.push(`Unexpected or duplicate case ${key}`);
  observed.add(key);
  if (!(Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0 && Number.isFinite(row.readyElapsedMs)
    && row.readyElapsedMs >= 0 && row.readyElapsedMs <= row.elapsedMs)) issues.push(`Invalid READY timing ${key}`);
  if (row.modelId !== `multiplayer-${row.tier}-v1`) issues.push(`Model identity ${key}`);
  if (!(row.diagnostic?.messages?.some(m => m.type === 'READY')
    && row.diagnostic.messages.some(m => m.type === 'RESULT'))) issues.push(`Missing message trace ${key}`);
}
if (observed.size !== expected.size) issues.push(`Completed ${observed.size}/${expected.size}`);
if (raw.status !== 'PASS') issues.push(`Harness status ${raw.status}`);
const summary = values => {
  const sorted = [...values].sort((a,b) => a-b);
  return {count:sorted.length, p50:sorted[Math.floor((sorted.length-1)*.5)] ?? null,
    p95:sorted[Math.floor((sorted.length-1)*.95)] ?? null, maximum:sorted.at(-1) ?? null};
};
const receipt = {
  status: issues.length ? 'OBSERVED_DIAGNOSTIC_FAILURE' : 'OBSERVED_DIAGNOSTIC_PASS',
  rawFile: input, rawSha256: createHash('sha256').update(bytes).digest('hex'),
  browser: raw.userAgent, timestamp: raw.timestamp, sourceHashes: raw.sourceHashes,
  coverage: {completed:observed.size, planned:expected.size},
  endToEndMs: summary(raw.rows.map(row => row.elapsedMs)),
  readyElapsedMs: summary(raw.rows.map(row => row.readyElapsedMs)),
  overOneSecond: raw.rows.filter(row => row.elapsedMs >= 1000).length,
  failedRequest: raw.diagnostic.failedRequest, visibilityChanges: raw.diagnostic.visibilityChanges,
  longTasks: {count:raw.diagnostic.longTasks.length,
    maximumMs:Math.max(0,...raw.diagnostic.longTasks.map(task=>task.durationMs))},
  issues, command:['node','web/tools/summarize-multiplayer-browser-diagnostic.mjs',input,output],
  boundaries:[
    'Separate diagnostic harness with compact DOM output and no redundant initial cold Worker.',
    'Fresh Workers; browser HTTP/disk caches were not cleared.',
    'Source hashes are the harness before/after observations, not a current live-source audit.',
    'A non-reproduction neither explains nor cancels prior startup failures.',
    'Not the original 112/24 browser promotion gate, a universal latency bound, or playing-strength evidence.'
  ]
};
await writeFile(output, JSON.stringify(receipt,null,2)+'\n', {flag:'wx'});
console.log(JSON.stringify({status:receipt.status,coverage:receipt.coverage,endToEndMs:receipt.endToEndMs,
  readyElapsedMs:receipt.readyElapsedMs,longTasks:receipt.longTasks,issues}));
