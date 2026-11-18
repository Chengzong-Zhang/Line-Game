import { LAB_CONFIG } from './config.mjs';
import { nativePvPlayDecision } from './decision.mjs';
import { createPinnedTrainedNativePolicyValueReference } from '../native-policy-value-trained-inference-v1.mjs';

const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
  .map(value => value.toString(16).padStart(2, '0')).join('');
const jsonDigest = value => digest(new TextEncoder().encode(JSON.stringify(value)));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const epochNow = () => performance.timeOrigin + performance.now();
let referencePromise, busy = false;

async function loadReference() {
  check(LAB_CONFIG?.kind === 'native-policy-value-search' && hex(LAB_CONFIG.candidateSha256)
    && hex(LAB_CONFIG.candidateIdentity) && LAB_CONFIG.candidateURL === '../../assets/candidate.json',
  'Invalid lab configuration');
  const response = await fetch(new URL(LAB_CONFIG.candidateURL, import.meta.url));
  check(response.ok, 'Candidate fetch failed');
  const raw = new Uint8Array(await response.arrayBuffer());
  const reference = await createPinnedTrainedNativePolicyValueReference(raw, LAB_CONFIG.candidateSha256);
  check(reference.metadata.identity === LAB_CONFIG.candidateIdentity && reference.metadata.size === 11
    && reference.metadata.test_only === false && reference.metadata.runtime_admitted === false,
  'Candidate identity or scope mismatch');
  return reference;
}

self.onmessage = async event => {
  const request = event.data;
  if (busy) { self.postMessage({ type: 'ERROR', requestId: request?.requestId, error: 'Worker already computing' }); return; }
  busy = true;
  try {
    const s = LAB_CONFIG?.search;
    check(s && s.timeMs === 2500 && s.maxSimulations === 64 && s.maxNodes === 64 && s.maxDepth === 12
      && s.proofTimeMs === 75 && s.cPuct === 1.4 && s.priorMix === 0.05, 'Invalid lab search configuration');
    check(request?.type === 'COMPUTE' && request.requestId != null && hex(request.stateSha256)
      && request.candidateSha256 === LAB_CONFIG.candidateSha256 && Number.isFinite(request.deadlineEpochMs),
    'Invalid compute request');
    check(await jsonDigest(request.serializedState) === request.stateSha256, 'State hash mismatch');
    referencePromise ??= loadReference();
    const reference = await referencePromise;
    // The deadline covers host queuing, loading, search, acceptance and paint.
    // Reserve time for returning the result and the host's final native checks.
    const remaining = request.deadlineEpochMs - epochNow() - 750;
    check(remaining > 0, 'Insufficient time remains for search');
    const result = nativePvPlayDecision(reference, request.serializedState, s, Math.min(s.timeMs, remaining));
    check(result.searchStats.root_state_sha256 === request.stateSha256
      && result.currentPlayer === request.serializedState.currentPlayer && epochNow() < request.deadlineEpochMs,
    'Expired or mismatched search result');
    self.postMessage({ type:'RESULT', requestId:request.requestId, stateSha256:request.stateSha256,
      candidateSha256:LAB_CONFIG.candidateSha256, positionRevision:result.positionRevision,
      rulesVersion:result.rulesVersion, protectionRule:result.protectionRule, currentPlayer:result.currentPlayer,
      rootStateIdentity:result.rootStateIdentity, point:result.point, selectedIndex:result.selectedIndex,
      legalMaskSha256:await jsonDigest(result.legal), decisionSource:result.decisionSource, searchStats:result.searchStats });
  } catch (error) {
    self.postMessage({ type:'ERROR', requestId:request?.requestId, error:String(error?.message ?? error) });
  } finally { busy = false; }
};
