// Shared by the v2 builder and browser worker. These are upper bounds, not
// a promise that a given device completes every requested simulation.
export const PLAY_SEARCH = Object.freeze({ timeMs: 7500, maxSimulations: 1024,
  maxNodes: 2048, maxDepth: 16, proofTimeMs: 75, cPuct: 1.4, priorMix: 0.05 });
export const RETURN_RESERVE_MS = 750;
const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const check = (ok, message) => { if (!ok) throw new Error(message); };

export function requireLabConfig(config) {
  check(config?.kind === 'native-policy-value-search' && hex(config.candidateSha256)
    && hex(config.candidateIdentity) && config.candidateURL === '../../assets/candidate.json',
  'Invalid lab configuration');
  check(config.search && Object.keys(PLAY_SEARCH).every(key => config.search[key] === PLAY_SEARCH[key]),
    'Invalid lab search configuration');
}
export function requireLabRequest(config, request) {
  requireLabConfig(config);
  check(request?.type === 'COMPUTE' && request.requestId != null && hex(request.stateSha256)
    && request.candidateSha256 === config.candidateSha256 && Number.isFinite(request.deadlineEpochMs),
  'Invalid compute request');
}
export function requireCandidateMetadata(config, metadata) {
  requireLabConfig(config);
  check(metadata?.identity === config.candidateIdentity && metadata.size === 11
    && metadata.test_only === false && metadata.runtime_admitted === false,
  'Candidate identity or scope mismatch');
}
export function searchTimeBeforeDeadline(deadlineEpochMs, nowEpochMs) {
  check(Number.isFinite(deadlineEpochMs) && Number.isFinite(nowEpochMs), 'Invalid deadline');
  const remaining = deadlineEpochMs - nowEpochMs - RETURN_RESERVE_MS;
  check(remaining > 0, 'Insufficient time remains for search');
  return Math.min(PLAY_SEARCH.timeMs, remaining);
}
