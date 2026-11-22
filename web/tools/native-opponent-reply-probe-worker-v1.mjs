// Isolated single-request worker; model modules load only after authorization checks.
import { parentPort, workerData } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const check = (ok, message) => { if (!ok) throw Error(message); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = x => hash(JSON.stringify(x));
const { authorization, unit, input, plan, planHash } = workerData;
check(authorization.plan_sha256 === planHash && Date.now() >= authorization.start_epoch_ms
  && Date.now() < authorization.end_epoch_ms, 'Worker authorization expired');
// Dynamic imports are intentionally after the new-window check.
const [{ serializeEngineState }, { engineFromTrainingState }, { parsePythonCandidateEnvelope },
  { createPinnedTrainedNativePolicyValueReferenceV2 }, { createNativePolicyValueSearchEvaluator },
  { searchNativePolicyValueV2 }] = await Promise.all([
  import('../web前端/AIStateProtocol.js'), import('./defensive-training-data-v1.mjs'),
  import('./python-candidate-envelope-v1.mjs'), import('./native-policy-value-trained-inference-v2.mjs'),
  import('./native-policy-value-search-evaluator-v1.mjs'), import('./native-policy-value-search-v2.mjs')]);
check(Date.now() < authorization.end_epoch_ms, 'Worker authorization expired during initialization');
const bytes = new Uint8Array(await readFile(plan.model.path));
const envelope = parsePythonCandidateEnvelope(bytes, plan.model.sha256);
const reference = await createPinnedTrainedNativePolicyValueReferenceV2(bytes, plan.model.sha256);
check(reference.metadata.identity === plan.model.identity && envelope.body.identity === plan.model.identity
  && reference.metadata.test_only === false, 'Model identity mismatch');
const engine = engineFromTrainingState(input.state);
check(digest(serializeEngineState(engine)) === input.state_sha256 && engine.currentPlayer === input.actor,
  'Input state mismatch');
const evaluator = createNativePolicyValueSearchEvaluator(reference, { testOnly: false });
check(Date.now() < authorization.end_epoch_ms, 'Worker authorization expired before search');
const s = plan.search, started = performance.now();
const result = searchNativePolicyValueV2(engine, evaluator, { testOnly: false,
  maxSimulations: s.maxSimulations, maxNodes: s.maxNodes, maxDepth: s.maxDepth,
  timeMs: s.searchTimeMs, proofTimeMs: s.proofTimeMs, cPuct: s.cPuct, priorMix: s.priorMix,
  forceRootCoverage: true, proveLeafPassWins: true, forceOpponentReplyCoverage: unit.enabled });
check(Date.now() < authorization.end_epoch_ms, 'Worker authorization expired during search');
check(digest(serializeEngineState(engine)) === input.state_sha256, 'Search changed state');
const root = result.opponent_replies.find(x => x.root_index === input.actual_root_index);
const reply = root?.replies.find(x => x.index === input.actual_reply_index);
parentPort.postMessage({ schema: 'lifeline-opponent-reply-probe-worker-result-v1', unit_id: unit.id,
  state_sha256: input.state_sha256, model_sha256: plan.model.sha256, enabled: unit.enabled,
  selected_action: result.selected_action, selected_index: result.selected_index,
  decision_source: result.decision_source, actual_root_index: input.actual_root_index,
  actual_reply_index: input.actual_reply_index,
  actual_reply_visits: reply?.visits ?? null, actual_reply_coverage: root?.status ?? 'NOT_RECORDED',
  opponent_replies: result.opponent_replies, roots: result.roots, budget: result.budget,
  search_wall_ms: performance.now() - started,
  limitation: 'Recorded reply coverage applies to the recorded root; this is no proof of best play or strength.' });
