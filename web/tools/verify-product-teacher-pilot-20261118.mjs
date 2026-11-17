// Read-only native replay and corruption regressions. No teacher or training.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPilot, PILOT_POSITIONS, sourceClosure } from './prepare-product-teacher-pilot-20261118.mjs';
import { SOURCES } from './defensive-training-data-v1.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const path = resolve(root, 'working/tmp/high-level-ai-20261117/arena/screening-v2-duel-M1UPbq/checkpoint.json');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = await readFile(path);
const closure = await sourceClosure();
for (const required of [...SOURCES, 'web/tools/defensive-data-campaign-v1.mjs',
  'web/tools/train-defensive-policy-v1.mjs', 'web/tools/defensive-neural-encoder-v1.mjs',
  'web/tools/defensive-neural-prepare-v1.mjs', 'web/tools/supervise-ai-experiment-20261117.mjs',
  'web/tools/supervise-three-player-job.mjs', 'web/tools/windows-job-guardian-20261117.ps1', 'web/package.json']) {
  assert.ok(closure.files.includes(resolve(root, required)), `Source closure omitted ${required}`);
}
assert.ok(closure.files.includes(process.execPath), 'Source closure omitted Node executable');
assert.equal(hash(bytes), '4515c01a39662ff84378fba1df526bd5d7ac51e2c4e66c792815a1275cce9e2e');
const sealed = JSON.parse(bytes), { integrity, ...source } = sealed;
assert.equal(integrity, hash(JSON.stringify(source)));
const before = hash(JSON.stringify(source)), result = extractPilot(source);
assert.equal(result.rows.length, 8);
assert.equal(result.rows.filter(row => row.split === 'train').length, 4);
assert.equal(result.rows.filter(row => row.split === 'validation').length, 4);
assert.equal(new Set(result.details.map(row => row.canonical_state_sha256)).size, 8);
assert.equal(result.details.filter(row => row.actor === 'BLACK').length, 4);
assert.equal(result.details.filter(row => row.actor === 'WHITE').length, 4);
assert.equal(hash(JSON.stringify(source)), before, 'Extraction must not mutate the checkpoint');
const first = PILOT_POSITIONS[0];
function altered(change) {
  const copy = structuredClone(source), game = copy.games.find(g => g.id === first.game);
  change(game);
  return copy;
}
assert.throws(() => extractPilot(altered(game => { game.actions[0].actor = 'WHITE'; })), /before\/actor/);
assert.throws(() => extractPilot(altered(game => { game.actions[0].before = '0'.repeat(64); })), /before\/actor/);
assert.throws(() => extractPilot(altered(game => { game.actions[0].after = '0'.repeat(64); })), /replay after/);
assert.throws(() => extractPilot(altered(game => { game.actions[0].type = 'resign'; })), /Invalid recorded action/);
assert.throws(() => extractPilot(altered(game => { game.opening.state.historyHashes.pop(); })), /opening state or history/);
assert.throws(() => extractPilot(altered(game => { game.opening.state.protectionRule = 'symmetric-v1'; })), /opening state or history/);
const wrongHash = PILOT_POSITIONS.map((row, i) => i === 0 ? { ...row, hash: '0'.repeat(64) } : row);
assert.throws(() => extractPilot(source, wrongHash), /prefix hash or next actor/);
const duplicate = PILOT_POSITIONS.map((row, i) => i === 1 ? { ...PILOT_POSITIONS[0], split: 'validation' } : row);
assert.throws(() => extractPilot(source, duplicate), /Duplicate canonical full state/);
assert.equal(hash(await readFile(path)), hash(bytes), 'Original checkpoint bytes must remain unchanged');
console.log(JSON.stringify({ status: 'PASS_INPUT_EXTRACTION_ONLY', states: 8, train: 4, validation: 4,
  checks: ['source-closure', 'literal-dynamic-imports', 'complete-opening-replay', 'actor', 'before-after', 'illegal-type', 'history', 'protection', 'documented-hash', 'canonical-duplicate'],
  teacher_calls: 0, training: false, blind_evaluation: false }));
