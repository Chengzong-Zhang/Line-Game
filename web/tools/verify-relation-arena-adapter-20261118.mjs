// Synthetic g11 adapter fixture only: no trained candidate or strength claim.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { prepareRelationAssets, relationDecision, verifyRelationReplay } from './relation-arena-adapter-20261118.mjs';
import { sealed } from './neural-posttraining-data-v2.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const base = resolve('working/tmp/high-level-ai-20261117/arena');
await mkdir(base, { recursive: true });
const dir = await mkdtemp(resolve(base, 'relation-adapter-fixture-'));
const candidatePath = resolve(dir, 'synthetic-candidate.json');
const receiptPath = resolve(dir, 'unqualified-receipt.json'), manifestPath = resolve(dir, 'manifest.json');
const matrix = (n, m) => Array.from({ length: n }, () => Array(m).fill(0));
const vector = n => Array(n).fill(0);
const weights = { 'input.weight': matrix(64, 13), 'input.bias': vector(64),
  'point1.weight': matrix(64, 145), 'point1.bias': vector(64), 'point2.weight': matrix(1, 64), 'point2.bias': [0],
  'pass1.weight': matrix(64, 81), 'pass1.bias': vector(64), 'pass2.weight': matrix(1, 64), 'pass2.bias': [0] };
for (let layer = 0; layer < 2; layer++) {
  weights[`selfs.${layer}.weight`] = matrix(64, 64); weights[`selfs.${layer}.bias`] = vector(64);
  for (let relation = 0; relation < 3; relation++) weights[`relations.${layer}.${relation}.weight`] = matrix(64, 64);
}
const candidate = { schema: 'lifeline-defensive-relation-policy-v1', runtime_admitted: false, size: 11, weights };
const writeCandidate = async () => {
  const bytes = Buffer.from(JSON.stringify({ body: candidate, sha256: 'not-a-qualified-candidate' }));
  await writeFile(candidatePath, bytes); return sha(bytes);
};
await writeFile(receiptPath, JSON.stringify(sealed({ status: 'NOT_QUALIFIED' })));
await writeFile(manifestPath, '{}');
const profile = { strategy: 'relation-policy-g11-v1', timeLimitMs: 10000, candidatePath,
  fitReceiptPath: receiptPath, datasetManifestPath: manifestPath, pythonPath: process.execPath };
let candidateSha256 = await writeCandidate();
await assert.rejects(prepareRelationAssets({ profiles: [profile] }), /Unqualified or mismatched relation fit/);
const assets = () => ({ byProfile: { 0: { candidatePath, candidateSha256, receiptSha256: 'a'.repeat(64),
  manifestSha256: 'b'.repeat(64), identity: 'synthetic-only' } } });
const engine = new GameEngine({ gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', protectionRule: 'duel-first-unprotected-v1', deferTerritoryUpdates: true });
const before = serializeEngineState(engine);
const start = performance.now();
const tie = await relationDecision(engine, profile, 0, 'tie', 10000, start, assets());
assert.equal(tie.status, 'action'); assert.equal(tie.type, 'move');
const first = engine.getLegalMoves().map(move => engine._keyToIdx.get(move.point.join(','))).sort((a, b) => a - b)[0];
assert.equal(tie.workerEvidence.selectedIndex, first);
verifyRelationReplay(engine, tie, 'tie', 0, assets());
assert.throws(() => verifyRelationReplay(engine, { ...tie, point: [99, 99] }, 'tie', 0, assets()), /Corrupt relation/);
assert.deepEqual(serializeEngineState(engine), before);
weights['pass2.bias'][0] = 1; candidateSha256 = await writeCandidate();
const pass = await relationDecision(engine, profile, 0, 'pass', 10000, performance.now(), assets());
assert.equal(pass.status, 'action'); assert.equal(pass.type, 'pass'); assert.equal(pass.point, null);
assert.equal(pass.workerEvidence.selectedIndex, engine.validPositions.length);
verifyRelationReplay(engine, pass, 'pass', 0, assets());
assert.deepEqual(serializeEngineState(engine), before);
const badAssets = assets(); badAssets.byProfile[0].candidateSha256 = 'f'.repeat(64);
const drift = await relationDecision(engine, profile, 0, 'drift', 10000, performance.now(), badAssets);
assert.equal(drift.status, 'error'); assert.deepEqual(serializeEngineState(engine), before);
console.log(JSON.stringify({ status: 'PASS', scope: 'synthetic g11 adapter fixture, not a qualified fit or strength result' }));
