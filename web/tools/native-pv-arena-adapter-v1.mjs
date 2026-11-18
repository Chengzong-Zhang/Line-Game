// Offline-only adapter: a pinned candidate and approximate search are not product admission.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Worker } from 'node:worker_threads';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { parsePythonCandidateEnvelope } from './python-candidate-envelope-v1.mjs';
import { createPinnedTrainedNativePolicyValueReference } from './native-policy-value-trained-inference-v1.mjs';

const check = (ok, message) => { if (!ok) throw Error(message); };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const fields = ['strategy', 'candidatePath', 'candidateSha256', 'testOnly', 'timeLimitMs', 'searchTimeMs',
  'maxSimulations', 'maxNodes', 'maxDepth', 'cPuct', 'priorMix', 'proofTimeMs'];
const searchFields = ['searchTimeMs', 'maxSimulations', 'maxNodes', 'maxDepth', 'cPuct', 'priorMix', 'proofTimeMs'];
const searchSpec = profile => Object.fromEntries(searchFields.map(key => [key, profile[key]]));
const modelSource = (selected, profile) => ({ kind: profile.maxSimulations === 0 && profile.proofTimeMs === 0
  ? 'native-policy-prior-only' : 'native-puct-policy-and-learned-value', candidateSha256: selected.candidateSha256,
  identity: selected.identity, embeddedBodySha256: selected.embeddedBodySha256, step: selected.step,
  mode: selected.mode, testOnly: selected.testOnly, runtimeAdmitted: false,
  limitation: 'Raw pin and embedded-byte integrity only; fit provenance and strength are not independently verified.' });

export function validNativePvProfile(p) {
  return p && typeof p === 'object' && !Array.isArray(p) && Object.keys(p).length === fields.length
    && fields.every(key => Object.hasOwn(p, key)) && p.strategy === 'native-pv-puct-v1'
    && typeof p.candidatePath === 'string' && isAbsolute(p.candidatePath) && hex(p.candidateSha256)
    && typeof p.testOnly === 'boolean' && Number.isInteger(p.timeLimitMs) && p.timeLimitMs >= 25 && p.timeLimitMs <= 10000
    && Number.isFinite(p.searchTimeMs) && p.searchTimeMs >= 0 && p.searchTimeMs <= p.timeLimitMs
    && Number.isInteger(p.maxSimulations) && p.maxSimulations >= 0 && p.maxSimulations <= 10000
    && Number.isInteger(p.maxNodes) && p.maxNodes >= 1 && p.maxNodes <= 10000
    && Number.isInteger(p.maxDepth) && p.maxDepth >= 1 && p.maxDepth <= 1000
    && Number.isFinite(p.cPuct) && p.cPuct > 0 && p.cPuct <= 100
    && Number.isFinite(p.priorMix) && p.priorMix >= 0 && p.priorMix <= 1
    && Number.isFinite(p.proofTimeMs) && p.proofTimeMs >= 0 && p.proofTimeMs <= p.searchTimeMs;
}

export async function prepareNativePvAssets(config) {
  const byProfile = {}, sourceHashes = {};
  for (const [index, profile] of config.profiles.entries()) {
    if (profile.strategy !== 'native-pv-puct-v1') continue;
    check(validNativePvProfile(profile), 'Invalid native policy/value profile');
    const path = resolve(profile.candidatePath), bytes = new Uint8Array(await readFile(path));
    const envelope = parsePythonCandidateEnvelope(bytes, profile.candidateSha256);
    const reference = await createPinnedTrainedNativePolicyValueReference(bytes, profile.candidateSha256);
    check(reference.metadata.test_only === profile.testOnly && reference.metadata.identity === envelope.body.identity,
      'Candidate scope or identity mismatch');
    sourceHashes[path] = profile.candidateSha256;
    byProfile[index] = { candidatePath: path, candidateSha256: profile.candidateSha256,
      identity: reference.metadata.identity, testOnly: profile.testOnly, size: reference.metadata.size,
      embeddedBodySha256: envelope.embedded_body_sha256, step: reference.metadata.step, mode: reference.metadata.mode };
  }
  check(Object.keys(byProfile).length > 0, 'Native policy/value candidate profile required');
  return { byProfile, sourceHashes };
}

function validEvidence(game, action, id, profile, selected) {
  const m = action.workerEvidence, s = m?.search, b = s?.budget, n = game.validPositions.length;
  if (!validNativePvProfile(profile) || !m || !selected || m.requestId !== id || m.actor !== game.currentPlayer
      || profile.candidateSha256 !== selected.candidateSha256 || resolve(profile.candidatePath) !== selected.candidatePath
      || profile.testOnly !== selected.testOnly
      || m.stateHash !== digest(serializeEngineState(game)) || m.candidateSha256 !== selected.candidateSha256
      || m.candidateIdentity !== selected.identity || m.embeddedBodySha256 !== selected.embeddedBodySha256
      || !isDeepStrictEqual(m.searchSpec, searchSpec(profile)) || game.gridSize !== selected.size
      || s?.schema !== 'lifeline-native-policy-value-search-v1' || s.root_state_sha256 !== m.stateHash
      || s.root_player !== m.actor || s.test_only !== profile.testOnly || s.runtime_admitted !== false
      || s.policy_mask !== false || s.policy_target !== null || !Array.isArray(s.roots) || !b
      || !Array.isArray(s.legal_mask) || s.legal_mask.length !== n + 1
      || !Number.isInteger(s.selected_index) || s.selected_index < 0 || s.selected_index > n
      || !isDeepStrictEqual(s.selected_action, { type: action.type, point: action.point })) return false;
  const legal = Array(n + 1).fill(false);
  for (const move of game.getLegalMoves()) {
    const i = game._keyToIdx.get(move.point.join(','));
    if (!Number.isInteger(i) || i < 0 || i >= n || legal[i]) return false;
    legal[i] = true;
  }
  legal[n] = true;
  if (!isDeepStrictEqual(s.legal_mask, legal) || !legal[s.selected_index]
      || (s.selected_index === n ? action.type !== 'pass' || action.point !== null
        : action.type !== 'move' || !isDeepStrictEqual(action.point, game.validPositions[s.selected_index]))) return false;
  const indices = legal.flatMap((allowed, i) => allowed ? [i] : []);
  if (s.roots.length !== indices.length || !s.roots.every((r, j) => r.index === indices[j]
      && isDeepStrictEqual(r.action, r.index === n ? { type: 'pass', point: null }
        : { type: 'move', point: game.validPositions[r.index] })
      && (r.prior === null || (Number.isFinite(r.prior) && r.prior >= 0 && r.prior <= 1))
      && Number.isInteger(r.visits) && r.visits >= 0 && Number.isFinite(r.valueSum)
      && Math.abs(r.valueSum) <= r.visits + 1e-9
      && Number.isInteger(r.network_leaves) && r.network_leaves >= 0
      && Number.isInteger(r.terminal_leaves) && r.terminal_leaves >= 0
      && Number.isInteger(r.proven_leaves) && r.proven_leaves >= 0
      && r.network_leaves + r.terminal_leaves + r.proven_leaves === r.visits)) return false;
  const visits = s.roots.reduce((sum, r) => sum + r.visits, 0);
  if (!Number.isInteger(b.simulations) || b.simulations !== visits || b.simulations > profile.maxSimulations
      || b.maxSimulations !== profile.maxSimulations || b.maxNodes !== profile.maxNodes || b.maxDepth !== profile.maxDepth
      || b.cPuct !== profile.cPuct || b.priorMix !== profile.priorMix
      || !Number.isFinite(b.timeMs) || b.timeMs < 0 || b.timeMs > profile.searchTimeMs
      || b.proofTimeMs !== Math.min(profile.proofTimeMs, b.timeMs)
      || b.forceRootCoverage !== (profile.maxSimulations > 0)
      || b.proveLeafPassWins !== (profile.maxSimulations > 0)
      || b.rootLegalActions !== indices.length
      || b.rootVisitedActions !== s.roots.filter(r => r.visits > 0).length
      || b.rootCoverageComplete !== (b.rootVisitedActions === indices.length)
      || !Number.isInteger(b.nodes) || b.nodes < 1 || b.nodes > profile.maxNodes
      || !Number.isInteger(b.depthLimited) || b.depthLimited < 0 || b.depthLimited > visits
      || !Number.isInteger(b.nodeLimited) || b.nodeLimited < 0 || b.nodeLimited > visits
      || !Number.isFinite(b.elapsedMs) || b.elapsedMs < 0 || typeof b.timedOut !== 'boolean'
      || b.clock !== 'performance.now' || b.deadline !== 'cooperative; native operations can overrun') return false;
  const selectedRoot = s.roots.find(r => r.index === s.selected_index);
  if (s.decision_source === 'PUCT_APPROX_VISITS') {
    if (!visits || s.roots.reduce((best, row) => row.visits > best.visits ? row : best).index !== s.selected_index) return false;
  } else if (s.decision_source === 'PRIORS_FALLBACK') {
    if (visits || s.roots.some(r => r.prior === null)
        || s.roots.reduce((best, row) => row.prior > best.prior ? row : best).index !== s.selected_index) return false;
  } else if (s.decision_source === 'LEGAL_FALLBACK') {
    if (visits || s.selected_index !== indices[0] || s.roots.some(r => r.prior !== null)) return false;
  } else if (s.decision_source === 'IMMEDIATE_NATURAL_WIN') {
    if (visits || s.proof?.kind !== 'IMMEDIATE_NATURAL_WIN' || s.proof.winning_index !== s.selected_index) return false;
  } else return false;
  return !!selectedRoot;
}

export async function nativePvDecision(game, profile, index, id, timeoutMs, started, assets) {
  check(validNativePvProfile(profile) && profile.timeLimitMs === timeoutMs, 'Invalid native PUCT budget');
  const state = serializeEngineState(game), before = game._captureReplayState(), stateHash = digest(state);
  const selected = assets.byProfile[index];
  check(selected && selected.candidateSha256 === profile.candidateSha256 && selected.testOnly === profile.testOnly
    && selected.size === game.gridSize, 'Missing or incompatible pinned candidate');
  const workerStart = performance.now(), preparationMs = workerStart - started;
  if (preparationMs >= timeoutMs) return { status: 'timeout', preparationMs, returnedMs: preparationMs,
    workerMs: 0, validationMs: 0, detail: 'Response budget expired before worker start' };
  const worker = new Worker(new URL('./native-pv-arena-worker-v1.mjs', import.meta.url), { workerData: {
    state, stateHash, actor: game.currentPlayer, requestId: id, candidatePath: selected.candidatePath,
    candidateSha256: selected.candidateSha256, identity: selected.identity, testOnly: profile.testOnly,
    search: searchSpec(profile), deadline: started + timeoutMs,
  } });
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
    const m = answer.message, search = m?.search;
    const evidence = { ...m, embeddedBodySha256: selected.embeddedBodySha256, searchSpec: searchSpec(profile) };
    const action = { type: search?.selected_action?.type, point: search?.selected_action?.point, workerEvidence: evidence };
    if (digest(serializeEngineState(game)) !== stateHash || !validEvidence(game, action, id, profile, selected)
        || digest(serializeEngineState(game)) !== stateHash)
      return { status: 'identity-error', ...timing(), detail: 'Native PUCT worker identity or action mismatch' };
    return { status: 'action', type: action.type, point: action.point, ...timing(), workerEvidence: evidence,
      searchStats: { source: search.decision_source, budget: search.budget },
      modelSource: modelSource(selected, profile) };
  } finally {
    clearTimeout(timer); await worker.terminate();
    check(isDeepStrictEqual(game._captureReplayState(), before), 'Native PUCT decision changed live engine state');
  }
}

export function verifyNativePvReplay(game, action, id, index, profile, assets) {
  const before = game._captureReplayState();
  check(validEvidence(game, action, id, profile, assets.byProfile[index]), 'Corrupt native PUCT action evidence');
  const evidence = action.workerEvidence;
  check(isDeepStrictEqual(action.searchStats, { source: evidence.search.decision_source, budget: evidence.search.budget })
    && isDeepStrictEqual(action.modelSource, modelSource(assets.byProfile[index], profile)),
  'Corrupt native PUCT attribution');
  check(isDeepStrictEqual(game._captureReplayState(), before), 'Native PUCT replay changed live engine state');
}
