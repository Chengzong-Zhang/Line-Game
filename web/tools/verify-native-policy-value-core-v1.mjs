// Bounded C numerical verification, no training dataset output or promotion.
// Run only in an explicitly available CPU/GPU window.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defensiveNeuralScores } from './defensive-neural-inference-v1.mjs';
import { nativePolicyValueScores, nativePolicyValueTensorScoresForTest } from './native-policy-value-inference-v1.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const started = performance.now(), absoluteDeadlineEpochMs = 1794981188343;
const initialRemainingMs = absoluteDeadlineEpochMs - Date.now();
assert.ok(initialRemainingMs > 0, 'Original authorized absolute deadline already passed');
const deadline = started + Math.min(90000, initialRemainingMs);
const guard = () => assert.ok(Date.now() < absoluteDeadlineEpochMs && performance.now() < deadline,
  'Original absolute deadline or 90 second cooperative budget reached');
const flags = ['--candidate', '--fit-receipt', '--prepared-dir', '--python', '--out-dir'];
const args = process.argv.slice(2);
assert.ok(args.length === flags.length * 2 && flags.every(f => args.filter(x => x === f).length === 1)
  && args.every((v, i) => i % 2 ? isAbsolute(v) : flags.includes(v)), 'All five absolute path flags required');
const opt = name => resolve(args[args.indexOf(name) + 1]);
const candidatePath = await realpath(opt('--candidate')), receiptPath = await realpath(opt('--fit-receipt'));
const preparedDir = await realpath(opt('--prepared-dir')), python = await realpath(opt('--python'));
const out = opt('--out-dir'), scratch = await realpath(resolve(root, 'working/tmp'));
const outParent = await realpath(dirname(out));
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const inside = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
assert.ok(inside(out, scratch) && inside(outParent, scratch) && norm(outParent) === norm(dirname(out)),
  'Output parent must be an existing physical scratch directory');
guard();
await mkdir(out); // exclusive new directory; keep partial evidence on failure
const sha = x => createHash('sha256').update(x).digest('hex');
const observed = new Map();
async function readBound(path) {
  guard();
  const actual = await realpath(path), bytes = await readFile(actual), hash = sha(bytes), old = observed.get(actual);
  guard(); assert.ok(!old || old === hash, `Input changed: ${actual}`); observed.set(actual, hash); return bytes;
}
async function writeNew(name, data) {
  guard();
  const file = await open(resolve(out, name), 'wx');
  try { await file.writeFile(data); await file.sync(); } finally { await file.close(); }
  guard();
}
const sourceFiles = [self, resolve(root, 'web/tools/verify_native_policy_value_core_v1.py'),
  resolve(root, 'web/tools/native_policy_value_core_v1.py'), resolve(root, 'web/tools/native-policy-value-inference-v1.mjs'),
  resolve(root, 'web/tools/train_defensive_neural_v1.py'), resolve(root, 'web/tools/defensive-neural-inference-v1.mjs'),
  python, process.execPath];
for (const path of sourceFiles) await readBound(path);
const candidateRaw = await readBound(candidatePath), receiptRaw = await readBound(receiptPath);
assert.equal(sha(candidateRaw), 'fb8dc0fda61c9b35a0fe6cc6c034a3cc2a6e6a90d66afffa498ee0d36b4d975b');
const candidateText = new TextDecoder('utf-8', { fatal: true }).decode(candidateRaw), parent = JSON.parse(candidateText);
const receipt = JSON.parse(receiptRaw), { integrity, ...receiptBody } = receipt;
assert.equal(integrity, sha(JSON.stringify(receiptBody)), 'Fit receipt seal mismatch');
assert.equal(receipt.status, 'QUALIFIED_POLICY_FIT_NOT_STRENGTH_VERIFIED');
assert.equal(receipt.candidate_sha256, sha(candidateRaw));
assert.equal(parent.body.identity, receipt.identity);
assert.ok(Array.isArray(receipt.prepared_units) && receipt.prepared_units.length === 120);
const available = [];
for (const [index, unit] of receipt.prepared_units.entries()) {
  assert.equal(unit.path, `${String(index).padStart(8, '0')}.json`);
  const bytes = await readBound(resolve(preparedDir, unit.path)); assert.equal(sha(bytes), unit.sha256);
  const row = JSON.parse(bytes), { integrity: rowSeal, ...body } = row;
  assert.equal(rowSeal, sha(JSON.stringify(body))); assert.equal(row.index, index); assert.equal(row.id, unit.id);
  assert.equal(row.encoded.id, row.id); assert.equal(row.encoded.split, row.split);
  assert.ok(['train', 'validation'].includes(row.split));
  available.push({ row, path: unit.path, sha256: unit.sha256, skip: row.encoded.nodes[0][11] });
}
const train = available.filter(x => x.row.split === 'train').slice(0, 3);
const val = available.filter(x => x.row.split === 'validation').sort((a, b) => b.skip - a.skip).slice(0, 3);
assert.equal(train.length, 3); assert.equal(val.length, 3);
const selected = [...train, ...val], samples = selected.map(x => x.row.encoded);
assert.ok(selected.some(x => x.skip === 0.5), 'Expected skip=1 validation fixture absent');

const childOutcomes = [];
async function child(script, input, label) {
  guard();
  const remaining = Math.min(deadline - performance.now(), absoluteDeadlineEpochMs - Date.now());
  assert.ok(remaining > 0, 'Authorized budget expired');
  const childProcess = spawn(python, [script], { cwd: root, windowsHide: true,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '', stderr = '', timedOut = false;
  const timer = setTimeout(() => { timedOut = true; childProcess.kill(); }, Math.min(45000, remaining));
  childProcess.stdout.setEncoding('utf8'); childProcess.stderr.setEncoding('utf8');
  childProcess.stdout.on('data', chunk => { stdout += chunk; if (stdout.length > 32 * 1024 * 1024) childProcess.kill(); });
  childProcess.stderr.on('data', chunk => { stderr += chunk; if (stderr.length > 100000) childProcess.kill(); });
  const ended = new Promise((done, fail) => { childProcess.once('error', fail); childProcess.once('close', (code, signal) => done({ code, signal })); });
  childProcess.stdin.on('error', () => {}); childProcess.stdin.end(JSON.stringify(input));
  let exit;
  try { exit = await ended; } finally { clearTimeout(timer); }
  childOutcomes.push({ label, ...exit, timedOut });
  assert.ok(!timedOut && exit.code === 0 && !exit.signal, `${label} failed: ${stderr.slice(0, 1500)}`);
  guard();
  return JSON.parse(stdout);
}
const coreScript = resolve(root, 'web/tools/native_policy_value_core_v1.py');
const migrated = await child(coreScript, { op: 'migrate', size: 11, seed: 20261118,
  parent_sha256: sha(candidateRaw), old_candidate_json: candidateText }, 'migrate_cli');
assert.equal(sha(migrated.candidate_json), migrated.candidate_sha256);
const candidate = JSON.parse(migrated.candidate_json);
assert.deepEqual(candidate, migrated.candidate);
assert.equal(candidate.body.initialization.parent_candidate_sha256, sha(candidateRaw));
assert.equal(candidate.body.initialization.optimizer_and_rng_state_inherited, false);
const oldWeights = parent.body.weights, newWeights = candidate.body.weights;
assert.equal(Object.keys(oldWeights).length, 20); assert.equal(Object.keys(newWeights).length, 24);
for (const [key, tensor] of Object.entries(oldWeights)) assert.deepEqual(newWeights[key], tensor, `Changed B tensor ${key}`);
assert.ok(newWeights['value2.weight'][0].every(x => x === 0) && newWeights['value2.bias'][0] === 0);
// Persist the returned exact text; never stringify its parsed object as a seal.
await writeNew('candidate.json', migrated.candidate_json);
const transport = await child(coreScript, { op: 'forward', candidate_json: migrated.candidate_json,
  candidate_sha256: migrated.candidate_sha256, sample: samples[0], device: 'cpu' }, 'forward_cli_node_transport');
assert.equal(transport.value, 0);

const testWeights = structuredClone(newWeights);
testWeights['value2.weight'][0] = testWeights['value2.weight'][0].map((_, i) => Math.fround((i % 7 - 3) * 0.0001));
testWeights['value2.bias'][0] = Math.fround(0.125);
const jsRows = samples.map(sample => {
  guard();
  const old = defensiveNeuralScores(parent.body, sample), normal = nativePolicyValueScores(candidate.body, sample);
  assert.deepEqual(normal.logits, old.logits, 'B and C JS policy logits must be exactly equal');
  assert.deepEqual(normal.probabilities, old.probabilities, 'B and C JS policy probabilities must be exactly equal');
  assert.equal(normal.value, 0);
  const testResult = nativePolicyValueTensorScoresForTest(testWeights, sample, 11, { testOnly: true });
  guard();
  return { normal, test_only_nonzero_value: testResult };
});
const expectReject = (name, fn) => { assert.throws(fn, undefined, name); return name; };
const jsNegatives = [];
let bad = structuredClone(candidate.body); bad.weights['value2.bias'][0] = 0.125;
jsNegatives.push(expectReject('nonzero_neutral_value2', () => nativePolicyValueScores(bad, samples[0])));
bad = structuredClone(candidate.body); bad.weights['value1.bias'].pop();
jsNegatives.push(expectReject('wrong_weight_shape', () => nativePolicyValueScores(bad, samples[0])));
bad = structuredClone(candidate.body); bad.weights.extra = [0];
jsNegatives.push(expectReject('extra_weight', () => nativePolicyValueScores(bad, samples[0])));
bad = structuredClone(candidate.body); bad.weights['value1.bias'][0] = NaN;
jsNegatives.push(expectReject('nan_weight', () => nativePolicyValueScores(bad, samples[0])));
let broken = structuredClone(samples[0]); broken.legal[broken.legal.length - 1] = false;
jsNegatives.push(expectReject('illegal_mask', () => nativePolicyValueScores(candidate.body, broken)));
broken = structuredClone(samples[0]); broken.nodes[0][0] = NaN;
jsNegatives.push(expectReject('nan_node', () => nativePolicyValueScores(candidate.body, broken)));
broken = structuredClone(samples[0]);
let pair;
for (let r = 0; r < 3 && !pair; r++) for (let i = 0; i < broken.nodes.length && !pair; i++)
  if (broken.relations[r][i].length) pair = [r, i, broken.relations[r][i][0]];
assert.ok(pair, 'Missing relation for negative fixture');
const [r, i, j] = pair; broken.relations[r][j] = broken.relations[r][j].filter(x => x !== i);
jsNegatives.push(expectReject('asymmetric_relation', () => nativePolicyValueScores(candidate.body, broken)));
jsNegatives.push(expectReject('test_only_flag_required', () => nativePolicyValueTensorScoresForTest(testWeights, samples[0], 11, {})));

const py = await child(resolve(root, 'web/tools/verify_native_policy_value_core_v1.py'),
  { candidate_json: migrated.candidate_json, candidate_sha256: migrated.candidate_sha256, samples, test_weights: testWeights },
  'cpu_cuda_gradient_and_negative_fixture');
assert.equal(py.status, 'PY_BOUNDED_NUMERICAL_PROBE');
const maximum = { cpu: { logits: 0, probabilities: 0, value: 0 }, cuda: { logits: 0, probabilities: 0, value: 0 },
  cpu_cuda: { logits: 0, probabilities: 0, value: 0 } };
function compare(a, b, target) {
  assert.equal(a.logits.length, b.logits.length); assert.equal(a.probabilities.length, b.probabilities.length);
  for (let i = 0; i < a.logits.length; i++) {
    target.logits = Math.max(target.logits, Math.abs(a.logits[i] - b.logits[i]));
    target.probabilities = Math.max(target.probabilities, Math.abs(a.probabilities[i] - b.probabilities[i]));
  }
  target.value = Math.max(target.value, Math.abs(a.value - b.value));
}
for (let k = 0; k < samples.length; k++) for (const mode of ['normal', 'test_only_nonzero_value']) {
  const cpu = py.devices.cpu.rows[k][mode], cuda = py.devices.cuda.rows[k][mode], js = jsRows[k][mode];
  compare(cpu, js, maximum.cpu); compare(cuda, js, maximum.cuda); compare(cpu, cuda, maximum.cpu_cuda);
  assert.ok(Number.isFinite(cpu.value) && Number.isFinite(cuda.value) && Number.isFinite(js.value));
  for (let j = 0; j < samples[k].legal.length; j++) if (!samples[k].legal[j])
    assert.equal(cpu.probabilities[j] + cuda.probabilities[j] + js.probabilities[j], 0);
}
compare(transport, jsRows[0].normal, maximum.cpu);
for (const v of Object.values(maximum)) for (const x of Object.values(v))
  assert.ok(Number.isFinite(x) && x <= 1e-4, `Parity error exceeds tolerance: ${x}`);
assert.ok(jsRows.some(row => Math.abs(row.test_only_nonzero_value.value) > 1e-6), 'Nonzero value branch not exercised');
for (const [path, hash] of observed) { guard(); assert.equal(sha(await readFile(path)), hash, `Source/input drift: ${path}`); }
guard();
const report = { schema: 'native-policy-value-core-bounded-verification-v1', status: 'PASS_NUMERICAL_FIXTURE_NOT_TRAINED',
  parent_sha256: sha(candidateRaw), candidate_sha256: migrated.candidate_sha256,
  prepared: selected.map(x => ({ id: x.row.id, split: x.row.split, sha256: x.sha256,
    state_sha256: x.row.sourceStateHash, skip_feature: x.skip, filename: x.path })),
  exact_parent_tensor_count: 20, b_js_policy_exact_for_six_rows: true,
  max_absolute_errors: maximum, tolerance: 1e-4, nonzero_branch: 'explicit test-only raw tensor, not a candidate',
  gradient_and_two_step_adam: Object.fromEntries(Object.entries(py.devices).map(([name, data]) => [name,
    { value_only_grad: data.value_only_grad, policy_only_value_grads_are_none: data.policy_only_value_grads_are_none,
      combined_loss: data.combined_loss, adam_two_steps: data.adam_two_steps }])), python_rejections: py.rejected, js_rejections: jsNegatives,
  child_outcomes: childOutcomes, elapsed_ms: performance.now() - started, node_version: process.version,
  absolute_deadline_epoch_ms: absoluteDeadlineEpochMs, relative_budget_ms: Math.min(90000, initialRemainingMs),
  torch_version: py.torch_version, cuda_version: py.cuda_version, cuda_device: py.cuda_device,
  source_and_input_hashes: Object.fromEntries(observed),
  limitations: ['Prepared development states only; validation rows are numerical fixtures, not fit or blind evaluation.',
    'Two Adam steps are isolated smoke; no resulting model exported, no recovery/supervision test or strength claim.',
    'Python seal and raw hashes do not independently authenticate the original fit receipt or game rules.',
    'Dependencies and system/GPU environment are not exhaustively hashed; loaded JS modules precede source hashing.',
    'Each sequential child has a 45s cap; the absolute deadline and 90s total guard are cooperative and cannot preempt synchronous Node work.',
    'Hard-kill recovery is not tested.'] };
const reportText = `${JSON.stringify(report, null, 2)}\n`;
await writeNew('report.json', reportText);
console.log(JSON.stringify({ status: report.status, output: resolve(out, 'report.json'), sha256: sha(reportText),
  elapsed_ms: report.elapsed_ms, max_absolute_errors: maximum }));
