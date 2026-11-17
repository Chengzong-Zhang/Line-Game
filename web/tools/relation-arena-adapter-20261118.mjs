// Offline arena-only adapter. A qualified fit is not a strength or admission claim.
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isAbsolute, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { Worker } from 'node:worker_threads';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { SOURCES } from './defensive-training-data-v1.mjs';
import { unseal } from './neural-posttraining-data-v2.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const check = (ok, message) => { if (!ok) throw Error(message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const trainingExtras = ['web/tools/train-defensive-policy-v1.mjs', 'web/tools/defensive-neural-encoder-v1.mjs',
  'web/tools/defensive-neural-prepare-v1.mjs', 'web/tools/train_defensive_neural_v1.py',
  'web/tools/defensive-neural-inference-v1.mjs'];
export function validRelationProfile(profile) {
  return profile?.strategy === 'relation-policy-g11-v1'
    && Object.keys(profile).every(key => ['strategy', 'timeLimitMs', 'candidatePath', 'fitReceiptPath', 'datasetManifestPath', 'pythonPath'].includes(key))
    && Number.isInteger(profile.timeLimitMs) && profile.timeLimitMs >= 25 && profile.timeLimitMs <= 10000
    && ['candidatePath', 'fitReceiptPath', 'datasetManifestPath', 'pythonPath']
      .every(key => typeof profile[key] === 'string' && isAbsolute(profile[key]));
}
async function verifyPythonSeal(python, bytes) {
  const script = resolve(root, 'web/tools/train_defensive_neural_v1.py');
  const child = spawn(python, [script, '--verify-candidate'], { cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; if (stdout.length > 4096) child.kill(); });
  child.stderr.on('data', chunk => { stderr += chunk; if (stderr.length > 4096) child.kill(); });
  const timer = setTimeout(() => child.kill(), 30000);
  try {
    const finished = new Promise((done, fail) => { child.once('error', fail); child.once('close', done); });
    child.stdin.on('error', () => {}); child.stdin.end(bytes);
    check(await finished === 0, `Candidate seal verification failed: ${stderr.slice(0, 500)}`);
    return JSON.parse(stdout);
  } finally { clearTimeout(timer); }
}
export async function prepareRelationAssets(config) {
  const byProfile = {}, sourceHashes = {};
  for (const [index, profile] of config.profiles.entries()) {
    if (profile.strategy !== 'relation-policy-g11-v1') continue;
    check(validRelationProfile(profile), 'Invalid relation profile');
    const paths = Object.fromEntries(['candidatePath', 'fitReceiptPath', 'datasetManifestPath', 'pythonPath']
      .map(key => [key, resolve(profile[key])]));
    const [candidateBytes, receiptBytes, manifestBytes, pythonBytes] = await Promise.all(
      Object.values(paths).map(path => readFile(path)));
    const receipt = unseal(JSON.parse(receiptBytes)), manifest = JSON.parse(manifestBytes);
    const candidate = JSON.parse(candidateBytes).body;
    check(receipt.schema === 'lifeline-defensive-neural-qualified-fit-receipt-v1'
      && receipt.status === 'QUALIFIED_POLICY_FIT_NOT_STRENGTH_VERIFIED'
      && receipt.candidate_sha256 === sha(candidateBytes) && receipt.dataset_manifest_sha256 === sha(manifestBytes),
    'Unqualified or mismatched relation fit');
    check(candidate?.schema === 'lifeline-defensive-relation-policy-v1' && candidate.size === 11
      && candidate.runtime_admitted === false && candidate.status === 'FIT_PENDING_SOURCE_RECEIPT_AND_STRENGTH_VERIFICATION'
      && hex(candidate.identity) && candidate.identity === receipt.identity
      && candidate.config?.architecture === 'relation-policy-g11-v1' && candidate.config.testOnly === false
      && candidate.config.dataset === sha(manifestBytes) && isDeepStrictEqual(candidate.config.sources, receipt.source_hashes),
    'Invalid relation candidate identity or scope');
    check(manifest.schema === 'lifeline-defensive-training-dataset-v1' && manifest.status === 'COMPLETE_DATA_NOT_TRAINED'
      && Array.isArray(manifest.samples) && manifest.samples.length > 0, 'Invalid relation dataset manifest');
    const requiredSources = [...new Set([...SOURCES, ...trainingExtras])];
    check(receipt.source_hashes && isDeepStrictEqual(Object.keys(receipt.source_hashes).sort(), requiredSources.sort())
      && manifest.source_hashes && SOURCES.every(path => manifest.source_hashes[path] === receipt.source_hashes[path]),
    'Relation source closure mismatch');
    for (const path of requiredSources) {
      const absolute = resolve(root, path), bytes = await readFile(absolute);
      check(sha(bytes) === receipt.source_hashes[path], `Relation training source drift: ${path}`);
      sourceHashes[absolute] = sha(bytes);
    }
    const samples = {};
    for (const item of manifest.samples) {
      check(typeof item.id === 'string' && /^[-a-zA-Z0-9_]{1,100}$/.test(item.id)
        && item.path === `samples/${item.id}.json` && hex(item.sha256) && !Object.hasOwn(samples, item.id),
      'Invalid relation sample record');
      const path = resolve(dirname(paths.datasetManifestPath), item.path), bytes = await readFile(path);
      check(sha(bytes) === item.sha256, 'Relation sample drift');
      samples[item.id] = item.sha256; sourceHashes[path] = item.sha256;
    }
    check(isDeepStrictEqual(samples, receipt.sample_sha256), 'Relation sample receipt mismatch');
    const verified = await verifyPythonSeal(paths.pythonPath, candidateBytes);
    check(verified.sha256 === sha(candidateBytes) && verified.identity === candidate.identity,
      'Relation candidate seal or identity mismatch');
    for (const [key, bytes] of Object.entries({ candidatePath: candidateBytes, fitReceiptPath: receiptBytes,
      datasetManifestPath: manifestBytes, pythonPath: pythonBytes })) sourceHashes[paths[key]] = sha(bytes);
    byProfile[index] = { candidatePath: paths.candidatePath, candidateSha256: sha(candidateBytes),
      receiptSha256: sha(receiptBytes), manifestSha256: sha(manifestBytes), identity: candidate.identity };
  }
  check(Object.keys(byProfile).length > 0, 'Relation arena requires a qualified candidate profile');
  return { byProfile, sourceHashes };
}

export async function relationDecision(game, profile, index, id, timeoutMs, started, assets) {
  const state = serializeEngineState(game), before = game._captureReplayState(), stateHash = digest(state), selected = assets.byProfile[index];
  check(selected, 'Missing relation candidate identity');
  const workerStart = performance.now(), preparationMs = workerStart - started;
  const worker = new Worker(new URL('./relation-arena-worker-20261118.mjs', import.meta.url), {
    workerData: { state, stateHash, requestId: id, candidatePath: selected.candidatePath, candidateSha256: selected.candidateSha256 },
  });
  let timer;
  try {
    const answer = await new Promise(done => {
      let complete = false;
      const finish = (status, message = null) => { if (!complete) { complete = true; clearTimeout(timer); done({ status, message }); } };
      timer = setTimeout(() => finish('timeout'), Math.max(0, timeoutMs - (performance.now() - started)));
      worker.on('message', message => finish('result', message));
      worker.on('error', error => finish('error', String(error)));
      worker.on('exit', code => finish('error', `worker exit ${code}`));
    });
    const returnedMs = performance.now() - started, workerMs = performance.now() - workerStart;
    const validationStart = performance.now();
    const timing = () => ({ preparationMs, returnedMs, workerMs, validationMs: performance.now() - validationStart });
    if (answer.status !== 'result' || returnedMs > timeoutMs) return { status: answer.status === 'result' ? 'timeout' : answer.status,
      ...timing(), detail: answer.message ?? null };
    const m = answer.message;
    const evidence = { ...m, receiptSha256: selected.receiptSha256, manifestSha256: selected.manifestSha256,
      candidateIdentity: selected.identity, tieBreak: 'lowest-native-index-pass-last' };
    const type = m?.point === null ? 'pass' : 'move';
    if (digest(serializeEngineState(game)) !== stateHash || !validEvidence(game, { type, point: m?.point, workerEvidence: evidence }, id, selected)
        || digest(serializeEngineState(game)) !== stateHash)
      return { status: 'identity-error', ...timing(), detail: 'Relation worker identity or action mismatch' };
    return { status: 'action', type, point: m.point, ...timing(), workerEvidence: evidence };
  } finally {
    clearTimeout(timer); await worker.terminate();
    check(isDeepStrictEqual(game._captureReplayState(), before), 'Relation decision changed live engine state');
  }
}
function validEvidence(game, action, id, selected) {
  const m = action.workerEvidence, n = game.validPositions.length;
  if (!m || m.requestId !== id || m.actor !== game.currentPlayer || m.stateHash !== digest(serializeEngineState(game))
      || m.candidateSha256 !== selected.candidateSha256 || m.receiptSha256 !== selected.receiptSha256
      || m.manifestSha256 !== selected.manifestSha256 || m.candidateIdentity !== selected.identity
      || m.tieBreak !== 'lowest-native-index-pass-last' || !hex(m.legalMaskSha256) || !hex(m.logitsSha256)
      || !Number.isInteger(m.selectedIndex) || m.selectedIndex < 0 || m.selectedIndex > n
      || !isDeepStrictEqual(m.point, action.point)) return false;
  const legal = Array(n + 1).fill(false);
  for (const move of game.getLegalMoves()) {
    const index = game._keyToIdx.get(move.point.join(','));
    if (!Number.isInteger(index) || index < 0 || index >= n || legal[index]) return false;
    legal[index] = true;
  }
  legal[n] = true;
  if (digest(legal) !== m.legalMaskSha256 || !legal[m.selectedIndex]) return false;
  if (m.selectedIndex === n) return action.type === 'pass' && action.point === null;
  return action.type === 'move' && isDeepStrictEqual(action.point, game.validPositions[m.selectedIndex]);
}
export function verifyRelationReplay(game, action, id, index, assets) {
  const before = game._captureReplayState();
  check(assets.byProfile[index] && validEvidence(game, action, id, assets.byProfile[index]), 'Corrupt relation action evidence');
  check(isDeepStrictEqual(game._captureReplayState(), before), 'Relation replay changed live engine state');
}
