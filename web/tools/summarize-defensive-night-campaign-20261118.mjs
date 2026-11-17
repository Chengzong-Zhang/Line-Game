// Read-only snapshot of candidate coverage and committed outcomes. No search.
import { createHash } from 'node:crypto';
import { open, readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const sha = data => createHash('sha256').update(data).digest('hex');
const digest = value => sha(JSON.stringify(value));
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
const unseal = value => { const { integrity, ...body } = value ?? {}; check(integrity === digest(body), 'Evidence seal mismatch'); return body; };
const read = async path => readFile(path);
const args = process.argv.slice(2), runArg = args[0], outArg = args[1] === '--out' ? args[2] : null;
check((args.length === 1 || args.length === 3 && args[1] === '--out') && isAbsolute(runArg ?? '')
  && (!outArg || isAbsolute(outArg)), 'Usage: node summarize-defensive-night-campaign-20261118.mjs ABS_RUN [--out ABS_NEW_FILE]');
const run = resolve(runArg), get = name => resolve(run, name), observedAt = new Date().toISOString();
const [cpRaw, prepRaw, inputRaw] = await Promise.all(['campaign-checkpoint.json', 'preparation.json', 'input.json'].map(x => read(get(x))));
const cp = unseal(JSON.parse(cpRaw)), prep = unseal(JSON.parse(prepRaw)), input = JSON.parse(inputRaw);
check(cp.schema === 'lifeline-defensive-campaign-checkpoint-v1' && Array.isArray(cp.outcomes)
  && prep.schema === 'lifeline-night-campaign-preparation-v1' && prep.input_sha256 === sha(inputRaw)
  && Array.isArray(input) && Array.isArray(prep.mapping) && prep.mapping.length === input.length
  && cp.outcomes.length <= input.length && typeof cp.identity === 'string', 'Input, mapping or checkpoint mismatch');
const dimensions = ['split', 'phase', 'actor', 'opening', 'group', 'game'];
const category = ['qualified', 'no_label', 'verify_unknown', 'skipped', 'unprocessed'];
const empty = () => ({ total: 0, attempted: 0, attempt_starts: 0, qualified: 0, no_label: 0,
  verify_unknown: 0, skipped: 0, unprocessed: 0, in_progress: 0 });
const totals = empty(), groups = Object.fromEntries(dimensions.map(x => [x, Object.create(null)]));
const metrics = { nodes: { count: 0, sum: 0, min: null, max: null, missing_ids: [] },
  search_ms: { count: 0, sum: 0, min: null, max: null, missing_ids: [] } };
const qualifiedSearchSamples = [];
function metric(name, id, value) {
  const m = metrics[name];
  if (!Number.isFinite(value) || value < 0) { m.missing_ids.push(id); return; }
  m.count++; m.sum += value; m.min = m.min === null ? value : Math.min(m.min, value); m.max = m.max === null ? value : Math.max(m.max, value);
}
const kindMap = { QUALIFIED: 'qualified', NO_LABEL: 'no_label', VERIFY_BUDGET_UNKNOWN: 'verify_unknown', SKIPPED_QUOTA: 'skipped' };
for (let index = 0; index < input.length; index++) {
  const row = input[index], m = prep.mapping[index], match = /^(opening-([ab])-black-([0-5])-white-([0-5]))-p(?:opening[01]|\d+)$/.exec(row.id ?? '');
  check(m?.index === index && m.id === row.id && m.split === row.split && match
    && row.state?.currentPlayer === m.actor && digest(row.state) === m.state_sha256
    && digest(canonical(row.state)) === m.canonical_state_sha256 && ['train', 'validation'].includes(row.split)
    && ['early', 'middle', 'late'].includes(m.phase) && ((match[3] === '5') !== (match[4] === '5'))
    && m.group === `${match[2]}-${match[3] === '5' ? match[4] : match[3]}`, `Input mapping mismatch at ${index}`);
  const outcome = cp.outcomes[index], active = cp.active?.index === index;
  let kind = 'unprocessed', attempts = 0;
  if (outcome) {
    check(outcome.index === index && outcome.id === row.id && outcome.split === row.split
      && outcome.source_sha256 === m.state_sha256 && outcome.campaign_identity === cp.identity
      && Object.hasOwn(kindMap, outcome.kind) && Number.isInteger(outcome.attempts) && outcome.attempts >= 0
      && Array.isArray(outcome.attempt_history) && outcome.attempt_history.length === outcome.attempts,
    `Outcome mismatch at ${index}`);
    kind = kindMap[outcome.kind]; attempts = outcome.attempts;
    check((kind === 'skipped') === (attempts === 0), `Attempt count mismatch at ${index}`);
    if (kind === 'qualified') {
      const sampleRaw = await read(get(`shards/${String(index).padStart(6, '0')}/samples/${row.id}.json`));
      check(sha(sampleRaw) === outcome.sample_sha256, `Sample hash mismatch at ${index}`);
      const sample = unseal(JSON.parse(sampleRaw));
      check(sample.id === row.id && sample.split === row.split && sample.identity === outcome.shard_identity
        && sample.sourceStateHash === m.state_sha256 && digest(sample.sourceState) === m.state_sha256,
      `Qualified sample mismatch at ${index}`);
      metric('nodes', row.id, sample.label?.search?.nodes); metric('search_ms', row.id, sample.label?.search?.elapsedMs);
      qualifiedSearchSamples.push({ index, id: row.id, split: row.split, phase: m.phase, actor: m.actor,
        opening: match[2], group: m.group, game: match[1],
        nodes: Number.isFinite(sample.label?.search?.nodes) ? sample.label.search.nodes : null,
        search_ms: Number.isFinite(sample.label?.search?.elapsedMs) ? sample.label.search.elapsedMs : null });
    }
  } else if (active) {
    check(index === cp.outcomes.length && Number.isInteger(cp.active.starts) && cp.active.starts > 0
      && Array.isArray(cp.active.history) && cp.active.history.length === cp.active.starts, 'Invalid active unit');
    attempts = cp.active.starts;
  }
  const dims = { split: row.split, phase: m.phase, actor: m.actor, opening: match[2], group: m.group, game: match[1] };
  const targets = [totals, ...dimensions.map(d => groups[d][dims[d]] ??= empty())];
  for (const t of targets) { t.total++; t[kind]++; t.attempted += Number(attempts > 0); t.attempt_starts += attempts; t.in_progress += Number(active); }
}
check(cp.active === null || cp.active?.index === cp.outcomes.length && cp.active.index < input.length, 'Invalid active checkpoint pointer');
check(category.reduce((n, k) => n + totals[k], 0) === input.length, 'Outcome totals mismatch');
const cpAfter = await read(get('campaign-checkpoint.json'));
const report = { schema: 'lifeline-night-campaign-coverage-v1', observed_at_utc: observedAt, run_root: run,
  checkpoint_sha256: sha(cpRaw), checkpoint_after_read_sha256: sha(cpAfter), checkpoint_changed_during_read: sha(cpRaw) !== sha(cpAfter),
  preparation_sha256: sha(prepRaw), input_sha256: sha(inputRaw), campaign_identity: cp.identity,
  totals, groups, qualified_search_metrics: metrics, qualified_search_samples: qualifiedSearchSamples,
  scope: 'One sealed checkpoint snapshot. In-progress is a subset of unprocessed; attempted includes active units. Search metrics use committed qualified samples only, not wall time or label verification time. No teacher, new labels, independent qualification or strength claim.' };
const output = `${JSON.stringify(report, null, 2)}\n`;
if (outArg) { const f = await open(resolve(outArg), 'wx'); try { await f.writeFile(output); await f.sync(); } finally { await f.close(); } }
else process.stdout.write(output);
