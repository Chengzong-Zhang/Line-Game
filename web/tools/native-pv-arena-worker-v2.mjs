// Offline-only worker: one pinned evaluator, a fresh engine and search per request.
import { parentPort, workerData } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { parsePythonCandidateEnvelope } from './python-candidate-envelope-v1.mjs';
import { createPinnedTrainedNativePolicyValueReferenceV2 } from './native-policy-value-trained-inference-v2.mjs';
import { createNativePolicyValueSearchEvaluator } from './native-policy-value-search-evaluator-v1.mjs';
import { searchNativePolicyValue } from './native-policy-value-search-v1.mjs';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const initStart = performance.now();
const bytes = new Uint8Array(await readFile(workerData.candidatePath));
const readEnd = performance.now();
const envelope = parsePythonCandidateEnvelope(bytes, workerData.candidateSha256);
const envelopeEnd = performance.now();
const reference = await createPinnedTrainedNativePolicyValueReferenceV2(bytes, workerData.candidateSha256);
check(reference.metadata.identity === workerData.identity && reference.metadata.test_only === workerData.testOnly
  && envelope.body.identity === workerData.identity, 'Candidate metadata changed');
const evaluator = createNativePolicyValueSearchEvaluator(reference, { testOnly: workerData.testOnly });
const initEnd = performance.now();
const model = { sessionId: workerData.sessionId, candidateSha256: workerData.candidateSha256,
  candidateIdentity: reference.metadata.identity, testOnly: workerData.testOnly,
  embeddedBodySha256: envelope.embedded_body_sha256 };
parentPort.postMessage({ type: 'ready', ...model, times: { initMs: initEnd - initStart,
  readMs: readEnd - initStart, envelopeMs: envelopeEnd - readEnd, referenceMs: initEnd - envelopeEnd } });

parentPort.on('message', message => {
  const start = performance.now();
  check(message?.type === 'search' && message.sessionId === workerData.sessionId
    && Number.isFinite(message.deadline) && start < message.deadline, 'Invalid or expired request');
  const engine = engineFromTrainingState(message.state);
  const engineEnd = performance.now();
  const stateHash = digest(serializeEngineState(engine));
  check(stateHash === message.stateHash && engine.currentPlayer === message.actor, 'Worker state or actor mismatch');
  const remaining = message.deadline - performance.now();
  check(remaining > 0, 'Worker request deadline exceeded');
  const spec = message.search;
  const timeMs = Math.min(spec.searchTimeMs, remaining);
  const searchStart = performance.now();
  const result = searchNativePolicyValue(engine, evaluator, {
    testOnly: workerData.testOnly, maxSimulations: spec.maxSimulations,
    maxNodes: spec.maxNodes, maxDepth: spec.maxDepth, timeMs,
    proofTimeMs: Math.min(spec.proofTimeMs, timeMs), cPuct: spec.cPuct, priorMix: spec.priorMix,
    forceRootCoverage: spec.maxSimulations > 0, proveLeafPassWins: spec.maxSimulations > 0,
  });
  const searchEnd = performance.now();
  check(digest(serializeEngineState(engine)) === stateHash && engine.currentPlayer === message.actor,
    'Search changed native state');
  const end = performance.now();
  check(end < message.deadline, 'Worker request deadline exceeded');
  parentPort.postMessage({ type: 'result', ...model, requestId: message.requestId, stateHash,
    actor: message.actor, searchSpec: spec, search: result,
    times: { engineMs: engineEnd - start, beforeSearchMs: searchStart - engineEnd,
      searchMs: searchEnd - searchStart, validationMs: end - searchEnd, totalMs: end - start } });
});
