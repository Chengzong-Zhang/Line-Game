// Independent V3-baseline binding; V1 evidence is immutable.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, isAbsolute, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const FIXTURE = 'local_artifacts/multiplayer-20261022/latency/fixtures.json';
export const FIXTURE_SHA = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
export const MANIFEST = 'web/tools/experiments/metrics-loop-v2.manifest.json';
export const GATE = Object.freeze({ overallHexMedianBaselineOverCandidateAtLeast: 1.05,
  eachPlayerMedianBaselineOverCandidateAtLeast: 1 / 1.05, pairsPerPlayer: 7,
  meaning: 'Each player count permits at most 5% candidate-over-baseline paired-time regression; all 21 hex ratios have median at least 1.05.' });
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const stable = value => JSON.stringify(value, (_, item) => item instanceof Map ? [...item]
  : item instanceof Set ? [...item] : typeof item === 'number' && !Number.isFinite(item) ? { nonfinite: String(item) } : item);
export const median = values => { const a = [...values].sort((x,y) => x-y); assert(a.length % 2 === 1); return a[(a.length-1)/2]; };

export async function verifyManifest() {
  const { createMetricsLoopManifest } = await import('./generate-metrics-loop-v2.mjs');
  const bytes = await readFile(resolve(ROOT, MANIFEST)), manifest = JSON.parse(bytes);
  assert.deepEqual(await createMetricsLoopManifest(), manifest, 'Frozen V2 derivation/source closure changed');
  assert(manifest.closureHashes && Object.keys(manifest.closureHashes).length > 10, 'Missing complete frozen closure');
  return { manifest, manifestSha256: sha(bytes) };
}
export async function hashes() {
  const { manifest, manifestSha256 } = await verifyManifest();
  const result = { [MANIFEST]: manifestSha256 };
  for (const [name, expected] of Object.entries(manifest.closureHashes).sort(([a],[b]) => a.localeCompare(b))) {
    const absolute = resolve(ROOT, name), rel = relative(ROOT, absolute);
    assert(!isAbsolute(name) && rel !== '..' && !rel.startsWith('..\\') && !isAbsolute(rel), 'Closure path escapes repository');
    const actual = sha(await readFile(absolute)); assert.equal(actual, expected, `Frozen closure drift: ${name}`); result[name] = actual;
  }
  result[FIXTURE] = sha(await readFile(resolve(ROOT, FIXTURE))); assert.equal(result[FIXTURE], FIXTURE_SHA);
  return result;
}

// Full reconstruction without blessing fresh constructor territory caches.
export function restoreSerialized(GameEngine, restoreState, protocol, state) {
  const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
  restoreState(engine, { ...state, grid: new Map(state.gridEntries),
    edges: protocol.deserializeEngineEdges(state, engine.activePlayers),
    historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers ?? []),
    territoryStateRevision: state.positionRevision, territoryCacheRevision: -1,
    cachedTerritories: engine.cachedTerritories });
  engine._isReplayingBatch = true; assert(engine.hasPendingTerritoryUpdate()); return engine;
}

export async function readPreparedFixtures(receiptPath, expectedHashes = null) {
  const bytes = await readFile(receiptPath), proof = JSON.parse(bytes);
  assert.equal(proof.schema, 'lifeline-metrics-loop-v3-native-fixtures-v2');
  assert.equal(proof.status, 'PASS_NATIVE_V3_FIXTURES'); assert.equal(proof.sourcesUnchanged, true);
  assert.equal(proof.workerTerminated, true); assert.equal(proof.inputFixtureSha256, FIXTURE_SHA);
  assert.deepEqual(proof.sourceHashes, expectedHashes ?? await hashes(), 'Fixture source closure changed');
  assert.equal(proof.rows.length, 4); assert.equal(proof.workerSummary?.actionsReplayed, 512);
  const fixtures = [];
  for (const row of proof.rows) {
    assert(row.rawRef?.path); const rawBytes = await readFile(row.rawRef.path);
    assert.equal(sha(rawBytes), row.rawRef.sha256, 'Prepared fixture bytes changed');
    const raw = JSON.parse(rawBytes); assert.equal(raw.length, 3);
    for (const fixture of raw) {
      assert.equal(fixture.state.rulesVersion, 'territory-v3'); assert.equal(fixture.provenance, 'native-v3-replay-of-frozen-v2-actions');
      assert.equal(fixture.state.gameOver, false); assert.equal(fixture.actions.length, fixture.state.turnCount); fixtures.push(fixture);
    }
  }
  fixtures.sort((a,b) => a.state.playerCount-b.state.playerCount || a.state.turnCount-b.state.turnCount);
  assert.deepEqual(fixtures.map(r => [r.state.playerCount,r.state.turnCount]), [3,4,5,6].flatMap(p => [32,96,128].map(t => [p,t])));
  return { fixtures, proof, ref: { path: resolve(receiptPath), sha256: sha(bytes) } };
}

// Bounded, single-worker execution with incremental raw evidence and a receipt
// even on a preflight failure. Every invocation uses fresh paths; no retries.
export async function bounded(moduleURL, { output, rawDir, schema, successStatus, timeoutMs,
  extra = {}, workerData = {}, evaluate = () => true }) {
  const started = performance.now();
  assert(!existsSync(output) && !existsSync(rawDir), 'Fresh evidence paths required');
  await mkdir(rawDir, { recursive: true });
  const report = { schema, status: 'PREFLIGHT', command: [process.execPath,...process.argv.slice(1)], maximumWallMs: timeoutMs,
    rows: [], teacherQualified:false, strengthVerified:false, productionPromoted:false, candidateOnly:true, ...extra };
  let sourceHashes, writes = Promise.resolve(); const writeErrors = [];
  try {
    sourceHashes = await hashes(); Object.assign(report, { sourceHashes, manifestSha256:sourceHashes[MANIFEST], status:'RUNNING' });
    const worker = new Worker(new URL(moduleURL), { workerData });
    await new Promise(done => {
      let settled = false;
      const finish = async (status,error) => {
        if (settled) return; settled = true; clearTimeout(timer); report.status = status;
        if (error) report.error = error;
        try { report.workerTerminationExitCode = await worker.terminate(); report.workerTerminated = true; }
        catch (failure) { report.status='FAIL_WORKER_TERMINATION'; report.error={message:failure.message}; }
        done();
      };
      const timer = setTimeout(() => finish('TIMEOUT'), Math.max(1, timeoutMs-(performance.now()-started)-2000));
      worker.on('message', message => {
        if (settled) return;
        if (message.kind === 'CASE') {
          const { raw,...row } = message.row;
          if (!/^[a-zA-Z0-9_-]+$/.test(row.name) || report.rows.some(existing => existing.name === row.name)) {
            finish('FAIL_RAW_EVIDENCE_NAME'); return;
          }
          if (raw !== undefined) {
            const path=resolve(rawDir,row.name+'.json'), bytes=stable(raw)+'\n'; row.rawRef={path,sha256:sha(bytes)};
            writes=writes.then(() => writeFile(path,bytes,{flag:'wx'})).catch(error => writeErrors.push({path,message:error.message}));
          }
          report.rows.push(row);
        } else if (message.kind === 'DONE') { report.workerSummary=message.summary??null; finish(successStatus); }
        else if (message.kind === 'FAIL') finish('FAIL_WORKER',message.error);
      });
      worker.on('error',error => finish('FAIL_WORKER',{message:error.message}));
      worker.on('exit',code => { if(!settled) finish('EARLY_EXIT',{code}); });
    });
    await writes;
    if (writeErrors.length) { report.status='FAIL_RAW_EVIDENCE_WRITE'; report.error={writes:writeErrors}; }
    report.sourcesUnchanged=stable(await hashes())===stable(sourceHashes);
    if (!report.sourcesUnchanged) report.status='FAIL_SOURCE_DRIFT';
    if (report.status===successStatus && !evaluate(report)) report.status='REJECTED_BY_PREDECLARED_GATE';
  } catch(error) {
    report.status=sourceHashes?'FAIL_SOURCE_OR_EVIDENCE':'FAIL_PREFLIGHT'; report.error={message:error.message,stack:error.stack};
    report.sourcesUnchanged=false;
  }
  report.elapsedMs=performance.now()-started;
  if (report.elapsedMs>=timeoutMs) report.status='FAIL_OUTER_BOUNDARY';
  await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:report.status,checks:report.rows.length,elapsedMs:report.elapsedMs,summary:report.workerSummary,error:report.error}));
  if (report.status!==successStatus) process.exitCode=1; return report;
}
