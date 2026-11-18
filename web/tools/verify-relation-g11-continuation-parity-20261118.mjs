// Read-only g11 live-JS encoding and same-input JS/PyTorch forward comparison.
// No teacher search, training, product routing, or strength evaluation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { isAbsolute, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { fastPolicyCandidates } from '../web前端/MultiplayerSearch.js';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { encodeDefensiveNeuralPosition } from './defensive-neural-encoder-v1.mjs';
import { defensiveNeuralScores } from './defensive-neural-inference-v1.mjs';
import { unseal } from './neural-posttraining-data-v2.mjs';
import { prepareRelationAssets } from './relation-arena-adapter-20261118.mjs';

const args = process.argv.slice(2), root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
function option(name) {
  const index = args.indexOf(name), value = args[index + 1];
  assert.ok(index >= 0 && value && isAbsolute(value), `Required absolute ${name}`);
  return resolve(value);
}
const profile = { strategy: 'relation-policy-g11-v1', timeLimitMs: 10000,
  candidatePath: option('--candidate'), fitReceiptPath: option('--fit-receipt'),
  datasetManifestPath: option('--dataset-manifest'), pythonPath: option('--python') };
assert.equal(dirname(profile.candidatePath).toLowerCase(), dirname(profile.fitReceiptPath).toLowerCase());
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const assets = await prepareRelationAssets({ profiles: [profile] });
const receipt = unseal(JSON.parse(await readFile(profile.fitReceiptPath)));
const manifest = JSON.parse(await readFile(profile.datasetManifestPath));
const checkpointPath = resolve(dirname(profile.fitReceiptPath), 'prepare-checkpoint.json');
const checkpointBytes = await readFile(checkpointPath), checkpoint = unseal(JSON.parse(checkpointBytes));
const continuationProtocol = resolve(root, 'working/docs/verification/high-level-ai-20261117/CONTINUATION-STANDARD-G11-PROTOCOL-v1-20261118.md');
assert.equal(sha(checkpointBytes), receipt.preparation_checkpoint_sha256);
assert.equal(checkpoint.identity, receipt.progress_identity);
assert.ok(isDeepStrictEqual(checkpoint.completed, receipt.prepared_units));
assert.equal(manifest.samples.length, 120, 'This check requires exactly 120 prepared units');
assert.equal(checkpoint.completed.length, manifest.samples.length);
const rows = [], inputHashes = { [checkpointPath]: sha(checkpointBytes), [continuationProtocol]: sha(await readFile(continuationProtocol)) };
function liveObservation(engine) {
  const before = engine._captureReplayState(), state = serializeEngineState(engine);
  const moves = fastPolicyCandidates(engine).map(move => ({ point: move.point, features: [...move.features, 0] }));
  moves.push({ point: null, features: [...Array(16).fill(0), 1] });
  const encoded = encodeDefensiveNeuralPosition(engine, moves);
  assert.equal(encoded.nodes.length, 66); assert.equal(encoded.legal.length, 67);
  assert.equal(encoded.legal[66], true);
  const native = new Set(engine.getLegalMoves().map(move => engine._keyToIdx.get(move.point.join(','))));
  assert.equal(native.size, encoded.legal.filter(Boolean).length - 1);
  assert.ok([...native].every(index => encoded.legal[index]));
  assert.ok(isDeepStrictEqual(engine._captureReplayState(), before), 'Live encoding changed complete engine state');
  assert.deepEqual(serializeEngineState(engine), state);
  return encoded;
}
const splits = { train: 0, validation: 0 };
for (let i = 0; i < manifest.samples.length; i++) {
  const record = manifest.samples[i], indexed = checkpoint.completed[i];
  assert.equal(indexed.id, record.id); assert.equal(indexed.path, `${String(i).padStart(8, '0')}.json`);
  const samplePath = resolve(dirname(profile.datasetManifestPath), record.path);
  const sampleBytes = await readFile(samplePath), sample = unseal(JSON.parse(sampleBytes));
  assert.equal(sha(sampleBytes), record.sha256); assert.equal(sample.id, record.id);
  assert.equal(sample.split, record.split); assert.ok(Object.hasOwn(splits, sample.split)); splits[sample.split]++;
  assert.equal(sample.identity, manifest.identity); assert.equal(sample.sourceStateHash, digest(sample.sourceState));
  const unitPath = resolve(dirname(profile.fitReceiptPath), 'prepared', indexed.path);
  const unitBytes = await readFile(unitPath), unit = unseal(JSON.parse(unitBytes));
  assert.equal(sha(unitBytes), indexed.sha256); inputHashes[unitPath] = sha(unitBytes);
  assert.equal(unit.schema, 'lifeline-defensive-neural-prepared-unit-v1');
  assert.equal(unit.identity, checkpoint.identity); assert.equal(unit.index, i);
  assert.equal(unit.id, record.id); assert.equal(unit.split, record.split);
  assert.equal(unit.sample_sha256, record.sha256); assert.equal(unit.sourceStateHash, sample.sourceStateHash);
  assert.ok(isDeepStrictEqual(unit.qualification.search, sample.label.search));
  assert.ok(isDeepStrictEqual(unit.qualification.contract, manifest.contract));
  assert.equal(unit.encoded.id, record.id); assert.equal(unit.encoded.split, record.split);
  assert.equal(unit.encoded.sourceStateHash, sample.sourceStateHash);
  const engine = engineFromTrainingState(sample.sourceState);
  assert.deepEqual(serializeEngineState(engine), sample.sourceState);
  const live = liveObservation(engine);
  for (const field of ['size', 'nodes', 'relations', 'legal', 'actions'])
    assert.ok(isDeepStrictEqual(live[field], unit.encoded[field]), `Live/prepared mismatch: ${record.id} ${field}`);
  const target = Array(67).fill(0);
  for (const move of sample.label.moves) {
    const index = move.point === null ? 66 : engine._keyToIdx.get(move.point.join(','));
    assert.ok(Number.isInteger(index)); target[index] = move.target;
  }
  assert.ok(isDeepStrictEqual(target, unit.encoded.target), `Prepared target mismatch: ${record.id}`);
  rows.push({ id: record.id, split: record.split, stateHash: sample.sourceStateHash,
    observation: { ...live, target: unit.encoded.target } });
}
assert.deepEqual(splits, { train: 96, validation: 24 });

const settings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', deferTerritoryUpdates: true, protectionRule: 'duel-first-unprotected-v1' };
for (const [id, black, white] of [['c', [0, 1], [9, 1]], ['d', [0, 2], [8, 2]]]) {
  const engine = new GameEngine(settings); engine._isReplayingBatch = true;
  assert.equal(engine.playMove(black).success, true); assert.equal(engine.playMove(white).success, true);
  assert.equal(engine.gameOver, false);
  for (const suffix of ['opening', 'after-pass']) {
    if (suffix === 'after-pass') { assert.equal(engine.skipTurn().success, true); assert.equal(engine.gameOver, false); }
    const state = serializeEngineState(engine), observation = liveObservation(engine);
    // Dummy legal target is required by make_tensors but plays no role in logits.
    rows.push({ id: `${id}-${suffix}`, split: 'development', stateHash: digest(state),
      observation: { ...observation, target: [...Array(66).fill(0), 1] } });
  }
}
const candidateBytes = await readFile(profile.candidatePath);
assert.equal(rows.length, 124, 'Expected 120 dataset and four development/history cases');
assert.equal(sha(candidateBytes), assets.byProfile[0].candidateSha256);
const candidate = JSON.parse(candidateBytes).body;
const js = rows.map(row => defensiveNeuralScores(candidate, row.observation));
const script = `import json,sys,torch\nfrom train_defensive_neural_v1 import Policy,make_tensors\nx=json.load(sys.stdin)\nm=Policy();m.load_state_dict({k:torch.tensor(v,dtype=torch.float32) for k,v in x['weights'].items()},strict=True);m.eval()\nt=make_tensors(x['samples'],torch.device('cpu'))\nwith torch.no_grad():\n z=m(t[0],t[1],t[2]);p=torch.softmax(z.masked_fill(~t[3],float('-inf')),dim=1);a=z.masked_fill(~t[3],float('-inf')).argmax(dim=1)\nprint(json.dumps({'logits':z.tolist(),'probabilities':p.tolist(),'argmax':a.tolist()},allow_nan=False))`;
const child = spawnSync(profile.pythonPath, ['-c', script], { cwd: resolve(root, 'web/tools'), encoding: 'utf8',
  input: JSON.stringify({ weights: candidate.weights, samples: rows.map(row => row.observation) }),
  timeout: 120000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
assert.equal(child.status, 0, child.stderr || child.error?.message);
const py = JSON.parse(child.stdout);
assert.equal(py.logits.length, rows.length); assert.equal(py.probabilities.length, rows.length);
assert.equal(py.argmax.length, rows.length);
const tolerance = 1e-4;
const reports = rows.map((row, i) => {
  assert.equal(py.logits[i].length, 67); assert.equal(py.probabilities[i].length, 67);
  let maxLogitError = 0, maxProbabilityError = 0, selected = -1;
  for (let j = 0; j < 67; j++) {
    assert.ok(Number.isFinite(py.logits[i][j]) && Number.isFinite(py.probabilities[i][j]));
    maxLogitError = Math.max(maxLogitError, Math.abs(js[i].logits[j] - py.logits[i][j]));
    maxProbabilityError = Math.max(maxProbabilityError, Math.abs(js[i].probabilities[j] - py.probabilities[i][j]));
    if (row.observation.legal[j] && (selected < 0 || js[i].logits[j] > js[i].logits[selected])) selected = j;
    if (!row.observation.legal[j]) assert.equal(py.probabilities[i][j], 0);
  }
  return { id: row.id, split: row.split, stateHash: row.stateHash, maxLogitError, maxProbabilityError,
    jsArgmax: selected, pythonArgmax: py.argmax[i], passIndex: 66,
    matches: maxLogitError <= tolerance && maxProbabilityError <= tolerance && selected === py.argmax[i] };
});
for (const [path, expected] of Object.entries({ ...assets.sourceHashes, ...inputHashes }))
  assert.equal(sha(await readFile(path)), expected, `Input changed during parity: ${path}`);
const base = resolve(root, 'working/tmp/high-level-ai-20261117/arena');
await mkdir(base, { recursive: true });
const directory = await mkdtemp(resolve(base, 'relation-g11-continuation-parity-'));
const passed = reports.every(row => row.matches);
const report = { schema: 'relation-g11-continuation-same-input-parity-20261118', status: passed ? 'PASS' : 'MISMATCH',
  scope: '120 prepared live-JS encodings plus four development/history states; same-input JS vs Python F32 forward only',
  limitations: ['No independent Python rules or encoder comparison; no strength, product admission, or training claim.'],
  observedUtc: new Date().toISOString(), candidate: assets.byProfile[0], sourceHashes: assets.sourceHashes,
  preparedCheckpointSha256: sha(checkpointBytes), preparedUnitHashes: inputHashes, scriptSha256: sha(await readFile(fileURLToPath(import.meta.url))),
  splitCounts: splits, tolerance, maxLogitError: Math.max(...reports.map(row => row.maxLogitError)),
  maxProbabilityError: Math.max(...reports.map(row => row.maxProbabilityError)), rows: reports };
await writeFile(resolve(directory, 'result.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ directory, status: report.status, rows: rows.length, splitCounts: splits,
  maxLogitError: report.maxLogitError, maxProbabilityError: report.maxProbabilityError }));
if (!passed) process.exitCode = 78;
