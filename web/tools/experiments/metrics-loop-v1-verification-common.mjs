// Shared evidence plumbing for this one isolated metrics-loop experiment.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const FIXTURE = 'local_artifacts/multiplayer-20261022/latency/fixtures.json';
export const FIXTURE_SHA = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
export const MANIFEST = 'web/tools/experiments/metrics-loop-v1.manifest.json';
export const GATE = Object.freeze({ overallHexMedianBaselineOverCandidateAtLeast: 1.05,
  eachPlayerMedianBaselineOverCandidateAtLeast: 1 / 1.05, pairsPerPlayer: 7,
  meaning: 'Each player count permits at most 5% candidate-over-baseline paired-time regression; all 21 hex ratios have median at least 1.05.' });
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const stable = value => JSON.stringify(value, (_, item) => item instanceof Map ? [...item]
  : item instanceof Set ? [...item] : typeof item === 'number' && !Number.isFinite(item) ? { nonfinite: String(item) } : item);
export const median = values => { const a = [...values].sort((x,y) => x-y); assert(a.length % 2 === 1); return a[(a.length-1)/2]; };
export async function hashes() {
  const pending = [MANIFEST, FIXTURE,
    'web/tools/experiments/verify-metrics-loop-v1.mjs', 'web/tools/experiments/benchmark-metrics-loop-v1.mjs',
    'web/tools/experiments/generate-metrics-loop-v1.mjs',
    'web/tools/experiments/MultiplayerMetricsLoopSearchV1.generated.mjs',
    'web/tools/experiments/MultiplayerMetricsLoopHardRuntimeV1.generated.mjs',
    'web/web前端/MultiplayerSearch.js', 'web/web前端/MultiplayerHardRuntime.js',
    'web/web前端/assets/research-ai/three-player-policy-v1.json',
    'web/web前端/assets/research-ai/hex-player-policy-v1.json'];
  const result = {}, pattern = /(?:\bfrom\s*|\bimport\s*\()\s*['"](\.[^'"]+)['"]/g;
  while (pending.length) {
    const name = resolve(ROOT, pending.pop()); if (result[name]) continue;
    const bytes = await readFile(name); result[name] = sha(bytes);
    if (!/\.(?:mjs|js)$/.test(name)) continue;
    // This fully hashed generator imports only node: built-ins; its quoted
    // source-rewrite templates contain non-executable `from "./..."` text.
    // Derived modules above supply the actual application dependency closure.
    if (name === resolve(ROOT,'web/tools/experiments/generate-metrics-loop-v1.mjs')) continue;
    for (const match of bytes.toString('utf8').matchAll(pattern)) {
      const next = resolve(dirname(name), match[1].split('?')[0]);
      if (/\.(?:mjs|js)$/.test(next)) pending.push(next);
    }
  }
  assert.equal(result[resolve(ROOT,FIXTURE)], FIXTURE_SHA); return result;
}
export async function verifyManifest() {
  const { createMetricsLoopManifest } = await import('./generate-metrics-loop-v1.mjs');
  const bytes = await readFile(resolve(ROOT,MANIFEST)), manifest = JSON.parse(bytes);
  assert.deepEqual(await createMetricsLoopManifest(), manifest, 'Exact derivation/manifest drift');
  return { manifest, manifestSha256: sha(bytes) };
}
export async function bounded(moduleURL, { output, rawDir, schema, successStatus, timeoutMs = 30000,
  extra = {}, workerData = {}, evaluate = () => true }) {
  const started = performance.now(); assert(!existsSync(output) && !existsSync(rawDir), 'Fresh evidence paths required');
  await mkdir(rawDir, { recursive: true });
  const manifest = await verifyManifest(), sourceHashes = await hashes();
  const report = { schema, status: 'RUNNING', command: [process.execPath,...process.argv.slice(1)],
    sourceHashes, manifestSha256: manifest.manifestSha256, fixtureSha256: FIXTURE_SHA,
    maximumWallMs: timeoutMs, rows: [], teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true,...extra };
  const worker = new Worker(new URL(moduleURL), { workerData });
  let writes = Promise.resolve(); const writeErrors = [];
  await new Promise(done => {
    let settled = false;
    const finish = async(status,error) => { if(settled)return;settled=true;clearTimeout(timer);report.status=status;
      if(error)report.error=error;report.workerTerminationExitCode=await worker.terminate();report.workerTerminated=true;done(); };
    const timer=setTimeout(()=>finish('TIMEOUT'),Math.max(1,timeoutMs-(performance.now()-started)-2000));
    worker.on('message',message=>{
      if(settled)return;
      if(message.kind==='CASE'){
        const {raw,...row}=message.row;
        if(raw!==undefined){assert(/^[a-zA-Z0-9_-]+$/.test(row.name));const path=resolve(rawDir,row.name+'.json'),bytes=stable(raw)+'\n';
          row.rawRef={path,sha256:sha(bytes)};writes=writes.then(()=>writeFile(path,bytes,{flag:'wx'})).catch(error=>writeErrors.push({path,message:error.message}));}
        report.rows.push(row);
      }else if(message.kind==='DONE'){report.workerSummary=message.summary??null;finish(successStatus);}
      else if(message.kind==='FAIL')finish('FAIL_WORKER',message.error);
    });
    worker.on('error',error=>finish('FAIL_WORKER',{message:error.message}));
    worker.on('exit',code=>{if(!settled)finish('EARLY_EXIT',{code});});
  });
  await writes;if(writeErrors.length){report.status='FAIL_RAW_EVIDENCE_WRITE';report.error={writes:writeErrors};}
  report.sourcesUnchanged=stable(await hashes())===stable(sourceHashes);
  report.elapsedMs=performance.now()-started;
  if(!report.sourcesUnchanged||report.elapsedMs>=timeoutMs)report.status='FAIL_SOURCE_OR_OUTER_BOUNDARY';
  if(report.status===successStatus&&!evaluate(report))report.status='REJECTED_BY_PREDECLARED_GATE';
  await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({status:report.status,checks:report.rows.length,elapsedMs:report.elapsedMs,summary:report.workerSummary,error:report.error}));
  if(report.status!==successStatus)process.exitCode=1;return report;
}
