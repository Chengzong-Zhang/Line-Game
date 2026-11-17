// Bounded integration fixture using an already qualified real g11 fit.
// It never trains or modifies the candidate, dataset, receipts, or old runs.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { sealed } from './neural-posttraining-data-v2.mjs';

const args = process.argv.slice(2);
function option(key) {
  const at = args.indexOf(key);
  assert.ok(at >= 0 && args[at + 1], `Missing ${key}`);
  return resolve(args[at + 1]);
}
const profile = { strategy: 'relation-policy-g11-v1', timeLimitMs: 10000,
  candidatePath: option('--candidate'), fitReceiptPath: option('--fit-receipt'),
  datasetManifestPath: option('--dataset-manifest'), pythonPath: option('--python') };
const base = resolve('working/tmp/high-level-ai-20261117/arena');
mkdirSync(base, { recursive: true });
const directory = mkdtempSync(resolve(base, 'relation-recovery-'));
const configPath = resolve(directory, 'config.json'), run = resolve(directory, 'run');
const config = { schema: 'lifeline-baseline-arena-v5-relation', description: 'bounded recovery fixture, not strength evaluation',
  settings: { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
    rootMode: 'classic', deferTerritoryUpdates: true, protectionRule: 'duel-first-unprotected-v1' },
  profiles: [profile, { strategy: 'greedy', timeLimitMs: 10000 }], timeoutMs: 10000, maxPlies: 2,
  openings: [{ id: 'a', actions: [{ type: 'move', actor: 'BLACK', point: [1, 0] },
    { type: 'move', actor: 'WHITE', point: [9, 0] }] }] };
writeFileSync(configPath, JSON.stringify(config));
const arena = resolve('web/tools/run-ai-baseline-arena-20261117.mjs');
const call = (...extra) => spawnSync(process.execPath, [arena, '--run-root', run, '--config', configPath, ...extra],
  { encoding: 'utf8', timeout: 120000, windowsHide: true });
const first = call('--max-new-units', '1');
assert.equal(first.status, 75, first.stderr);
const checkpointPath = resolve(run, 'checkpoint.json');
const initial = JSON.parse(readFileSync(checkpointPath, 'utf8'));
assert.equal(initial.units, 1); assert.equal(initial.games[0].actions.length, 1);
assert.ok(initial.games[0].actions[0].workerEvidence?.candidateSha256);
const second = call(); assert.equal(second.status, 0, second.stderr);
const complete = JSON.parse(readFileSync(checkpointPath, 'utf8'));
assert.deepEqual(complete.games[0].actions[0], initial.games[0].actions[0]);
assert.equal(complete.games.length, 2);
assert.ok(complete.games.every(game => game.result?.status === 'truncated' && game.actions.length === 2));
const verifier = spawnSync(process.execPath, [resolve('web/tools/verify-ai-baseline-screening-20261118.mjs'),
  '--config', configPath, '--checkpoint', checkpointPath], { encoding: 'utf8', timeout: 120000, windowsHide: true });
assert.equal(verifier.status, 0, verifier.stderr);
const { integrity, ...bad } = structuredClone(complete);
bad.games[0].actions[0].workerEvidence.candidateSha256 = '0'.repeat(64);
writeFileSync(checkpointPath, JSON.stringify(sealed(bad)));
const rejected = call();
assert.equal(rejected.status, 78); assert.match(rejected.stderr, /Corrupt relation action evidence/);
writeFileSync(checkpointPath, JSON.stringify(complete));
console.log(JSON.stringify({ status: 'PASS', directory, scope: 'two truncated g11 recovery fixtures; no strength claim' }));
