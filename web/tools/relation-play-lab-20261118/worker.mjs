// Candidate/config belong to this isolated lab, not product routing.
import { LAB_CONFIG } from './config.mjs';
import { relationPlayDecision } from './decision.mjs';

const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
  .map(value => value.toString(16).padStart(2, '0')).join('');
const jsonDigest = value => digest(new TextEncoder().encode(JSON.stringify(value)));
let candidatePromise;
let busy = false;

async function loadCandidate() {
  if (!hex(LAB_CONFIG?.candidateSha256) || !hex(LAB_CONFIG?.candidateIdentity)
    || LAB_CONFIG.candidateURL !== '../../assets/candidate.json') throw new Error('Invalid lab configuration');
  const response = await fetch(new URL(LAB_CONFIG.candidateURL, import.meta.url));
  if (!response.ok) throw new Error('Candidate fetch failed');
  const bytes = await response.arrayBuffer();
  if (await digest(bytes) !== LAB_CONFIG.candidateSha256) throw new Error('Candidate hash mismatch');
  const candidate = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)).body;
  if (candidate?.schema !== 'lifeline-defensive-relation-policy-v1' || candidate.runtime_admitted !== false
    || candidate.identity !== LAB_CONFIG.candidateIdentity || candidate.size !== 11
    || candidate.status !== 'FIT_PENDING_SOURCE_RECEIPT_AND_STRENGTH_VERIFICATION'
    || candidate.config?.architecture !== 'relation-policy-g11-v1' || candidate.config.testOnly !== false)
    throw new Error('Candidate identity or scope mismatch');
  return candidate;
}

self.onmessage = async event => {
  const request = event.data;
  if (busy) {
    self.postMessage({ type: 'ERROR', requestId: request?.requestId, error: 'Worker already computing' });
    return;
  }
  busy = true;
  try {
    if (!request || request.type !== 'COMPUTE' || request.requestId == null
      || !hex(request.stateSha256) || request.candidateSha256 !== LAB_CONFIG?.candidateSha256)
      throw new Error('Invalid compute request');
    if (await jsonDigest(request.serializedState) !== request.stateSha256) throw new Error('State hash mismatch');
    candidatePromise ??= loadCandidate();
    const candidate = await candidatePromise;
    const result = relationPlayDecision(candidate, request.serializedState);
    self.postMessage({ type: 'RESULT', requestId: request.requestId, stateSha256: request.stateSha256,
      candidateSha256: LAB_CONFIG.candidateSha256, positionRevision: result.positionRevision,
      rulesVersion: result.rulesVersion, protectionRule: result.protectionRule, currentPlayer: result.currentPlayer,
      rootStateIdentity: result.rootStateIdentity, point: result.point, selectedIndex: result.selectedIndex,
      legalMaskSha256: await jsonDigest(result.legal), logitsSha256: await jsonDigest(result.logits) });
  } catch (error) {
    self.postMessage({ type: 'ERROR', requestId: request?.requestId, error: String(error?.message ?? error) });
  } finally {
    busy = false;
  }
};
