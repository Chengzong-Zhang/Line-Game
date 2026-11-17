// Synthetic ordering/deduplication only; no native replay, teacher or training.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { interleave, supervisorIdentityPaths } from './prepare-defensive-night-campaign-20261118.mjs';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
const cohorts = [], metadata = [];
for (let c = 0; c < 4; c++) {
  const rows = [], info = [];
  for (const split of ['train', 'validation']) for (let n = 0; n < (split === 'train' ? 9 : 3); n++) {
    const state = { currentPlayer: n % 2 ? 'WHITE' : 'BLACK', marker: `${c}/${split}/${n}` };
    const row = { id: `c${c}-${split}-${n}`, split, state }; rows.push(row);
    info.push({ id: row.id, split, cohort: c + 1, actor: state.currentPlayer, phase: ['early', 'middle', 'late'][n % 3],
      group: `g${c}`, state_sha256: hash(state), canonical_state_sha256: hash(sorted(state)) });
  }
  cohorts.push(rows); metadata.push(info);
}
const result = interleave(cohorts, metadata);
assert.deepEqual(result.counts, { train: 36, validation: 12 });
assert.equal(result.rows.length, 48);
assert.deepEqual(result.rows.slice(0, 10).map(r => r.split), ['train', 'train', 'train', 'train', 'validation',
  'train', 'train', 'train', 'train', 'validation']);
for (let c = 0; c < 4; c++) for (const split of ['train', 'validation']) {
  assert.deepEqual(result.mapping.filter(m => m.source_cohort === c + 1 && m.split === split).map(m => m.id),
    cohorts[c].filter(r => r.split === split).map(r => r.id));
}
const duplicated = structuredClone(cohorts), altered = structuredClone(metadata);
duplicated[3][0].state = structuredClone(duplicated[0][0].state);
altered[3][0].state_sha256 = hash(duplicated[3][0].state);
altered[3][0].canonical_state_sha256 = hash(sorted(duplicated[3][0].state));
assert.throws(() => interleave(duplicated, altered), /Duplicate state/);
const invalid = structuredClone(metadata); invalid[0][0].state_sha256 = '0'.repeat(64);
assert.throws(() => interleave(cohorts, invalid), /metadata mismatch/);
// Supervisor normalizes every configured path using job.cwd before inserting
// object keys; an absolute forward-slash path must not retain its raw spelling.
const fixtureCwd = resolve('.'), configPath = resolve(fixtureCwd, 'config.json').replaceAll('\\', '/');
const fixtureJob = { cwd: fixtureCwd, identity_files: [configPath, resolve(fixtureCwd, 'ready.json'), configPath] };
const implicit = [resolve(fixtureCwd, 'supervisor.mjs')];
const paths = supervisorIdentityPaths(fixtureJob, implicit);
const expectedPaths = [...implicit, ...fixtureJob.identity_files.map(p => resolve(fixtureJob.cwd, p))];
assert.deepEqual(paths, expectedPaths);
const entries = list => { const out = {}; for (const path of list) out[path] = `hash:${resolve(path)}`; return out; };
assert.equal(JSON.stringify(entries(paths)), JSON.stringify(entries(expectedPaths)));
if (process.platform === 'win32') assert.notEqual(configPath, paths[1]);
console.log(JSON.stringify({ status: 'PASS_SYNTHETIC_INTERLEAVE_ONLY', counts: result.counts,
  teacher_calls: 0, native_replay: false, training: false }));
