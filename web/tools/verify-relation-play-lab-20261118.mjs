// Bounded, read-only Node parity of an already-built isolated lab. No teacher/Python/browser.
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, open, readFile, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { fastPolicyCandidates } from '../web前端/MultiplayerSearch.js';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { readDefensiveManifest, readDefensiveSample, checkDefensiveSplits } from './train-defensive-policy-v1.mjs';
import { encodeDefensiveNeuralPosition } from './defensive-neural-encoder-v1.mjs';
import { defensiveNeuralScores } from './defensive-neural-inference-v1.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), base = resolve(root, 'working/tmp/high-level-ai-20261117');
const sha = x => createHash('sha256').update(x).digest('hex'), digest = x => sha(JSON.stringify(x));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const same = isDeepStrictEqual, hex = x => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const unseal = v => { const { integrity, ...body } = v ?? {}; check(integrity === digest(body), 'Evidence seal mismatch'); return body; };
const args = process.argv.slice(2);
check(args.length === 4 && ['--bundle', '--fit-root'].every(x => args.filter(y => y === x).length === 1),
  'Usage: node verify-relation-play-lab-20261118.mjs --bundle ABS_BUNDLE --fit-root ABS_FIT_ROOT');
const option = flag => { const p = args[args.indexOf(flag) + 1]; check(isAbsolute(p ?? ''), `Use absolute ${flag}`); return resolve(p); };
const realBase = await realpath(base), bundle = await realpath(option('--bundle')), fit = await realpath(option('--fit-root'));
check(within(bundle, await realpath(resolve(base, 'relation-play-lab'))) && within(fit, realBase), 'Bundle or fit root outside local workspace');
const started = Date.now(), deadline = started + 300000;
const budget = () => check(Date.now() < deadline, 'Parity soft deadline reached');
const inputs = new Map();
async function read(path) { const data = await readFile(path), previous = inputs.get(path); check(!previous || previous === sha(data), `Input changed: ${path}`); inputs.set(path, sha(data)); return data; }
async function bundleFile(name) {
  check(typeof name === 'string' && name.length > 0 && !name.startsWith('/') && !name.includes('\\')
    && !name.split('/').some(part => !part || part === '.' || part === '..'), 'Invalid bundle resource path');
  const path = resolve(bundle, ...name.split('/')), info = await lstat(path), actual = await realpath(path);
  check(info.isFile() && !info.isSymbolicLink() && within(actual, bundle) && norm(actual) === norm(path), 'Bundle resource escapes or uses a link');
  return read(path);
}
const manifestRaw = await bundleFile('offline-manifest.json'), bundleManifest = JSON.parse(manifestRaw);
const receiptRaw = await bundleFile('build-receipt.json'), buildReceipt = unseal(JSON.parse(receiptRaw));
check(bundleManifest.schema === 'lifeline-relation-play-lab-v1' && hex(bundleManifest.version)
  && basename(bundle).toLowerCase() === bundleManifest.version && Array.isArray(bundleManifest.files)
  && buildReceipt.schema === 'lifeline-relation-play-lab-build-v1' && buildReceipt.version === bundleManifest.version,
'Bundle manifest/receipt mismatch');
check(bundleManifest.worker?.path === 'offline-worker.js' && hex(bundleManifest.worker.template_sha256)
  && digest({ schema: 'lifeline-relation-play-lab-v1', files: bundleManifest.files,
    workerTemplateSha256: bundleManifest.worker.template_sha256 }) === bundleManifest.version,
'Content-addressed package identity mismatch');
const workerBytes = await bundleFile('offline-worker.js');
check(workerBytes.length === bundleManifest.worker.size && sha(workerBytes) === bundleManifest.worker.sha256, 'Offline worker drift');
const listed = new Map();
for (const entry of bundleManifest.files) {
  check(entry && typeof entry.path === 'string' && !listed.has(entry.path) && Number.isSafeInteger(entry.size)
    && entry.size >= 0 && hex(entry.sha256), 'Invalid or duplicate resource record');
  const raw = await bundleFile(entry.path);
  check(raw.length === entry.size && sha(raw) === entry.sha256, `Bundle resource mismatch: ${entry.path}`);
  listed.set(entry.path, entry.sha256); budget();
}
check(buildReceipt.packaged_resources === listed.size && buildReceipt.entry_path === 'web/tools/relation-play-lab-20261118/index.html',
  'Build receipt resource scope mismatch');
for (const name of ['web/tools/relation-play-lab-20261118/index.html', 'web/tools/relation-play-lab-20261118/config.mjs',
  'web/tools/relation-play-lab-20261118/state.mjs', 'web/tools/relation-play-lab-20261118/decision.mjs',
  'web/tools/relation-play-lab-20261118/worker.mjs', 'web/assets/candidate.json']) check(listed.has(name), `Missing lab resource: ${name}`);
const loadModule = name => import(`${pathToFileURL(resolve(bundle, ...name.split('/'))).href}?verified=${listed.get(name)}`);
const { LAB_CONFIG } = await loadModule('web/tools/relation-play-lab-20261118/config.mjs');
const { engineFromRelationState } = await loadModule('web/tools/relation-play-lab-20261118/state.mjs');
const { relationPlayDecision } = await loadModule('web/tools/relation-play-lab-20261118/decision.mjs');
const candidateRaw = await bundleFile('web/assets/candidate.json'), candidate = JSON.parse(candidateRaw).body;
const fitReceiptRaw = await read(resolve(fit, 'fit-receipt.json')), fitReceipt = unseal(JSON.parse(fitReceiptRaw));
const fitPrep = unseal(JSON.parse(await read(resolve(fit, 'preparation.json'))));
check(typeof fitPrep.data_root === 'string' && isAbsolute(fitPrep.data_root), 'Fit dataset path missing');
const data = await realpath(fitPrep.data_root); check(within(data, realBase), 'Dataset outside workspace');
const loaded = await readDefensiveManifest(data), dataset = loaded.manifest;
await read(resolve(data, 'manifest.json'));
const fitCandidateRaw = await read(resolve(fit, 'candidate.json'));
check(sha(candidateRaw) === sha(fitCandidateRaw) && sha(candidateRaw) === buildReceipt.candidate_sha256
  && sha(candidateRaw) === fitReceipt.candidate_sha256 && LAB_CONFIG.candidateSha256 === sha(candidateRaw)
  && LAB_CONFIG.candidateURL === '../../assets/candidate.json' && candidate?.identity === fitReceipt.identity
  && LAB_CONFIG.candidateIdentity === candidate.identity && buildReceipt.candidate_identity === candidate.identity
  && candidate.schema === 'lifeline-defensive-relation-policy-v1' && candidate.runtime_admitted === false
  && candidate.status === 'FIT_PENDING_SOURCE_RECEIPT_AND_STRENGTH_VERIFICATION'
  && candidate.config?.architecture === 'relation-policy-g11-v1' && candidate.config.testOnly === false
  && candidate.config.dataset === loaded.manifestHash && same(candidate.config.sources, fitReceipt.source_hashes)
  && fitReceipt.schema === 'lifeline-defensive-neural-qualified-fit-receipt-v1'
  && fitReceipt.status === 'QUALIFIED_POLICY_FIT_NOT_STRENGTH_VERIFIED'
  && sha(fitReceiptRaw) === buildReceipt.fit_receipt_sha256 && sha(fitReceiptRaw) === LAB_CONFIG.receiptSha256
  && buildReceipt.sources?.['input/candidate.json'] === sha(candidateRaw)
  && buildReceipt.sources?.['input/fit-receipt.json'] === sha(fitReceiptRaw)
  && buildReceipt.sources?.['input/dataset-manifest.json'] === loaded.manifestHash
  && loaded.manifestHash === buildReceipt.dataset_manifest_sha256 && loaded.manifestHash === LAB_CONFIG.manifestSha256
  && loaded.manifestHash === fitReceipt.dataset_manifest_sha256 && loaded.manifestHash === fitPrep.dataset_manifest_sha256
  && same(LAB_CONFIG.settings, { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
    rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1', startPlayer: 'BLACK' }),
'Candidate, fit receipt, dataset or lab identity mismatch');
// The reference code must still match the receipt-bound source; compare each
// packaged training source to that same frozen byte hash where included.
for (const [path, expected] of Object.entries(fitReceipt.source_hashes ?? {})) {
  check(hex(expected) && sha(await read(resolve(root, path))) === expected, `Fit source drift: ${path}`);
  if (listed.has(path)) check(listed.get(path) === expected, `Packaged training source differs: ${path}`);
}
const checkpointRaw = await read(resolve(fit, 'prepare-checkpoint.json')), checkpoint = unseal(JSON.parse(checkpointRaw));
check(sha(checkpointRaw) === fitReceipt.preparation_checkpoint_sha256 && checkpoint.identity === fitReceipt.progress_identity
  && same(checkpoint.completed, fitReceipt.prepared_units) && [40, 120].includes(dataset.samples.length)
  && checkpoint.completed?.length === dataset.samples.length, 'Fit preparation checkpoint mismatch');
const splits = { train: 0, validation: 0 }, rows = [], samples = [];
for (let i = 0; i < dataset.samples.length; i++) {
  budget();
  const record = dataset.samples[i], index = checkpoint.completed[i], samplePath = resolve(data, record.path);
  const sample = await readDefensiveSample(data, dataset, record), sampleRaw = await read(samplePath);
  check(sha(sampleRaw) === record.sha256 && fitReceipt.sample_sha256?.[record.id] === record.sha256
    && sample.id === record.id && sample.split === record.split && Object.hasOwn(splits, sample.split)
    && sample.identity === dataset.identity && sample.sourceStateHash === digest(sample.sourceState), 'Original sample mismatch');
  const unitPath = resolve(fit, 'prepared', index.path), unitRaw = await read(unitPath), unit = unseal(JSON.parse(unitRaw));
  check(index.id === record.id && index.path === `${String(i).padStart(8, '0')}.json` && sha(unitRaw) === index.sha256
    && unit.schema === 'lifeline-defensive-neural-prepared-unit-v1' && unit.identity === checkpoint.identity && unit.index === i
    && unit.id === record.id && unit.split === record.split && unit.sample_sha256 === record.sha256
    && unit.sourceStateHash === sample.sourceStateHash && unit.encoded?.id === record.id
    && unit.encoded?.split === record.split && unit.encoded?.sourceStateHash === sample.sourceStateHash
    && same(unit.qualification?.search, sample.label.search) && same(unit.qualification?.contract, dataset.contract), 'Prepared unit mismatch');
  const state = sample.sourceState, before = JSON.stringify(state), labEngine = engineFromRelationState(state);
  check(same(serializeEngineState(labEngine), state) && JSON.stringify(state) === before, `Lab restore mismatch: ${record.id}`);
  const engine = engineFromTrainingState(state);
  check(same(serializeEngineState(engine), state), `Reference restore mismatch: ${record.id}`);
  const native = engine.getLegalMoves().map(move => engine._keyToIdx.get(move.point.join(',')));
  const moves = fastPolicyCandidates(engine).map(move => ({ point: move.point, features: [...move.features, 0] }));
  moves.push({ point: null, features: [...Array(16).fill(0), 1] });
  const observation = encodeDefensiveNeuralPosition(engine, moves);
  const mask = Array(67).fill(false); for (const index of native) mask[index] = true; mask[66] = true;
  check(same(observation.legal, mask), `Native legal mask mismatch: ${record.id}`);
  for (const key of ['size', 'nodes', 'relations', 'legal', 'actions'])
    check(same(observation[key], unit.encoded[key]), `Prepared/reference ${key} mismatch: ${record.id}`);
  const target = Array(67).fill(0);
  for (const move of sample.label.moves) {
    const index = move.point === null ? 66 : engine._keyToIdx.get(move.point.join(','));
    check(Number.isInteger(index), 'Invalid label point'); target[index] = move.target;
  }
  check(same(target, unit.encoded.target), `Prepared target mismatch: ${record.id}`);
  const logits = defensiveNeuralScores(candidate, observation).logits, lab = relationPlayDecision(candidate, state);
  let selected = -1;
  for (let index = 0; index < logits.length; index++) if (mask[index] && (selected < 0 || logits[index] > logits[selected])) selected = index;
  const point = selected === 66 ? null : [...engine.validPositions[selected]];
  check(selected >= 0 && same(lab.legal, mask) && same(lab.logits, logits) && lab.selectedIndex === selected && same(lab.point, point)
    && same(serializeEngineState(engine), state) && same(serializeEngineState(labEngine), state) && JSON.stringify(state) === before,
  `Lab decision parity or state contamination: ${record.id}`);
  check(target.every((q, index) => Number.isFinite(q) && q >= 0 && (mask[index] || q === 0))
    && Math.abs(target.reduce((sum, q) => sum + q, 0) - 1) < 1e-5, `Invalid target distribution: ${record.id}`);
  // Stable legal-action log-sum-exp: avoid log(softmax), which may underflow.
  const maxLogit = logits[selected], normalizer = logits.reduce((sum, value, index) =>
    sum + (mask[index] ? Math.exp(value - maxLogit) : 0), 0);
  check(Number.isFinite(normalizer) && normalizer >= 1, `Invalid policy normalizer: ${record.id}`);
  const logNormalizer = Math.log(normalizer), crossEntropy = target.reduce((sum, q, index) =>
    sum + (q > 0 ? q * (logNormalizer - (logits[index] - maxLogit)) : 0), 0);
  const targetEntropy = -target.reduce((sum, q) => sum + (q > 0 ? q * Math.log(q) : 0), 0);
  const bestSetSize = target.filter(q => q > 0).length, passProbability = Math.exp(logits[66] - maxLogit) / normalizer;
  check(bestSetSize > 0 && Number.isFinite(crossEntropy) && Number.isFinite(targetEntropy)
    && Number.isFinite(passProbability), `Invalid fitting metrics: ${record.id}`);
  splits[sample.split]++; samples.push(sample);
  rows.push({ id: sample.id, split: sample.split, state_sha256: sample.sourceStateHash, legal_placements: native.length,
    selected_index: selected, selected_point: point, logits_sha256: digest(logits),
    label_best_argmax_hit: target[selected] > 0, best_set_size: bestSetSize, pass_target: target[66],
    cross_entropy_nats: crossEntropy, target_entropy_nats: targetEntropy, kl_nats: crossEntropy - targetEntropy,
    pass_probability: passProbability });
}
checkDefensiveSplits(samples);
const expectedSplits = dataset.samples.length === 40 ? { train: 32, validation: 8 } : { train: 96, validation: 24 };
check(same(splits, expectedSplits), 'Unexpected dataset split');
const fittingMetrics = Object.fromEntries(['train', 'validation'].map(split => {
  const group = rows.filter(row => row.split === split), mean = field => group.reduce((sum, row) => sum + row[field], 0) / group.length;
  const hits = group.filter(row => row.label_best_argmax_hit).length;
  return [split, { count: group.length, label_best_argmax_hits: hits, label_best_argmax_hit_rate: hits / group.length,
    mean_cross_entropy_nats: mean('cross_entropy_nats'), mean_target_entropy_nats: mean('target_entropy_nats'),
    mean_kl_nats: mean('kl_nats'), mean_pass_probability: mean('pass_probability'), mean_best_set_size: mean('best_set_size') }];
}));
const exemplar = samples[0].sourceState, negativeCases = [
  ['wrong_rules', x => { x.rulesVersion = 'territory-v2'; }],
  ['missing_history', x => { delete x.historyHashes; }],
  ['duplicate_grid', x => { x.gridEntries[1] = [...x.gridEntries[0]]; }],
  ['invalid_root_identity', x => { x.rootStateIdentity = 'invalid'; }],
];
const negatives = [];
for (const [name, mutate] of negativeCases) {
  const state = structuredClone(exemplar); mutate(state); const before = JSON.stringify(state); let rejected = false;
  try { engineFromRelationState(state); } catch { rejected = true; }
  check(rejected && JSON.stringify(state) === before, `Negative case was not rejected safely: ${name}`);
  negatives.push({ name, rejected });
}
for (const [path, expected] of inputs) { budget(); check(sha(await readFile(path)) === expected, `Input drift during verification: ${path}`); }
const result = { schema: 'lifeline-relation-play-lab-node-parity-v1', status: 'PASS', observed_at_utc: new Date().toISOString(),
  bundle_version: bundleManifest.version, bundle_manifest_sha256: sha(manifestRaw), build_receipt_sha256: sha(receiptRaw),
  fit_receipt_sha256: sha(fitReceiptRaw), dataset_manifest_sha256: loaded.manifestHash, candidate_sha256: sha(candidateRaw),
  candidate_identity: candidate.identity, runtime_admitted: false, split_counts: splits, fitting_metrics: fittingMetrics, rows, negative_cases: negatives,
  bundle_resource_count: listed.size, input_hashes: Object.fromEntries(inputs),
  scope: 'Node F64 packaged-lab parity and finite-teacher target fit; CE, target entropy and KL in nats, best-set hit means selected action has positive target. No teacher search, Python, browser or strength claim.',
  limitation: 'The 300-second in-process deadline is cooperative between operations; a single synchronous call may exceed it.' };
const actualRoot = await realpath(root), scratch = await realpath(resolve(root, 'working/tmp'));
check(norm(scratch) === norm(resolve(actualRoot, 'working/tmp')), 'Scratch root resolves outside checkout');
const outParent = resolve(base, 'relation-play-lab-verification');
try { await mkdir(outParent); } catch (error) { if (error.code !== 'EEXIST') throw error; }
check(norm(await realpath(outParent)) === norm(outParent), 'Verification directory is a junction');
const out = await mkdtemp(resolve(outParent, 'node-parity-')), resultPath = resolve(out, 'result.json');
const dataBytes = Buffer.from(`${JSON.stringify(result, null, 2)}\n`), output = await open(resultPath, 'wx');
try { await output.writeFile(dataBytes); await output.sync(); } finally { await output.close(); }
console.log(JSON.stringify({ status: result.status, result_path: resultPath, sha256: sha(dataBytes), rows: rows.length,
  split_counts: splits, fitting_metrics: fittingMetrics, negative_cases: negatives, runtime_admitted: false }));
