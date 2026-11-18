// Future isolated g5 engineering fixture. Requires a separately supplied test-only trained candidate.
// This is not a training, complete-game, strength, or product-admission result.
import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { prepareNativePvAssets, nativePvDecision, verifyNativePvReplay } from './native-pv-arena-adapter-v1.mjs';

const [candidatePath, candidateSha256] = process.argv.slice(2);
assert(isAbsolute(candidatePath ?? '') && /^[a-f0-9]{64}$/.test(candidateSha256 ?? ''),
  'Supply an absolute test-only g5 candidate path and its independently pinned SHA-256');
const profile = { strategy: 'native-pv-puct-v1', candidatePath, candidateSha256, testOnly: true,
  timeLimitMs: 10000, searchTimeMs: 0, maxSimulations: 0, maxNodes: 8, maxDepth: 2,
  cPuct: 1, priorMix: 0, proofTimeMs: 0 };
const assets = await prepareNativePvAssets({ profiles: [profile] });
const game = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1',
  startPlayer: 'BLACK', deferTerritoryUpdates: true });
const before = serializeEngineState(game);
const decision = await nativePvDecision(game, profile, 0, 'g5-zero', 10000, performance.now(), assets);
assert.equal(decision.status, 'action');
assert.equal(decision.workerEvidence.search.decision_source, 'LEGAL_FALLBACK');
assert.equal(decision.workerEvidence.search.budget.simulations, 0);
assert(decision.workerEvidence.search.roots.every(root => root.visits === 0));
verifyNativePvReplay(game, decision, 'g5-zero', 0, profile, assets);
const corrupt = structuredClone(decision);
corrupt.workerEvidence.search.roots[0].visits++;
assert.throws(() => verifyNativePvReplay(game, corrupt, 'g5-zero', 0, profile, assets), /Corrupt native PUCT/);
assert.throws(() => verifyNativePvReplay(game, decision, 'wrong-id', 0, profile, assets), /Corrupt native PUCT/);
const priorProfile = { ...profile, searchTimeMs: 1000 };
const prior = await nativePvDecision(game, priorProfile, 0, 'g5-prior', 10000, performance.now(), assets);
assert.equal(prior.status, 'action');
assert.equal(prior.workerEvidence.search.decision_source, 'PRIORS_FALLBACK');
assert.equal(prior.workerEvidence.search.budget.simulations, 0);
assert(prior.workerEvidence.search.roots.every(root => root.visits === 0));
assert.equal(prior.modelSource.kind, 'native-policy-prior-only');
verifyNativePvReplay(game, prior, 'g5-prior', 0, priorProfile, assets);
const timeout = await nativePvDecision(game, profile, 0, 'expired', 10000, performance.now() - 10001, assets);
assert.equal(timeout.status, 'timeout');
assert.deepEqual(serializeEngineState(game), before);
console.log(JSON.stringify({ status: 'PASS', scope: 'test-only g5 adapter, zero visits, replay, and expired budget' }));
