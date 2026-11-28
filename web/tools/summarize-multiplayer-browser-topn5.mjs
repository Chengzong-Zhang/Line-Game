// Aggregate complete v2 browser batches, keeping legality and latency separate.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
const [output, ...inputs] = process.argv.slice(2); assert.ok(output && inputs.length);
const sha = data => createHash('sha256').update(data).digest('hex');
const reports = await Promise.all(inputs.map(async file => { const raw = await readFile(file); return { file, sha256: sha(raw), data: JSON.parse(raw) }; }));
const first = reports[0].data, cold = first.coldWorkers, modes = ['easy', 'medium', 'hard', 'ultimate'];
assert.equal(first.harnessVersion, 2); assert.equal(first.requestedTopN, 5);
const cases = [];
for (const p of [3, 4, 5, 6]) for (const n of cold ? [15] : [5, 9, 15]) cases.push(`initial-${p}-${n}`);
for (const p of [3, 4, 5, 6]) for (const turn of cold ? [128] : [32, 96, 128]) cases.push(`complex-${p}-${turn}`);
for (const p of [3, 4, 5, 6]) cases.push(`terminal-threat-${p}-15`);
const expected = new Set(cases.flatMap(name => modes.map(tier => `${name}/${tier}`))), observed = new Set(), rows = [], batches = new Set();
for (const { data } of reports) {
  assert.equal(data.schema, 'lifeline-multiplayer-browser-v1'); assert.equal(data.harnessVersion, 2);
  assert.equal(data.coldWorkers, cold); assert.equal(data.requestedTopN, 5); assert.deepEqual(data.tiers, modes);
  assert.equal(data.legalityStatus, 'PASS_COMPLETE'); assert.deepEqual(data.errors, []);
  assert.equal(data.sourceHashesUnchanged, true); assert.deepEqual(data.sourceHashes, data.endSourceHashes);
  assert.deepEqual(data.sourceHashes, first.sourceHashes); assert.equal(data.allWorkersTerminated, true);
  assert.equal(data.budgetStopped, false); assert.equal(data.completedRequests, data.expectedRequests);
  assert.equal(data.rows.length, data.expectedRequests); assert(!batches.has(data.batchIndex)); batches.add(data.batchIndex);
  assert.deepEqual(data.rows.map(row => ({ case: row.case, tier: row.tier })), data.plannedRequests);
  for (const row of data.rows) {
    const key = `${row.case}/${row.tier}`; assert(expected.has(key) && !observed.has(key)); observed.add(key);
    assert.equal(row.modelId, `multiplayer-${row.tier}-v1`); assert.equal(row.requestedTopN, 5);
    assert(row.allCandidatesLegal && row.allCandidatesUnique); assert.equal(row.returnedCount, row.moves.length);
    assert(row.moves.length > 0 && row.moves.length <= 5); assert.equal(new Set(row.moves.map(m => JSON.stringify(m.point))).size, row.moves.length);
    assert(Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0 && row.readyElapsedMs >= 0 && row.readyElapsedMs <= row.elapsedMs);
    assert.deepEqual(row.diagnostic.messages.map(m => m.type), ['READY', 'RESULT']); rows.push(row);
  }
}
assert.deepEqual([...observed].sort(), [...expected].sort(), 'Missing full-pool request coverage');
const frontend = resolve('web/web前端');
for (const [name, hash] of Object.entries(first.sourceHashes)) {
  const file = name === '/__multiplayer/fixtures' ? resolve('local_artifacts/multiplayer-20261022/latency/fixtures.json') : resolve(frontend, name);
  if (name !== '/__multiplayer/fixtures') { const rel = relative(frontend, file); assert(rel !== '..' && !rel.startsWith('..' + sep) && !rel.includes(':')); }
  assert.equal(sha(await readFile(file)), hash, `Current source drift: ${name}`);
}
const summary = selected => {
  const times = selected.map(r => r.elapsedMs).sort((a, b) => a - b);
  return { requests: selected.length, medianMs: times[Math.floor(times.length / 2)], maximumMs: times.at(-1),
    atOrOver1000ms: selected.filter(r => r.elapsedMs >= 1000).map(r => ({ case: r.case, tier: r.tier, elapsedMs: r.elapsedMs, readyElapsedMs: r.readyElapsedMs })),
    returnedCandidates: selected.reduce((sum, r) => sum + r.returnedCount, 0),
    fallbackRequests: selected.filter(r => r.stats?.usedFallback === true).length,
    completedComparisonRequests: selected.filter(r => (r.stats?.completedRootComparisons ?? 0) > 0).length };
};
const underOneSecond = rows.every(r => r.elapsedMs < 1000);
const result = { schema: 'lifeline-topn5-browser-full-pool-summary-v1',
  status: underOneSecond ? 'PASS_FULL_POOL_LEGALITY_AND_LATENCY' : 'PASS_FULL_POOL_LEGALITY_FAIL_LATENCY',
  mode: cold ? 'cold' : 'resident', requestedTopN: 5, fullPoolComplete: true, sourceHashes: first.sourceHashes,
  inputs: reports.map(({ file, sha256 }) => ({ file, sha256 })), command: process.argv,
  summary: summary(rows), byTier: Object.fromEntries(modes.map(mode => [mode, summary(rows.filter(r => r.tier === mode))])),
  limits: ['Real browser full candidate responses; not an interactive game or playing-strength result.',
    'New Worker does not mean cleared browser/network caches. Per-batch resident workers restart at batch boundaries.',
    'Validation uses the browser harness native engine; this aggregator checks coverage, identities, hashes and summaries, not a second gameplay replay.'] };
await writeFile(resolve(output), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: result.status, mode: result.mode, ...result.summary }));
