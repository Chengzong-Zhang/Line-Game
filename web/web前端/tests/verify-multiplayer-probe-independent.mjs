import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GameEngine } from '../GameEngine.js';
import { saveState } from '../AIEngine.js';
import { isolatedSearchEngine, fastPolicyCandidates } from '../MultiplayerSearch.js';
import { visitProbePolicyCandidates, probePolicyCandidates } from '../../tools/experiments/MultiplayerProbeCandidates.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const files = ['../GameEngine.js', '../AIEngine.js', '../MultiplayerSearch.js',
  '../../tools/experiments/MultiplayerProbeCandidates.mjs', './verify-multiplayer-probe-independent.mjs'];
const hashes = Object.fromEntries(await Promise.all(files.map(async file => [file, sha(await readFile(new URL(file, import.meta.url)))])));
const capture = e => ({ entries: Object.entries(e), values: Object.fromEntries(Object.entries(e)
  .filter(([, v]) => typeof v !== 'function').map(([k, v]) => [k, structuredClone(v)])) });
const unchanged = (e, prior) => {
  assert.deepEqual(Object.keys(e), prior.entries.map(([k]) => k));
  for (const [k, v] of prior.entries) assert.equal(e[k], v, k);
  assert.deepEqual(capture(e).values, prior.values);
};
const rows = [];
for (const playerCount of [3, 4, 5, 6]) {
  const source = new GameEngine({ gridSize: 5, playerCount, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
  source.getLegalMoves();
  const prior = capture(source), expected = fastPolicyCandidates(source);
  assert.deepEqual(probePolicyCandidates(source), expected);
  unchanged(source, prior);
  for (const mode of ['feature-throw', 'visitor-throw', 'double-native-hash', 'legal-revoked-after-hash']) {
    const owned = isolatedSearchEngine(source), saved = saveState(owned), native = owned._evaluateMove;
    const marker = new Error(mode), emitted = [];
    let mutated = false;
    if (mode === 'double-native-hash' || mode === 'legal-revoked-after-hash') {
      owned._evaluateMove = function(...args) {
        const result = native.apply(this, args);
        if (!result.legal) return result;
        mutated = true;
        if (mode === 'double-native-hash') this._computeStateHash(this._getNextPlayer(args[1]), args[3]);
        return { ...result, legal: false, reason: 'INJECTED_CHANGED_CONTRACT' };
      };
    }
    const visitor = move => { if (mode === 'visitor-throw') throw marker; emitted.push(move); };
    const options = mode === 'feature-throw' ? { featureReader() { throw marker; } } : {};
    assert.throws(() => visitProbePolicyCandidates(owned, owned.currentPlayer, visitor, options), error =>
      mode.endsWith('-throw') ? error === marker : /contract changed|legality changed/.test(error.message));
    if (!mode.endsWith('-throw')) assert.ok(mutated);
    assert.equal(Object.hasOwn(owned, '_computeStateHash'), false);
    assert.deepEqual(saveState(owned), saved, 'Real rule state restored after rejected contract/exception');
    assert.equal(emitted.length, 0, 'No invalid candidate published');
    unchanged(source, prior);
    rows.push({ playerCount, mode, sourceUnchanged: true, privateRuleStateRestored: true, rejected: true });
  }
}
for (const [file, hash] of Object.entries(hashes)) assert.equal(sha(await readFile(new URL(file, import.meta.url))), hash);
const report = { status: 'PASS_PROBE_INDEPENDENT_FAIL_CLOSED_AND_ISOLATION', sourceHashes: hashes, rows,
  command: [process.execPath, ...process.argv.slice(1)], limits: ['Initial size5 positions plus injected future native-contract changes.',
    'Complements the author attack/Superko/full-rollout equivalence receipt; no latency or strength claim.'] };
assert.ok(process.argv[2]);
await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, cases: rows.length }));
