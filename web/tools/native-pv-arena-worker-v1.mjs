// One isolated arena action; the parent owns the hard timeout and terminates us.
import { parentPort, workerData } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { parsePythonCandidateEnvelope } from './python-candidate-envelope-v1.mjs';
import { createPinnedTrainedNativePolicyValueReference } from './native-policy-value-trained-inference-v1.mjs';
import { createNativePolicyValueSearchEvaluator } from './native-policy-value-search-evaluator-v1.mjs';
import { searchNativePolicyValue } from './native-policy-value-search-v1.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const check = (ok, message) => { if (!ok) throw Error(message); };
const bytes = new Uint8Array(await readFile(workerData.candidatePath));
parsePythonCandidateEnvelope(bytes, workerData.candidateSha256);
const reference = await createPinnedTrainedNativePolicyValueReference(bytes, workerData.candidateSha256);
check(reference.metadata.identity === workerData.identity && reference.metadata.test_only === workerData.testOnly,
  'Candidate metadata changed');
const engine = engineFromTrainingState(workerData.state);
const stateHash = digest(serializeEngineState(engine));
check(stateHash === workerData.stateHash && engine.currentPlayer === workerData.actor, 'Worker state or actor mismatch');
const evaluator = createNativePolicyValueSearchEvaluator(reference, { testOnly: workerData.testOnly });
const remaining = Math.max(0, workerData.deadline - performance.now());
const timeMs = Math.min(workerData.search.searchTimeMs, remaining);
const result = searchNativePolicyValue(engine, evaluator, {
  testOnly: workerData.testOnly, maxSimulations: workerData.search.maxSimulations,
  maxNodes: workerData.search.maxNodes, maxDepth: workerData.search.maxDepth,
  timeMs, proofTimeMs: Math.min(workerData.search.proofTimeMs, timeMs),
  cPuct: workerData.search.cPuct, priorMix: workerData.search.priorMix,
  forceRootCoverage: workerData.search.maxSimulations > 0,
  proveLeafPassWins: workerData.search.maxSimulations > 0,
});
check(digest(serializeEngineState(engine)) === stateHash && engine.currentPlayer === workerData.actor,
  'Search changed native state');
parentPort.postMessage({ requestId: workerData.requestId, stateHash, actor: engine.currentPlayer,
  candidateSha256: workerData.candidateSha256, candidateIdentity: reference.metadata.identity, search: result });
