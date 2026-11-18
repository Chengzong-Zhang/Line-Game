// Isolated, mask-aware comparison on identical prepared observations.
// Forward losses are descriptive; they do not prove strength or admission.
import { createHash } from 'node:crypto';
import { open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePythonCandidateEnvelope } from './python-candidate-envelope-v1.mjs';
import { createPinnedTrainedNativePolicyValueReference } from './native-policy-value-trained-inference-v1.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const check = (ok, message) => { if (!ok) throw Error(message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const norm = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const inside = (path, root) => norm(path).startsWith(norm(root) + sep);
const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
const digest = value => hash(JSON.stringify(value));

function empty() {
  return { rows: 0, policy_count: 0, value_count: 0, ce: 0, entropy: 0, hits: 0, mse: 0,
    prediction_sum: 0, target_sum: 0, by_label: Object.fromEntries([-1, 0, 1].map(n => [n, { count: 0, prediction_sum: 0 }])) };
}
function add(bucket, row, scores) {
  bucket.rows++;
  check(scores && Array.isArray(scores.probabilities) && scores.probabilities.length === row.legal_mask.length
    && Array.isArray(scores.logits) && scores.logits.length === row.legal_mask.length && scores.logits.every(Number.isFinite)
    && Number.isFinite(scores.value) && scores.value >= -1 && scores.value <= 1
    && scores.probabilities.every((p, i) => Number.isFinite(p) && p >= 0 && p <= 1 && (row.legal_mask[i] || p === 0))
    && Math.abs(scores.probabilities.reduce((a, b) => a + b, 0) - 1) <= 1e-6, 'Invalid model prediction');
  if (row.policy_mask) {
    const target = row.policy_target;
    check(Array.isArray(target) && target.length === row.legal_mask.length
      && target.every((p, i) => Number.isFinite(p) && p >= 0 && (row.legal_mask[i] || p === 0))
      && Math.abs(target.reduce((a, b) => a + b, 0) - 1) <= 1e-6, 'Invalid policy target');
    const maximum = Math.max(...scores.logits.filter((_, i) => row.legal_mask[i]));
    const logNormalizer = maximum + Math.log(scores.logits.reduce((sum, logit, i) =>
      sum + (row.legal_mask[i] ? Math.exp(logit - maximum) : 0), 0));
    check(Number.isFinite(logNormalizer), 'Invalid policy normalizer');
    for (let i = 0; i < target.length; i++) if (target[i] > 0) {
      bucket.ce += target[i] * (logNormalizer - scores.logits[i]);
      bucket.entropy -= target[i] * Math.log(target[i]);
    }
    check(Number.isFinite(bucket.ce) && Number.isFinite(bucket.entropy), 'Nonfinite policy metric');
    const chosen = scores.probabilities.indexOf(Math.max(...scores.probabilities));
    if (target[chosen] === Math.max(...target)) bucket.hits++;
    bucket.policy_count++;
  } else check(row.policy_target === null, 'Masked policy target must be null');
  if (row.value_mask) {
    const target = row.value_target;
    check(Number.isInteger(target) && [-1, 0, 1].includes(target), 'Invalid terminal value target');
    bucket.value_count++; bucket.mse += (scores.value - target) ** 2;
    bucket.prediction_sum += scores.value; bucket.target_sum += target;
    bucket.by_label[target].count++; bucket.by_label[target].prediction_sum += scores.value;
  } else check(row.value_target === null, 'Masked value target must be null');
}
function finish(bucket) {
  const p = bucket.policy_count, v = bucket.value_count;
  return { rows: bucket.rows, policy_count: p, policy_ce: p ? bucket.ce / p : null,
    target_entropy: p ? bucket.entropy / p : null, policy_kl: p ? (bucket.ce - bucket.entropy) / p : null,
    visit_mode_hits: p ? bucket.hits : 0, value_count: v, value_mse: v ? bucket.mse / v : null,
    value_target_mean: v ? bucket.target_sum / v : null, value_prediction_mean: v ? bucket.prediction_sum / v : null,
    value_by_label: Object.fromEntries(Object.entries(bucket.by_label).map(([key, item]) => [key,
      { count: item.count, prediction_mean: item.count ? item.prediction_sum / item.count : null }])) };
}

// Pure aggregation entry is also used by a small synthetic-mask fixture.
export function createNativePvMetricAccumulator() {
  const total = empty(), actors = new Map(), kinds = new Map(), actorKinds = new Map();
  return {
    add(row, scores) {
      check(row && ['BLACK', 'WHITE'].includes(row.actor) && typeof row.target_kind === 'string'
        && typeof row.policy_mask === 'boolean' && typeof row.value_mask === 'boolean'
        && (row.policy_mask || row.value_mask) && Array.isArray(row.legal_mask)
        && row.legal_mask.every(x => typeof x === 'boolean') && row.legal_mask.at(-1) === true, 'Invalid metric row');
      if (!actors.has(row.actor)) actors.set(row.actor, empty());
      if (!kinds.has(row.target_kind)) kinds.set(row.target_kind, empty());
      if (!actorKinds.has(row.actor)) actorKinds.set(row.actor, new Map());
      if (!actorKinds.get(row.actor).has(row.target_kind)) actorKinds.get(row.actor).set(row.target_kind, empty());
      for (const bucket of [total, actors.get(row.actor), kinds.get(row.target_kind), actorKinds.get(row.actor).get(row.target_kind)])
        add(bucket, row, scores);
    },
    result() { return { overall: finish(total), by_actor: Object.fromEntries([...actors].map(([k, v]) => [k, finish(v)])),
      by_kind: Object.fromEntries([...kinds].map(([k, v]) => [k, finish(v)])),
      by_actor_kind: Object.fromEntries([...actorKinds].map(([actor, entries]) => [actor,
        Object.fromEntries([...entries].map(([kind, bucket]) => [kind, finish(bucket)]))])) }; },
  };
}

async function readPrepared(root, expectedHash, beforeDeadline) {
  beforeDeadline();
  const indexPath = resolve(root, 'prepared-index.json'), raw = await readFile(indexPath);
  check(hash(raw) === expectedHash, 'Prepared index bytes differ from pin');
  const index = JSON.parse(raw), rows = [], hashes = { [indexPath]: expectedHash };
  check(index.schema === 'lifeline-native-policy-value-prepared-index-v1' && index.status === 'PREPARED_NOT_TRAINED'
    && Array.isArray(index.records) && Array.isArray(index.shared_initial_states), 'Invalid prepared index');
  for (const [i, record] of index.records.entries()) {
    beforeDeadline();
    check(record.index === i && record.path === `prepared/${String(i).padStart(8, '0')}.json`
      && ['train', 'validation'].includes(record.split) && hex(record.sha256), 'Invalid prepared record');
    const path = resolve(root, record.path), bytes = await readFile(path);
    check(inside(path, root) && hash(bytes) === record.sha256, 'Prepared record bytes changed');
    hashes[path] = record.sha256;
    const data = JSON.parse(bytes);
    check(data.identity === index.identity && data.index === i && data.kind === record.kind
      && data.id === record.id && Array.isArray(data.units) && data.units.length === record.unit_count,
    'Prepared record identity mismatch');
    for (const unit of data.units) {
      beforeDeadline();
      check(unit && unit.state?.currentPlayer === unit.actor && digest(unit.state) === unit.source_state_sha256
        && unit.target_kind === record.kind && unit.test_only === index.test_only && unit.runtime_admitted === false
        && JSON.stringify(unit.legal_mask) === JSON.stringify(unit.observation?.legal), 'Invalid prepared unit identity');
      rows.push({ ...unit, split: record.split, record_id: record.id, shared_genesis: false });
    }
  }
  // Match the trainer: only a shared genesis actually appearing in both splits
  // is excluded, not every row whose hash is merely listed in the manifest.
  const states = new Map();
  for (const row of rows) {
    const key = digest(canonical(row.state));
    if (!states.has(key)) states.set(key, []);
    states.get(key).push(row);
  }
  let crossStates = 0, crossUnits = 0, sharedVal = 0;
  for (const group of states.values()) if (new Set(group.map(row => row.split)).size > 1) {
    check(group.every(row => row.decision_index === 0 && index.shared_initial_states.includes(row.source_state_sha256)),
      'Unexpected cross-split state');
    crossStates++; crossUnits += group.length;
    for (const row of group) { row.shared_genesis = true; if (row.split === 'validation') sharedVal++; }
  }
  const val = rows.filter(row => row.split === 'validation').length, audit = index.split_audit;
  check(audit && audit.shared_genesis_cross_split_states === crossStates && audit.shared_genesis_cross_split_units === crossUnits
    && audit.validation_units === val && audit.shared_genesis_validation_units === sharedVal,
  'Prepared split audit mismatch');
  check(rows.some(row => row.split === 'train') && rows.some(row => row.split === 'validation' && !row.shared_genesis),
    'Missing train or nonshared validation rows');
  return { index, rows, hashes };
}

function parseArgs(args) {
  const candidates = [], values = {};
  while (args.length) {
    const flag = args.shift();
    if (flag === '--candidate') {
      check(args.length >= 3, 'Expected candidate name, path and SHA-256');
      const [name, path, sha256] = args.splice(0, 3);
      check(/^[a-zA-Z0-9_-]{1,40}$/.test(name) && isAbsolute(path) && hex(sha256)
        && !candidates.some(candidate => candidate.name === name), 'Invalid candidate pin');
      candidates.push({ name, path: resolve(path), sha256 });
    } else {
      check(['--prepared-root', '--index-sha256', '--output', '--deadline-epoch-ms'].includes(flag)
        && !Object.hasOwn(values, flag) && args.length, 'Invalid or duplicate option');
      values[flag] = args.shift();
    }
  }
  const deadline = Number(values['--deadline-epoch-ms']);
  check(candidates.length >= 2 && isAbsolute(values['--prepared-root'] ?? '') && hex(values['--index-sha256'])
    && isAbsolute(values['--output'] ?? '') && Number.isSafeInteger(deadline) && deadline > 0,
  'Supply prepared root, pinned index, at least two candidates, new output, and fixed deadline');
  return { root: resolve(values['--prepared-root']), indexSha256: values['--index-sha256'],
    output: resolve(values['--output']), deadline, candidates };
}

export async function compareNativePvFits(options) {
  const beforeDeadline = () => check(Date.now() < options.deadline, 'Comparison deadline expired');
  beforeDeadline();
  check(norm(await realpath(options.root)) === norm(options.root), 'Prepared root must be physical');
  const outputParent = await realpath(dirname(options.output));
  check(norm(outputParent) === norm(dirname(options.output))
    && ['working/tmp', 'working/local_artifacts'].some(base => inside(options.output, resolve(repo, base))),
  'Output must be a new file in physical local scratch');
  const { index, rows, hashes } = await readPrepared(options.root, options.indexSha256, beforeDeadline);
  const train = rows.filter(row => row.split === 'train');
  const validation = rows.filter(row => row.split === 'validation' && !row.shared_genesis);
  const selected = { train, validation_excluding_shared_genesis: validation };
  const models = {};
  for (const candidate of options.candidates) {
    beforeDeadline();
    const bytes = new Uint8Array(await readFile(candidate.path));
    parsePythonCandidateEnvelope(bytes, candidate.sha256);
    const reference = await createPinnedTrainedNativePolicyValueReference(bytes, candidate.sha256);
    check(reference.metadata.size === index.domain.gridSize && reference.metadata.test_only === index.test_only,
      'Candidate domain size/test scope mismatch');
    const metrics = {};
    for (const [name, subset] of Object.entries(selected)) {
      const aggregate = createNativePvMetricAccumulator();
      for (const row of subset) {
        beforeDeadline();
        aggregate.add(row, reference.scores(row.observation));
        beforeDeadline();
      }
      metrics[name] = aggregate.result();
    }
    models[candidate.name] = { candidate_sha256: candidate.sha256, identity: reference.metadata.identity,
      mode: reference.metadata.mode, step: reference.metadata.step, metrics };
  }
  for (const [path, expected] of Object.entries(hashes)) check(hash(await readFile(path)) === expected, 'Prepared input drift');
  for (const candidate of options.candidates)
    check(hash(await readFile(candidate.path)) === candidate.sha256, 'Candidate drift');
  beforeDeadline();
  const result = { schema: 'lifeline-native-pv-mask-aware-comparison-v1', prepared_root: options.root,
    prepared_index_sha256: options.indexSha256, prepared_identity: index.identity, prepared_record_sha256: hashes,
    rows: { train: train.length, validation_total: rows.filter(row => row.split === 'validation').length,
      validation_shared_genesis_excluded: rows.filter(row => row.split === 'validation' && row.shared_genesis).length,
      validation_excluding_shared_genesis: validation.length }, models,
    limitations: ['Same prepared inputs and actor/kind groups; labels are not independent games.',
      'Policy is approximate search-visit preference; value is the actual recorded actor terminal return.',
      'Deadline checks are cooperative and cannot interrupt one synchronous forward pass.',
      'Loss and mode accuracy are not playing-strength, calibration or product-admission evidence.'] };
  const output = await open(options.output, 'wx');
  try { await output.writeFile(JSON.stringify(result, null, 2) + '\n'); await output.sync(); } finally { await output.close(); }
  return { status: 'COMPLETE_DESCRIPTIVE_COMPARISON', output: options.output,
    index_sha256: options.indexSha256, candidate_sha256: Object.fromEntries(options.candidates.map(c => [c.name, c.sha256])) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(await compareNativePvFits(parseArgs(process.argv.slice(2))))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
