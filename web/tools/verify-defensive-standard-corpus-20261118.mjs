// Read-only input-extraction regressions; native rules only, no teacher/model/search.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractStandard, VALIDATION_GROUPS } from './prepare-defensive-standard-corpus-20261118.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const path = resolve(root, 'working/tmp/high-level-ai-20261117/arena/screening-v2-duel-M1UPbq/checkpoint.json');
const sha = x => createHash('sha256').update(x).digest('hex');
const raw = await readFile(path);
assert.equal(sha(raw), '4515c01a39662ff84378fba1df526bd5d7ac51e2c4e66c792815a1275cce9e2e');
const { integrity, ...source } = JSON.parse(raw);
assert.equal(integrity, sha(JSON.stringify(source)));
const before = sha(JSON.stringify(source)), result = extractStandard(source), kept = result.cohorts.flat();
assert.equal(result.games.length, 20);
assert.equal(result.total_prefixes, source.games.reduce((sum, game) => sum + 2 + game.actions.length, 0));
assert.equal(kept.length + result.excluded.length, result.total_prefixes);
assert.deepEqual(VALIDATION_GROUPS, ['a-4', 'b-4']);
assert.equal(result.games.filter(g => g.split === 'validation').length, 4);
assert.equal(new Set(kept.map(r => r.meta.canonical_state_sha256)).size, kept.length);
assert.ok(result.excluded.some(r => r.reason === 'shared_across_splits_drop_all'));
for (const hash of new Set(result.excluded.filter(r => r.reason === 'shared_across_splits_drop_all').map(r => r.canonical_state_sha256)))
  assert.ok(!kept.some(r => r.meta.canonical_state_sha256 === hash));
assert.ok(result.cohorts.every(c => ['train', 'validation'].every(s => c.some(r => r.split === s))), 'Each cohort must contain both splits');
assert.equal(sha(JSON.stringify(source)), before, 'Extraction must not mutate source');
function altered(fn) { const copy = structuredClone(source); fn(copy.games.find(g => g.id === 'opening-a-black-0-white-5')); return copy; }
assert.throws(() => extractStandard(altered(g => { g.opening.steps[0].actor = 'WHITE'; })), /before\/actor/);
assert.throws(() => extractStandard(altered(g => { g.opening.state.historyHashes.pop(); })), /Opening state\/history/);
assert.throws(() => extractStandard(altered(g => { g.actions[0].after = '0'.repeat(64); })), /after\/legality/);
assert.throws(() => extractStandard(altered(g => { g.result.outcome.area.BLACK++; })), /Terminal area/);
assert.equal(sha(await readFile(path)), sha(raw));
console.log(JSON.stringify({ status: 'PASS_INPUT_EXTRACTION_ONLY', prefixes: result.total_prefixes,
  excluded: result.excluded.length, cohort_counts: result.cohorts.map(c => c.length), labels: 0, training: false }));
