// Two-step, development-only input preparation. No teacher, training or job is run here.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath, readdir, stat } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { engineFromTrainingState, SOURCES } from './defensive-training-data-v1.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const checkpointPath = resolve(base, 'arena/screening-v2-duel-M1UPbq/checkpoint.json');
const replayPath = resolve(base, 'arena/screening-v2-duel-M1UPbq/native-replay-verification.json');
const referencePath = resolve(root, 'working/docs/verification/high-level-ai-20261117/DATA-CAMPAIGN-VALIDATION-20261118.md');
const campaign = resolve(root, 'web/tools/defensive-data-campaign-v1.mjs');
const wrapper = resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs');
const supervisor = resolve(root, 'web/tools/supervise-three-player-job.mjs');
const guardian = resolve(root, 'web/tools/windows-job-guardian-20261117.ps1');
const expectedCheckpoint = '4515c01a39662ff84378fba1df526bd5d7ac51e2c4e66c792815a1275cce9e2e';
const expectedReplay = 'eab8ec89f2ab40a078230cd5061046fdeccb2ef666afc144bcdbec16d880154e';
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = value => sha(JSON.stringify(value));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const seal = value => ({ ...value, integrity: digest(value) });
const unseal = value => { const { integrity, ...body } = value ?? {}; check(integrity === digest(body), 'Invalid local seal'); return body; };
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const paths = run => Object.fromEntries(['input.json', 'preparation.json', 'plan.json', 'job.json',
  'frozen.json', 'launch-identity.json', 'frozen-ready.json'].map(name => [name, resolve(run, name)]));

export const PILOT_POSITIONS = Object.freeze([
  { split: 'train', game: 'opening-a-black-3-white-5', n: 2, actor: 'BLACK', hash: '85277358ad2a49487555712a2dc2374b9f67c9f03a87ace921e0b9fb9feb174f' },
  { split: 'train', game: 'opening-a-black-5-white-3', n: 5, actor: 'WHITE', hash: '519bac02744b0d5f5fc22727bac412a8321b5e43ecc7cfd2508f63c2949f3ee0' },
  { split: 'train', game: 'opening-b-black-0-white-5', n: 3, actor: 'WHITE', hash: '8f7142f4c3a4d5be0a5128eacc8c761a4466c70f5643aa152497f1e4c64ce58c' },
  { split: 'train', game: 'opening-b-black-5-white-0', n: 6, actor: 'BLACK', hash: '8c9b16feb2868d99c3716687f09c035a638e1ab843bad4becefc4b2e8124100b' },
  { split: 'validation', game: 'opening-a-black-4-white-5', n: 7, actor: 'WHITE', hash: 'a62bb3f891882eab6012a9d88029548e0c5a1cd94dab8111c48446d49f3d8bc4' },
  { split: 'validation', game: 'opening-a-black-5-white-4', n: 6, actor: 'BLACK', hash: 'f18da16154ab64906e182a029768f9844647d071bd2ef4f5fe2d4285ab417c15' },
  { split: 'validation', game: 'opening-b-black-3-white-5', n: 11, actor: 'WHITE', hash: '74b86b1a842e7776dc8ca42df77be3bccc5ac6adc47cb613d9d6cd6e7e911fd9' },
  { split: 'validation', game: 'opening-b-black-5-white-3', n: 20, actor: 'BLACK', hash: '095d8eed7e77612a5a8231931531681620557c38419cd7ab991825b46137eecf' },
]);
const settings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', protectionRule: 'duel-first-unprotected-v1', deferTerritoryUpdates: true };
function checkScope(engine) {
  check(engine.gridSize === 11 && engine.validPositions.length === 66 && engine.playerCount === 2
    && engine.boardShape === 'triangle' && engine.rulesVersion === 'territory-v3' && engine.rootMode === 'classic'
    && engine.protectionRule === 'duel-first-unprotected-v1' && !engine.gameOver, 'Wrong or terminal product state');
}
function applyRecorded(engine, action) {
  check(!engine.gameOver && action?.actor === engine.currentPlayer && digest(serializeEngineState(engine)) === action.before,
    'Replay before/actor mismatch');
  check((action.type === 'move' && Array.isArray(action.point) && action.point.length === 2 && action.point.every(Number.isInteger))
    || (action.type === 'pass' && action.point === null), 'Invalid recorded action');
  const applied = action.type === 'move' ? engine.playMove(action.point) : engine.skipTurn();
  check(applied?.success && digest(serializeEngineState(engine)) === action.after, 'Illegal action or replay after mismatch');
}
export function extractPilot(checkpoint, choices = PILOT_POSITIONS) {
  check(Array.isArray(checkpoint?.games) && new Set(checkpoint.games.map(g => g.id)).size === checkpoint.games.length,
    'Duplicate or invalid source game IDs');
  const rows = [], details = [], seen = new Set();
  for (const spec of choices) {
    const entry = checkpoint.games.find(game => game.id === spec.game);
    check(entry && Array.isArray(entry.actions) && entry.actions.length > spec.n
      && entry.opening && Array.isArray(entry.opening.steps) && entry.opening.steps.length === 2, 'Missing game/opening/prefix');
    const replay = new GameEngine(settings); replay._isReplayingBatch = true;
    for (const step of entry.opening.steps) applyRecorded(replay, step);
    checkScope(replay);
    const opening = serializeEngineState(replay);
    check(same(opening, entry.opening.state) && digest(opening) === entry.opening.stateHash,
      'Native opening state or history differs from recorded opening');
    const engine = engineFromTrainingState(entry.opening.state);
    check(same(serializeEngineState(engine), entry.opening.state), 'Complete opening state restoration mismatch');
    for (let i = 0; i < spec.n; i++) { checkScope(engine); applyRecorded(engine, entry.actions[i]); }
    checkScope(engine);
    const state = serializeEngineState(engine), stateHash = digest(state);
    check(stateHash === spec.hash && engine.currentPlayer === spec.actor
      && entry.actions[spec.n].before === spec.hash && entry.actions[spec.n].actor === spec.actor,
    'Documented prefix hash or next actor mismatch');
    const normalizedHash = digest(canonical(state));
    check(!seen.has(normalizedHash), 'Duplicate canonical full state'); seen.add(normalizedHash);
    const id = `${spec.game}-p${spec.n}`;
    rows.push({ id, split: spec.split, state });
    details.push({ id, game: spec.game, split: spec.split, prefix_actions: spec.n, actor: spec.actor,
      state_sha256: stateHash, canonical_state_sha256: normalizedHash, turn_count: state.turnCount,
      history_count: state.historyHashes.length, phase_by_recorded_actions: spec.n <= 5 ? '0-5' : spec.n <= 11 ? '6-11' : '12+',
      logical_edges: Object.fromEntries(state.activePlayers.map(p => [p, state.edges[p].length])) });
  }
  check(rows.length === 8 && rows.filter(r => r.split === 'train').length === 4
    && rows.filter(r => r.split === 'validation').length === 4, 'Pilot requires exactly four states per split');
  return { rows, details };
}

async function exclusive(path, value) {
  const file = await open(path, 'wx');
  try { await file.writeFile(value); await file.sync(); } finally { await file.close(); }
}
const jsonBytes = object => Buffer.from(`${JSON.stringify(object)}\n`, 'utf8');
async function getHashes(paths) {
  const result = {};
  for (const p of [...new Set(paths)].sort()) result[p] = sha(await readFile(p));
  return result;
}
// Follow every literal static and dynamic relative import from the campaign,
// learner and helper modules. Nonliteral dynamic imports or bare third-party
// imports fail closed rather than silently escaping the source boundary.
export async function sourceClosure() {
  const queue = [self, campaign, wrapper, supervisor, ...SOURCES.map(p => resolve(root, p))];
  const seen = new Set(), packages = new Set(), builtins = new Set();
  while (queue.length) {
    const path = resolve(queue.shift());
    if (seen.has(path)) continue;
    check(within(path, root), 'Module outside repository'); seen.add(path);
    const text = await readFile(path, 'utf8');
    check(!/\bimport\s*\((?!\s*["'])/.test(text), `Nonliteral dynamic import requires review: ${path}`);
    const re = /\b(?:import|export)\s+(?:[^;"']*?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/gs;
    for (const match of text.matchAll(re)) {
      const specifier = match[1] ?? match[2];
      if (specifier.startsWith('node:')) { builtins.add(specifier); continue; }
      check(specifier.startsWith('.'), `External package/import requires review: ${specifier}`);
      const url = new URL(specifier, pathToFileURL(path)); url.search = ''; url.hash = '';
      queue.push(fileURLToPath(url));
    }
    let current = dirname(path);
    while (current === root || within(current, root)) {
      const candidate = resolve(current, 'package.json');
      try { if ((await stat(candidate)).isFile()) packages.add(candidate); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (current === root) break;
      current = dirname(current);
    }
  }
  const extras = [guardian, process.execPath, resolve(root, 'web/tools/train_defensive_neural_v1.py')];
  if (process.platform === 'win32') extras.push(resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'));
  return { files: [...new Set([...seen, ...packages, ...extras])].sort(), builtins: [...builtins].sort(),
    contains_ai_worker: seen.has(resolve(root, 'web/web前端/AIWorker.js')),
    contains_exact_endgame: seen.has(resolve(root, 'web/web前端/ExactEndgame.js')) };
}
function checkRuntime() {
  check(process.platform === 'win32' && process.execArgv.length === 0 && !process.env.NODE_OPTIONS && !process.env.NODE_PATH,
    'Expected unmodified Windows Node runtime');
}
async function sourceEvidence() {
  const [cpBytes, replayBytes, docBytes] = await Promise.all([checkpointPath, replayPath, referencePath].map(p => readFile(p)));
  check(sha(cpBytes) === expectedCheckpoint && sha(replayBytes) === expectedReplay, 'Source checkpoint or replay receipt drift');
  const source = unseal(JSON.parse(cpBytes)), evidence = JSON.parse(replayBytes);
  check(evidence.status === 'PASS' && evidence.checkpointHash === expectedCheckpoint && evidence.plannedGames === 20
    && evidence.units === 440 && Array.isArray(evidence.games) && evidence.games.length === 20, 'Invalid native replay receipt');
  for (const spec of PILOT_POSITIONS) {
    const line = '| ' + spec.split + ' | `' + spec.game + '` | ' + spec.n + ' | ' + spec.actor + ' | `' + spec.hash + '` |';
    check(docBytes.toString('utf8').includes(line), `Pilot reference table drift: ${spec.game}`);
  }
  for (const p of ['web/web前端/GameEngine.js', 'web/web前端/AIStateProtocol.js']) {
    const actual = resolve(root, p), matching = Object.entries(evidence.sourceHashes ?? {}).filter(([key]) => norm(key) === norm(actual));
    check(matching.length === 1 && sha(await readFile(actual)) === matching[0][1], `Native replay source drift: ${p}`);
  }
  check(source.games.length === 20 && source.units === 440, 'Unexpected source checkpoint scope');
  return { source, source_sha256: sha(cpBytes), replay_sha256: sha(replayBytes), reference_sha256: sha(docBytes) };
}
async function checkedRunRoot(requested, create) {
  check(isAbsolute(requested ?? ''), 'Use an absolute --run-root');
  const run = resolve(requested);
  check(within(run, base), 'Pilot run root must be under working/tmp/high-level-ai-20261117');
  if (create) {
    const parent = await realpath(dirname(run)), actualBase = await realpath(base);
    check(norm(parent) === norm(actualBase) || within(parent, actualBase), 'Run root parent resolves outside pilot workspace');
    await mkdir(run); // Refuse existing paths, preserving prior runs.
  }
  const actual = await realpath(run), actualBase = await realpath(base);
  check(within(actual, actualBase), 'Run root resolves outside pilot workspace');
  return actual;
}
async function prepare(run) {
  checkRuntime();
  const source = await sourceEvidence(), closure = await sourceClosure(), hashes = await getHashes(closure.files);
  const extracted = extractPilot(source.source), inputBytes = jsonBytes(extracted.rows);
  const afterReplay = await sourceEvidence();
  check(afterReplay.source_sha256 === source.source_sha256 && afterReplay.replay_sha256 === source.replay_sha256
    && afterReplay.reference_sha256 === source.reference_sha256 && same(await getHashes(closure.files), hashes),
  'Source evidence changed during native replay');
  const phase_actor = {};
  for (const row of extracted.details) {
    const key = `${row.split}/${row.phase_by_recorded_actions}/${row.actor}`;
    phase_actor[key] = (phase_actor[key] ?? 0) + 1;
  }
  const output = paths(run);
  const body = { schema: 'lifeline-product-teacher-pilot-preparation-v1', input_sha256: sha(inputBytes),
    source_checkpoint: checkpointPath, source_checkpoint_sha256: source.source_sha256,
    native_replay_receipt: replayPath, native_replay_receipt_sha256: source.replay_sha256,
    reference: referencePath, reference_sha256: source.reference_sha256,
    choices: extracted.details, phase_actor, source_hashes: hashes, closure,
    scope: '8 previously observed development-game prefixes; no labels, no training, no independent or blind evaluation',
    deduplication: 'object keys sorted recursively; array order retained; semantically equivalent set/history orderings may remain distinct',
    runtime: { node: process.version, platform: process.platform, arch: process.arch, node_exec: process.execPath,
      exec_argv: process.execArgv, node_options: null, node_path: null } };
  await exclusive(output['input.json'], inputBytes);
  await exclusive(output['preparation.json'], jsonBytes(seal(body)));
  return { status: 'PREPARED_NOT_FROZEN', run_root: run, input_sha256: body.input_sha256,
    preparation_sha256: sha(await readFile(output['preparation.json'])), choices: extracted.details,
    phase_actor, closure: { count: closure.files.length, contains_ai_worker: closure.contains_ai_worker,
      contains_exact_endgame: closure.contains_exact_endgame }, scope: body.scope };
}
async function verifyPrepared(run) {
  checkRuntime();
  const out = paths(run), prepBytes = await readFile(out['preparation.json']), prep = unseal(JSON.parse(prepBytes));
  check(prep.schema === 'lifeline-product-teacher-pilot-preparation-v1' && prep.runtime.node === process.version
    && prep.runtime.platform === process.platform && prep.runtime.arch === process.arch
    && norm(prep.runtime.node_exec) === norm(process.execPath), 'Preparation runtime/identity drift');
  check(sha(await readFile(out['input.json'])) === prep.input_sha256, 'Prepared input drift');
  check(sha(await readFile(checkpointPath)) === prep.source_checkpoint_sha256
    && prep.source_checkpoint_sha256 === expectedCheckpoint && sha(await readFile(replayPath)) === expectedReplay
    && sha(await readFile(referencePath)) === prep.reference_sha256, 'Original source evidence drift');
  const closure = await sourceClosure();
  check(same(closure, prep.closure) && same(await getHashes(closure.files), prep.source_hashes), 'Preparation source closure drift');
  return { out, prep, prepBytes };
}
async function supervisorIdentity(jobBytes, job, overrides = {}) {
  const files = {};
  const powershell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  for (const path of [supervisor, guardian, powershell, process.execPath, ...job.identity_files.map(p => resolve(job.cwd, p))])
    files[path] = Object.hasOwn(overrides, norm(path)) ? overrides[norm(path)] : sha(await readFile(path));
  return { identity: sha(JSON.stringify({ raw_job_sha256: sha(jobBytes), identity_files: files })), identity_files: files };
}
async function freeze(run) {
  const { out, prep, prepBytes } = await verifyPrepared(run);
  for (const name of ['plan.json', 'job.json', 'frozen.json', 'launch-identity.json', 'frozen-ready.json'])
    check(!(await readdir(run)).includes(name), `Existing ${name}: do not overwrite prior evidence`);
  // Only this explicit freeze operation starts the shared 15-minute deadline.
  const created = Date.now(), deadline = created + 15 * 60 * 1000;
  const plan = { schema: 'lifeline-defensive-campaign-plan-v1', scope: 'g11-duel-v3', input: out['input.json'],
    supervisor_job: out['job.json'], deadline_epoch_ms: deadline, max_interrupted_retries: 2,
    limits: { maxNodes: 1000000, timeMs: 30000, maxVerificationNodes: 1000000, verificationTimeMs: 45000 },
    targets: { train: 4, validation: 4 } };
  const identityFiles = [...new Set([wrapper, ...prep.closure.files, out['input.json'], out['preparation.json'],
    out['plan.json'], out['frozen.json'], out['frozen-ready.json'], checkpointPath, replayPath, referencePath])];
  const job = { schema: 'lifeline-supervised-job-v1', run_root: run, cwd: root,
    command: [process.execPath, campaign, '--plan', out['plan.json'], '--run-root', run], identity_files: identityFiles,
    max_wall_seconds: 900, absolute_deadline_epoch_ms: deadline, worker_wall_seconds: 900,
    max_restarts: 2, max_no_progress_exits: 2, poll_ms: 1000, stop_grace_seconds: 5 };
  const planBytes = jsonBytes(plan), jobBytes = jsonBytes(job);
  const frozen = { schema: 'lifeline-product-teacher-pilot-frozen-v1', created_epoch_ms: created, deadline_epoch_ms: deadline,
    input_sha256: prep.input_sha256, preparation_sha256: sha(prepBytes), plan_sha256: sha(planBytes), job_sha256: sha(jobBytes),
    source_hashes: prep.source_hashes, source_checkpoint_sha256: prep.source_checkpoint_sha256,
    scope: prep.scope, no_automatic_expected_identity_gate: true };
  // The job references the final ready file; incomplete freezing cannot launch.
  await exclusive(out['plan.json'], planBytes);
  await exclusive(out['job.json'], jobBytes);
  await exclusive(out['frozen.json'], jsonBytes(seal(frozen)));
  const readyBytes = jsonBytes({ schema: 'lifeline-product-teacher-pilot-ready-v1',
    job_sha256: sha(jobBytes), input_sha256: prep.input_sha256 });
  const supervisorBinding = await supervisorIdentity(jobBytes, job, { [norm(out['frozen-ready.json'])]: sha(readyBytes) });
  const launch = { schema: 'lifeline-product-teacher-pilot-launch-identity-v1', expected_supervisor_identity: supervisorBinding.identity,
    raw_job_sha256: sha(jobBytes), identity_files: supervisorBinding.identity_files, deadline_epoch_ms: deadline,
    limitations: 'Supervisor hashes current source at startup; compare its actual state identity with this separately stored expectation.' };
  await exclusive(out['launch-identity.json'], jsonBytes(seal(launch)));
  await verifyPrepared(run);
  await exclusive(out['frozen-ready.json'], readyBytes);
  await verifyFrozen(run);
  return { status: 'FROZEN_NOT_STARTED', run_root: run, plan: out['plan.json'], job: out['job.json'],
    expected_supervisor_identity: launch.expected_supervisor_identity, deadline_epoch_ms: deadline,
    reminder: 'Recheck immediately before launch and compare actual supervisor-state identity; source hashes are observed, not locked.' };
}
async function verifyFrozen(run) {
  const { out, prep, prepBytes } = await verifyPrepared(run);
  const planBytes = await readFile(out['plan.json']), jobBytes = await readFile(out['job.json']);
  const frozen = unseal(JSON.parse(await readFile(out['frozen.json']))), launch = unseal(JSON.parse(await readFile(out['launch-identity.json'])));
  const ready = JSON.parse(await readFile(out['frozen-ready.json']));
  const plan = JSON.parse(planBytes), job = JSON.parse(jobBytes);
  check(frozen.schema === 'lifeline-product-teacher-pilot-frozen-v1' && frozen.preparation_sha256 === sha(prepBytes)
    && frozen.input_sha256 === prep.input_sha256 && frozen.plan_sha256 === sha(planBytes) && frozen.job_sha256 === sha(jobBytes)
    && same(frozen.source_hashes, prep.source_hashes) && plan.deadline_epoch_ms === frozen.deadline_epoch_ms
    && job.absolute_deadline_epoch_ms === frozen.deadline_epoch_ms
    && ready.schema === 'lifeline-product-teacher-pilot-ready-v1' && ready.job_sha256 === sha(jobBytes)
    && ready.input_sha256 === prep.input_sha256,
  'Frozen evidence drift or deadline expired');
  const actual = await supervisorIdentity(jobBytes, job);
  check(launch.raw_job_sha256 === sha(jobBytes) && launch.deadline_epoch_ms === frozen.deadline_epoch_ms
    && launch.expected_supervisor_identity === actual.identity && same(launch.identity_files, actual.identity_files),
  'Launch source/job identity drift');
  let state = null;
  try { state = unseal(JSON.parse(await readFile(resolve(run, 'supervisor-state.json')))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (state) check(state.identity === actual.identity, 'Running supervisor identity disagrees with frozen expectation');
  else check(Date.now() < frozen.deadline_epoch_ms, 'Frozen deadline already expired before launch');
  return { status: state ? 'SUPERVISOR_IDENTITY_MATCH' : 'VERIFIED_NOT_STARTED',
    supervisor_status: state?.status ?? null, expected_supervisor_identity: actual.identity, deadline_epoch_ms: frozen.deadline_epoch_ms };
}
async function main(args) {
  const modes = ['--prepare', '--freeze', '--verify'].filter(flag => args.includes(flag));
  const index = args.indexOf('--run-root');
  check(modes.length === 1 && index >= 0 && args[index + 1] && args.length === 3, 'Use --prepare|--freeze|--verify --run-root ABSOLUTE_PATH');
  const run = await checkedRunRoot(args[index + 1], modes[0] === '--prepare');
  if (modes[0] === '--prepare') return prepare(run);
  if (modes[0] === '--freeze') return freeze(run);
  return verifyFrozen(run);
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  try { console.log(JSON.stringify(await main(process.argv.slice(2)))); }
  catch (error) { console.error(error.stack); process.exitCode = 78; }
}
