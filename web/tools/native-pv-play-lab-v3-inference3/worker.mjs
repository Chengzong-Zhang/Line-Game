import { LAB_CONFIG } from './config.mjs';
import { nativePvPlayDecision } from './decision.mjs';
import { createPinnedTrainedNativePolicyValueReferenceV3 } from '../native-policy-value-trained-inference-v3.mjs';
import { requireLabConfig, requireLabRequest, requireCandidateMetadata, searchTimeBeforeDeadline } from './budget.mjs';

const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
  .map(value => value.toString(16).padStart(2, '0')).join('');
const jsonDigest = value => digest(new TextEncoder().encode(JSON.stringify(value)));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const epochNow = () => performance.timeOrigin + performance.now();
let referencePromise, busy = false;

async function loadReference() {
  requireLabConfig(LAB_CONFIG);
  const response = await fetch(new URL(LAB_CONFIG.candidateURL, import.meta.url));
  check(response.ok, 'Candidate fetch failed');
  const raw = new Uint8Array(await response.arrayBuffer());
  const reference = await createPinnedTrainedNativePolicyValueReferenceV3(raw, LAB_CONFIG.candidateSha256);
  requireCandidateMetadata(LAB_CONFIG, reference.metadata);
  check(reference.metadata.reference_version === 3, 'Wrong inference reference version');
  return reference;
}

self.onmessage = async event => {
  const request = event.data;
  if (busy) { self.postMessage({ type: 'ERROR', requestId: request?.requestId, error: 'Worker already computing' }); return; }
  busy = true;
  try {
    const s = LAB_CONFIG?.search;
    requireLabRequest(LAB_CONFIG, request);
    check(await jsonDigest(request.serializedState) === request.stateSha256, 'State hash mismatch');
    referencePromise ??= loadReference();
    const reference = await referencePromise;
    // The deadline covers host queuing, loading, search, acceptance and paint.
    // Reserve time for returning the result and the host's final native checks.
    const searchTime = searchTimeBeforeDeadline(request.deadlineEpochMs, epochNow());
    const result = nativePvPlayDecision(reference, request.serializedState, s, searchTime);
    check(result.searchStats.root_state_sha256 === request.stateSha256
      && result.currentPlayer === request.serializedState.currentPlayer && epochNow() < request.deadlineEpochMs,
    'Expired or mismatched search result');
    const legalMaskSha256 = await jsonDigest(result.legal);
    check(epochNow() < request.deadlineEpochMs, 'Expired search result');
    self.postMessage({ type:'RESULT', requestId:request.requestId, stateSha256:request.stateSha256,
      candidateSha256:LAB_CONFIG.candidateSha256, positionRevision:result.positionRevision,
      rulesVersion:result.rulesVersion, protectionRule:result.protectionRule, currentPlayer:result.currentPlayer,
      rootStateIdentity:result.rootStateIdentity, point:result.point, selectedIndex:result.selectedIndex,
      legalMaskSha256, decisionSource:result.decisionSource, searchStats:result.searchStats });
  } catch (error) {
    self.postMessage({ type:'ERROR', requestId:request?.requestId, error:String(error?.message ?? error) });
  } finally { busy = false; }
};
