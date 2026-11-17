// Independent, individually runnable g5-only fixtures; not a strength result.
// Invoke each stage in a bounded Windows Job Object and preserve its output.
import assert from 'node:assert/strict';
import { copyFile, cp, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { fastPolicyCandidates } from '../web前端/MultiplayerSearch.js';
import { defensiveDataMain, engineFromTrainingState, SOURCES } from './defensive-training-data-v1.mjs';
import { defensiveTrainMain, encodeDefensiveNeuralSample, loadDefensiveDataset } from './train-defensive-policy-v1.mjs';
import { encodeDefensiveNeuralPosition } from './defensive-neural-encoder-v1.mjs';
import { defensiveNeuralScores } from './defensive-neural-inference-v1.mjs';
import { atomic, lease, root, sealed, sha, unseal } from './neural-posttraining-data-v2.mjs';

const option = name => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
const stage = option('--stage'), requestedRoot = option('--run-root');
const stages = ['setup', 'encoder-live', 'linear-start', 'linear-source-drift', 'linear-resume', 'linear-clean', 'linear-compare',
  'prepare-crash', 'prepare-recover', 'prepare-corrupt', 'prepare-identity-drift', 'neural-start', 'neural-needs-resume', 'neural-resume', 'neural-clean', 'neural-compare',
  'stdio-unicode', 'direct-cpu-kill', 'direct-cpu-compare', 'cuda-clean', 'direct-cuda-kill', 'direct-cuda-compare',
  'pause', 'duplicate', 'parity-0', 'parity-1',
  'checkpoint-corrupt', 'candidate-seal-corrupt', 'sample-corrupt'];
assert.ok(stages.includes(stage) && requestedRoot, 'Provide --run-root and a valid --stage');
const base = resolve(root, 'working/tmp/defensive-neural-fixtures');
const dir = resolve(requestedRoot);
assert.ok(dir.toLowerCase().startsWith(`${base.toLowerCase()}\\`) || dir.startsWith(`${base}/`), 'Run root outside fixtures');
const directKill = ['direct-cpu-kill', 'direct-cuda-kill'].includes(stage);
const jobRoot = directKill ? resolve(dir, stage) : resolve(dir, 'supervision', stage);
const jobPath = resolve(jobRoot, 'job.json');
const python = option('--python');
assert.ok(python && isAbsolute(python), 'Supply an absolute --python executable path');
const self = fileURLToPath(import.meta.url), supervisor = resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs');
if (process.argv.includes('--create-job')) {
  assert.equal(process.platform, 'win32', 'These stage jobs require the Windows Job Object guardian');
  await mkdir(jobRoot, { recursive: true });
  const identityFiles = [...new Set([supervisor, self, python, ...SOURCES.map(path => resolve(root, path)),
    ...['train-defensive-policy-v1.mjs', 'defensive-neural-encoder-v1.mjs', 'defensive-neural-inference-v1.mjs',
      'defensive-neural-prepare-v1.mjs', 'train_defensive_neural_v1.py'].map(path => resolve(root, 'web/tools', path))])];
  let command = [process.execPath, self, '--stage', stage, '--run-root', dir, '--python', python, '--supervision-root', jobRoot];
  if (directKill) {
    const data = resolve(dir, 'data'), manifestPath = resolve(data, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath));
    assert.ok(Array.isArray(manifest.samples), 'Run setup before creating the direct training job');
    for (const row of manifest.samples) {
      assert.ok(/^[-a-zA-Z0-9_]{1,100}$/.test(row.id) && row.path === `samples/${row.id}.json`, 'Invalid sample path');
      identityFiles.push(resolve(data, row.path));
    }
    identityFiles.push(manifestPath);
    const guardianName = `Local\\LIFELINE-J-${sha((await realpath(jobRoot)).toLowerCase())}`;
    command = [process.execPath, resolve(root, 'web/tools/train-defensive-policy-v1.mjs'),
      '--data-root', data, '--run-root', jobRoot, '--architecture', 'relation-policy-g11-v1',
      '--test-only-small-board', '--device', stage === 'direct-cuda-kill' ? 'cuda' : 'cpu', '--python', python,
      '--updates', '3', '--batch-size', '2', '--learning-rate', '0.001', '--max-seconds', '40',
      '--verification-time-ms-per-label', '10000', '--max-new-units', '5', '--resume',
      '--test-kill-parent-after-step', '1', '--test-guardian-job-name', guardianName];
  }
  const job = { schema: 'lifeline-supervised-job-v1', run_root: jobRoot, cwd: root, command,
    identity_files: identityFiles, max_wall_seconds: directKill ? 120 : 60, worker_wall_seconds: 50,
    max_restarts: directKill ? 2 : 0, max_no_progress_exits: directKill ? 3 : 1,
    poll_ms: 250, stop_grace_seconds: 2 };
  await writeFile(jobPath, JSON.stringify(job, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ status: 'JOB_CREATED_NOT_RUN', jobPath, supervisor, max_wall_seconds: job.max_wall_seconds }));
  process.exit(0);
}
assert.ok(!directKill, 'Direct kill stages run the training entry through their generated supervised job');
assert.ok(option('--supervision-root') && resolve(option('--supervision-root')) === jobRoot,
  'Run each worker through its generated supervised job');
// The environment variable alone does not prove supervision. Ask Windows
// whether this exact process belongs to the guardian's named Job Object.
assert.equal(process.platform, 'win32', 'Stage workers require Windows Job Object supervision');
const jobName = `Local\\LIFELINE-J-${sha((await realpath(jobRoot)).toLowerCase())}`;
const jobProbe = `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class LifelineStageJobProbe {
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr OpenJobObject(uint access, bool inherit, string name);
 [DllImport("kernel32.dll", SetLastError=true)] public static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);
 [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
}
'@
$job = [LifelineStageJobProbe]::OpenJobObject(4, $false, '${jobName}')
if ($job -eq [IntPtr]::Zero) { throw 'Named guardian job unavailable' }
try {
  $p = Get-Process -Id ${process.pid}
  $inside = $false
  if (-not [LifelineStageJobProbe]::IsProcessInJob($p.Handle, $job, [ref]$inside) -or -not $inside) { throw 'Worker is outside guardian job' }
} finally { [void][LifelineStageJobProbe]::CloseHandle($job) }`;
const shell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
const probe = spawnSync(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
  Buffer.from(jobProbe, 'utf16le').toString('base64')], { windowsHide: true, encoding: 'utf8', timeout: 10000 });
assert.equal(probe.status, 0, probe.stderr || probe.error?.message || 'Guardian Job Object verification failed');
const progressPath = resolve(jobRoot, 'progress.json'), stageReceiptPath = resolve(jobRoot, 'stage-result.json');
const stageIdentity = sha(JSON.stringify({ schema: 'defensive-neural-fixture-stage-v1', stage, dir, python }));
const fixtureSnapshot = async () => {
  const entries = {};
  async function walk(path) {
    for (const item of await readdir(path, { withFileTypes: true })) {
      const next = resolve(path, item.name);
      if (next === resolve(dir, 'supervision')) continue;
      assert.ok(!item.isSymbolicLink(), 'Fixture cannot contain symlinks');
      if (item.isDirectory()) await walk(next);
      else if (item.isFile()) entries[relative(dir, next).replaceAll('\\', '/')] = sha(await readFile(next));
      else throw new Error('Unsupported fixture entry');
    }
  }
  await walk(dir);
  return Object.fromEntries(Object.entries(entries).sort(([a], [b]) => a.localeCompare(b)));
};
const existingStage = await readFile(stageReceiptPath, 'utf8').then(JSON.parse).catch(error => {
  if (error.code === 'ENOENT') return null; throw error;
});
if (existingStage) {
  const receipt = unseal(existingStage);
  assert.equal(receipt.identity, stageIdentity, 'Stage identity mismatch');
  assert.deepEqual(await fixtureSnapshot(), receipt.fixture, 'Completed fixture evidence changed');
  await atomic(progressPath, sealed({ identity: stageIdentity, status: 'COMPLETE', progress_units: 1 }));
  process.exit(0);
}
await atomic(progressPath, sealed({ identity: stageIdentity, status: 'RUNNING', progress_units: 0 }));
const input = resolve(dir, 'input.json'), data = resolve(dir, 'data');
const linear = resolve(dir, 'linear'), linearClean = resolve(dir, 'linear-clean');
const interrupted = resolve(dir, 'interrupted'), clean = resolve(dir, 'clean'), paused = resolve(dir, 'paused');
const cudaClean = resolve(dir, 'cuda-clean');
const prepareCrash = resolve(dir, 'prepare-crash');
const linearArgs = run => ['--data-root', data, '--run-root', run, '--updates', '3',
  '--verification-time-ms-per-label', '10000'];
const args = (run, dataset = data, device = 'cpu') => ['--data-root', dataset, '--run-root', run, '--architecture', 'relation-policy-g11-v1',
  '--test-only-small-board', '--device', device, '--python', python, '--updates', '3', '--batch-size', '2',
  '--learning-rate', '0.001', '--max-seconds', '40', '--verification-time-ms-per-label', '10000'];
const read = async (run, name) => JSON.parse(await readFile(resolve(run, name), 'utf8'));
function state(moves) {
  const engine = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: 'triangle',
    rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (const point of moves) assert.equal(engine.playMove(point).success, true);
  return serializeEngineState(engine);
}
console.log(JSON.stringify({ status: 'STARTED', stage, directory: dir }));
if (stage === 'setup') {
  await mkdir(dir, { recursive: true });
  await writeFile(input, JSON.stringify([
    { id: 'train', split: 'train', state: state([[2, 0], [3, 1], [0, 1], [0, 4]]) },
    { id: 'validation', split: 'validation', state: state([[1, 0], [0, 4], [1, 2], [3, 0]]) },
  ]));
  assert.equal(await defensiveDataMain(['--input', input, '--run-root', data, '--max-new-units', '10',
    '--time-ms-per-label', '10000', '--max-nodes-per-label', '100000']), 0);
} else if (stage === 'encoder-live') {
  // Synthetic graph witness: a stale cut edge is omitted; another intact
  // logical edge remains. Verify the live engine is not modified by encoding.
  const engine = new GameEngine({ gridSize: 5, playerCount: 2, boardShape: 'triangle',
    rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  const own = engine._getPlayerStates(engine.currentPlayer), enemy = engine._getPlayerStates('WHITE');
  engine._setState([2, 0], own.node); engine._setState([1, 0], enemy.line);
  engine._setState([0, 2], own.node); engine._setState([0, 1], own.line);
  engine._setState([2, 2], enemy.node); engine._setState([3, 1], enemy.line);
  engine._setState([0, 4], enemy.node); engine._setState([1, 3], own.line);
  engine.edges[engine.currentPlayer].add(engine._edgeKey([0, 0], [2, 0]));
  engine.edges[engine.currentPlayer].add(engine._edgeKey([0, 0], [0, 2]));
  engine.edges.WHITE.add(engine._edgeKey([4, 0], [2, 2]));
  engine.edges.WHITE.add(engine._edgeKey([4, 0], [0, 4]));
  const moves = engine.getLegalMoves().map(move => ({ point: move.point, features: Array(17).fill(0) }));
  moves.push({ point: null, features: [...Array(16).fill(0), 1] });
  const before = serializeEngineState(engine);
  const observation = encodeDefensiveNeuralPosition(engine, moves, { testOnly: true });
  const rootIndex = engine._keyToIdx.get('0,0'), cutIndex = engine._keyToIdx.get('2,0');
  const intactIndex = engine._keyToIdx.get('0,2');
  assert.ok(!observation.relations[1][rootIndex].includes(cutIndex));
  assert.ok(observation.relations[1][rootIndex].includes(intactIndex));
  const enemyRoot = engine._keyToIdx.get('4,0');
  assert.ok(observation.relations[2][enemyRoot].includes(engine._keyToIdx.get('2,2')));
  assert.ok(!observation.relations[2][enemyRoot].includes(engine._keyToIdx.get('0,4')));
  assert.deepEqual(serializeEngineState(engine), before);
  assert.throws(() => encodeDefensiveNeuralPosition(engine, moves.filter(move => move.point !== null), { testOnly: true }), /legality\/PASS/);
} else if (stage === 'linear-start') {
  assert.equal(await defensiveTrainMain([...linearArgs(linear), '--max-new-units', '1']), 75);
} else if (stage === 'linear-source-drift') {
  // Simulate a checkpoint made by different source bytes; a matching seal is
  // insufficient. This fixture tests the identity gate, not real source editing.
  const drift = resolve(dir, 'linear-drift'), path = resolve(drift, 'checkpoint.json');
  await mkdir(drift, { recursive: true });
  const cp = unseal(await read(linear, 'checkpoint.json'));
  const alternateSources = { 'web/tools/train-defensive-policy-v1.mjs': '0'.repeat(64),
    'web/web前端/DefensiveTrainingTeacher.js': sha(await readFile(resolve(root, 'web/web前端/DefensiveTrainingTeacher.js'))) };
  cp.identity = sha(JSON.stringify({ sources: alternateSources, dataset: sha(await readFile(resolve(data, 'manifest.json'))),
    totalUpdates: 3, learningRate: 0.03 }));
  await atomic(path, sealed(cp));
  await assert.rejects(defensiveTrainMain([...linearArgs(drift), '--max-new-units', '10']), /identity or state corruption/);
} else if (stage === 'linear-resume') {
  assert.equal(await defensiveTrainMain([...linearArgs(linear), '--max-new-units', '10']), 0);
} else if (stage === 'linear-clean') {
  assert.equal(await defensiveTrainMain([...linearArgs(linearClean), '--max-new-units', '10']), 0);
} else if (stage === 'linear-compare') {
  assert.deepEqual(unseal(await read(linear, 'checkpoint.json')).weights, unseal(await read(linearClean, 'checkpoint.json')).weights);
} else if (stage === 'prepare-crash') {
  assert.equal(await defensiveTrainMain([...args(prepareCrash), '--max-new-units', '1', '--fault-prepare-after-unit']), 79);
} else if (stage === 'prepare-recover') {
  assert.equal(await defensiveTrainMain([...args(prepareCrash), '--resume', '--max-new-units', '1', '--fault-if-verify-id', 'train']), 75);
  const progress = await read(prepareCrash, 'progress.json');
  assert.equal(progress.completed_samples, 2); assert.equal(progress.completed_updates, 0); assert.equal(progress.progress_units, 2);
} else if (stage === 'prepare-corrupt') {
  const bad = resolve(dir, 'corrupt-preparation'); await mkdir(bad, { recursive: true });
  await copyFile(resolve(prepareCrash, 'prepare-checkpoint.json'), resolve(bad, 'prepare-checkpoint.json'));
  await copyFile(resolve(prepareCrash, 'progress.json'), resolve(bad, 'progress.json'));
  await cp(resolve(prepareCrash, 'prepared'), resolve(bad, 'prepared'), { recursive: true });
  const path = resolve(bad, 'prepared/00000000.json');
  await writeFile(path, Buffer.concat([await readFile(path), Buffer.from(' ')]));
  await assert.rejects(defensiveTrainMain([...args(bad), '--resume']), /Prepared unit hash mismatch/);
} else if (stage === 'prepare-identity-drift') {
  const bad = resolve(dir, 'drift-preparation'); await mkdir(bad, { recursive: true });
  const saved = unseal(await read(prepareCrash, 'prepare-checkpoint.json'));
  saved.identity = '0'.repeat(64);
  await atomic(resolve(bad, 'prepare-checkpoint.json'), sealed(saved));
  await cp(resolve(prepareCrash, 'prepared'), resolve(bad, 'prepared'), { recursive: true });
  await assert.rejects(defensiveTrainMain([...args(bad), '--resume']), /Preparation checkpoint identity or state corruption/);
} else if (stage === 'neural-start') {
  assert.equal(await defensiveTrainMain([...args(interrupted), '--max-new-units', '1']), 75);
  await copyFile(resolve(interrupted, 'progress.json'), resolve(interrupted, 'started-progress.json'));
} else if (stage === 'neural-needs-resume') {
  await assert.rejects(defensiveTrainMain([...args(interrupted), '--max-new-units', '5']), /explicit --resume/);
} else if (stage === 'neural-resume') {
  assert.equal(await defensiveTrainMain([...args(interrupted), '--max-new-units', '5', '--resume', '--fault-if-verify-id', 'train']), 0);
  const before = await read(interrupted, 'started-progress.json'), after = await read(interrupted, 'progress.json');
  assert.equal(after.identity, before.identity); assert.equal(before.progress_units, 1);
  assert.equal(after.completed_samples, 2); assert.equal(after.completed_updates, 3); assert.equal(after.progress_units, 5);
} else if (stage === 'neural-clean') {
  assert.equal(await defensiveTrainMain([...args(clean), '--max-new-units', '5']), 0);
} else if (stage === 'neural-compare') {
  const a = (await read(interrupted, 'candidate.json')).body, b = (await read(clean, 'candidate.json')).body;
  assert.deepEqual(a.weights, b.weights); assert.equal(a.runtime_admitted, false);
  assert.equal(unseal(await read(interrupted, 'fit-receipt.json')).identity, a.identity);
} else if (stage === 'stdio-unicode') {
  // The Windows default pipe encoding can differ from Node's UTF-8. This
  // deliberately hostile text-stream setting must not affect binary JSON.
  process.env.PYTHONIOENCODING = 'ascii:surrogateescape';
  const run = resolve(dir, 'stdio-unicode');
  assert.equal(await defensiveTrainMain([...args(run), '--max-new-units', '3']), 75);
  const progress = await read(run, 'progress.json');
  assert.equal(progress.completed_samples, 2); assert.equal(progress.completed_updates, 1);
} else if (stage === 'cuda-clean') {
  assert.equal(await defensiveTrainMain([...args(cudaClean, data, 'cuda'), '--max-new-units', '5']), 0);
} else if (stage === 'direct-cpu-compare' || stage === 'direct-cuda-compare') {
  const isCuda = stage === 'direct-cuda-compare';
  const crashJob = resolve(dir, isCuda ? 'direct-cuda-kill' : 'direct-cpu-kill');
  const supervisorState = unseal(await read(crashJob, 'supervisor-state.json'));
  const launch = await read(crashJob, 'worker-1.launch.json'), first = await read(crashJob, 'worker-1.exit.json');
  const second = await read(crashJob, 'worker-2.exit.json');
  assert.equal(supervisorState.status, 'COMPLETE'); assert.equal(supervisorState.attempts, 2);
  assert.equal(supervisorState.progress_units, 5);
  assert.equal(first.exit_code, 79); assert.equal(first.cancelled, null); assert.equal(second.exit_code, 0);
  const events = (await readFile(resolve(crashJob, 'supervisor-events.jsonl'), 'utf8')).trim().split(/\r?\n/).map(JSON.parse);
  const firstExit = events.find(event => event.type === 'WORKER_EXIT');
  assert.equal(firstExit?.code, 79); assert.ok(firstExit.progress_units >= 3, 'Supervisor missed durable preparation/update progress');
  const snapshot = await readFile(resolve(crashJob, 'test-kill-checkpoint.json'));
  const rawProof = await read(crashJob, 'test-kill-proof.json');
  const inspect = spawnSync(python, [resolve(root, 'web/tools/train_defensive_neural_v1.py'), '--inspect-checkpoint'],
    { cwd: root, windowsHide: true, encoding: 'utf8', timeout: 20000,
      input: JSON.stringify({ proof: rawProof, checkpoint: snapshot.toString('base64') }), maxBuffer: 1024 * 1024 });
  assert.equal(inspect.status, 0, inspect.stderr || inspect.error?.message);
  const checkpoint = JSON.parse(inspect.stdout), proof = checkpoint.proof;
  assert.equal(proof.parent_pid, launch.worker_pid); assert.equal(proof.step, 1);
  assert.ok(proof.python_pid > 0 && proof.python_pid !== proof.parent_pid);
  assert.equal(checkpoint.step, 1); assert.equal(checkpoint.identity, proof.identity);
  assert.equal(checkpoint.sha256, proof.checkpoint_sha256);
  assert.deepEqual((await read(crashJob, 'candidate.json')).body.weights,
    (await read(isCuda ? cudaClean : clean, 'candidate.json')).body.weights);
} else if (stage === 'pause') {
  await mkdir(paused, { recursive: true }); await writeFile(resolve(paused, 'PAUSE'), 'fixture');
  assert.equal(await defensiveTrainMain([...args(paused), '--max-new-units', '5']), 75);
  assert.equal((await read(paused, 'progress.json')).status, 'PAUSED');
} else if (stage === 'duplicate') {
  const guard = await lease(paused.toLowerCase());
  try { await assert.rejects(defensiveTrainMain([...args(paused), '--resume']), { code: 'EADDRINUSE' }); }
  finally { await new Promise(done => guard.close(done)); }
} else if (stage.startsWith('parity-')) {
  const i = Number(stage.at(-1));
  const rows = (await loadDefensiveDataset(data, { maxVerificationNodes: 100000, verificationTimeMs: 10000 })).samples;
  const observation = encodeDefensiveNeuralSample(rows[i], { testOnly: true }, encodeDefensiveNeuralPosition);
  const engine = engineFromTrainingState(rows[i].sourceState), before = serializeEngineState(engine);
  const live = encodeDefensiveNeuralPosition(engine, rows[i].label.moves, { testOnly: true });
  for (const key of ['size', 'nodes', 'relations', 'legal', 'actions']) assert.deepEqual(live[key], observation[key]);
  const liveMoves = fastPolicyCandidates(engine).map(move => ({ point: move.point, features: [...move.features, 0] }));
  liveMoves.push({ point: null, features: [...Array(16).fill(0), 1] });
  const rebuilt = encodeDefensiveNeuralPosition(engine, liveMoves, { testOnly: true });
  for (const key of ['size', 'nodes', 'relations', 'legal', 'actions']) assert.deepEqual(rebuilt[key], observation[key]);
  assert.deepEqual(serializeEngineState(engine), before);
  assert.equal(observation.nodes.length, 15); assert.equal(observation.legal[15], true);
  assert.equal(observation.legal.filter(Boolean).length, rows[i].label.moves.length);
  const candidate = (await read(interrupted, 'candidate.json')).body;
  const result = defensiveNeuralScores(candidate, observation);
  assert.ok(Math.abs(result.probabilities.reduce((x, y) => x + y, 0) - 1) < 1e-12);
  assert.ok(result.probabilities.every((p, index) => observation.legal[index] || p === 0));
  const script = `import json,sys,torch\nfrom train_defensive_neural_v1 import Policy,make_tensors\nx=json.load(sys.stdin)\nm=Policy(); m.load_state_dict({k:torch.tensor(v,dtype=torch.float32) for k,v in x['weights'].items()},strict=True)\nt=make_tensors([x['sample']],torch.device('cpu'))\nwith torch.no_grad(): print(json.dumps(m(t[0],t[1],t[2])[0].tolist()))`;
  const child = spawnSync(python, ['-c', script], { cwd: resolve(root, 'web/tools'), encoding: 'utf8', timeout: 20000,
    input: JSON.stringify({ weights: candidate.weights, sample: observation }), maxBuffer: 1024 * 1024 });
  assert.equal(child.status, 0, child.stderr || child.error?.message);
  const expected = JSON.parse(child.stdout);
  result.logits.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-4, `logit ${index}`));
} else if (stage === 'checkpoint-corrupt') {
  const corrupt = resolve(dir, 'corrupt-checkpoint'), path = resolve(corrupt, 'neural-checkpoint.json');
  await mkdir(corrupt, { recursive: true });
  await copyFile(resolve(interrupted, 'prepare-checkpoint.json'), resolve(corrupt, 'prepare-checkpoint.json'));
  await copyFile(resolve(interrupted, 'progress.json'), resolve(corrupt, 'progress.json'));
  await cp(resolve(interrupted, 'prepared'), resolve(corrupt, 'prepared'), { recursive: true });
  const checkpoint = await read(interrupted, 'neural-checkpoint.json');
  checkpoint.body.payload = checkpoint.body.payload.slice(0, -4) + 'AAAA';
  await writeFile(path, JSON.stringify(checkpoint));
  assert.equal(await defensiveTrainMain([...args(corrupt), '--resume']), 78);
} else if (stage === 'candidate-seal-corrupt') {
  const bad = resolve(dir, 'corrupt-candidate'); await mkdir(bad, { recursive: true });
  for (const name of ['prepare-checkpoint.json', 'progress.json', 'neural-checkpoint.json'])
    await copyFile(resolve(interrupted, name), resolve(bad, name));
  await cp(resolve(interrupted, 'prepared'), resolve(bad, 'prepared'), { recursive: true });
  await assert.rejects(defensiveTrainMain([...args(bad), '--resume', '--fault-corrupt-candidate-seal']),
    /Neural candidate seal validation failed/);
  await assert.rejects(readFile(resolve(bad, 'fit-receipt.json')), { code: 'ENOENT' });
} else if (stage === 'sample-corrupt') {
  const manifest = await read(data, 'manifest.json'), badData = resolve(dir, 'corrupt-data');
  await mkdir(resolve(badData, 'samples'), { recursive: true });
  await copyFile(resolve(data, 'manifest.json'), resolve(badData, 'manifest.json'));
  for (const record of manifest.samples) await copyFile(resolve(data, record.path), resolve(badData, record.path));
  const path = resolve(badData, manifest.samples[0].path), original = await readFile(path);
  await writeFile(path, Buffer.concat([original, Buffer.from(' ')]));
  await assert.rejects(defensiveTrainMain([...args(clean, badData), '--resume']), /sample hash mismatch/);
}
await atomic(stageReceiptPath, sealed({ identity: stageIdentity, stage, fixture: await fixtureSnapshot(), strengthVerified: false }));
await atomic(progressPath, sealed({ identity: stageIdentity, status: 'COMPLETE', progress_units: 1 }));
console.log(JSON.stringify({ status: 'PASS_TEST_ONLY_G5', stage, directory: dir, strengthVerified: false }));
