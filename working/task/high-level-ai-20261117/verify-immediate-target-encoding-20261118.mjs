import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../../../web/web前端/GameEngine.js';
import { serializeEngineState } from '../../../web/web前端/AIStateProtocol.js';
import { proveNativeTerminalRoots } from '../../../web/tools/native-terminal-root-proof-v1.mjs';
import { qualifyNativeImmediateWin } from '../../../web/tools/qualify-native-immediate-win-v1.mjs';
import { fastPolicyCandidates } from '../../../web/web前端/MultiplayerSearch.js';
import { encodeDefensiveNeuralPosition } from '../../../web/tools/defensive-neural-encoder-v1.mjs';

// Bounded calibration only: reconstruct existing prefixes, then inspect isolated
// states. No model, teacher, training, new arena game, or product admission.
const deadlineUtc = 1794981188343;
const workerStarted = performance.now();
const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../../..');
const worker = process.argv[2] === '--worker';
const check = (ok, message) => { if (!ok) throw new Error(message); };
if (!worker) {
  check(process.argv.length === 2 && !process.env.LIFELINE_IMMEDIATE_ENCODING_GUARD, 'Usage: node verify-immediate-target-encoding-20261118.mjs');
  const remaining = deadlineUtc - Date.now();
  check(remaining > 0, 'Authorization deadline passed; no worker started');
  const child = spawn(process.execPath, [self, '--worker'], {
    cwd: root, windowsHide: true, stdio: 'inherit',
    env: { ...process.env, LIFELINE_IMMEDIATE_ENCODING_GUARD: '1' },
  });
  let expired = false;
  const timer = setTimeout(() => { expired = true; child.kill(); }, Math.min(30000, remaining));
  const code = await new Promise((done, fail) => {
    child.once('error', fail);
    child.once('close', (exitCode, signal) => done(expired ? 124 : signal ? 1 : exitCode ?? 1));
  }).finally(() => clearTimeout(timer));
  if (expired) process.stderr.write('Calibration worker exceeded its time limit; incomplete output must not be treated as a result.\n');
  process.exit(code);
}
check(process.argv.length === 3 && process.env.LIFELINE_IMMEDIATE_ENCODING_GUARD === '1', 'Worker requires coordinator');
check(Date.now() < deadlineUtc, 'Authorization deadline passed');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const scratch = resolve(root, 'working/tmp');
const paths = {
  script: self,
  module: resolve(root, 'web/tools/native-terminal-root-proof-v1.mjs'),
  native: resolve(root, 'web/web前端/GameEngine.js'),
  protocol: resolve(root, 'web/web前端/AIStateProtocol.js'),
  web_package: resolve(root, 'web/package.json'),
  config: resolve(base, 'arena/relation-development-plan-FxiS9j/config.json'),
  checkpoint: resolve(base, 'continuation-standard-g11-20261118-eval-v1/checkpoint.json'),
  node: process.execPath,
};
const expected = {
  module: '12fd7733b102d5378be817e4b19dcce0bc6b9f4a4b233f1d3e5cff0d3d83fba2',
  native: 'ef2cba5ab7abad06d895ef0b243249cb1ecfb41c670c27dd0baa914f1707aeb4',
  protocol: 'd97e0a65adb28649e0bffd8765d18ea00605a24707f3b1c44cfd24178e3a8efe',
  web_package: 'd02836298858858f52f01f58c6afc45f02db04d86adad0fb3bba92ed1abb53f0',
  config: 'a1a770cc67209f24eb4e4c054459d1ae058ca257ce6cf94ee065659d547c1441',
  checkpoint: 'c1faf585ada428720c3d67f0b1546579b3a5fc29754c000ee92ee0c5f25e90f7',
};
const hashes = {}, bytes = {};
for (const [key, path] of Object.entries(paths)) {
  bytes[key] = await readFile(path); hashes[key] = sha(bytes[key]);
  if (expected[key]) check(hashes[key] === expected[key], `Frozen source mismatch: ${key}`);
}
// Follow statically declared relative ESM imports and re-exports, including
// version query strings. Native node: modules and dynamic imports are outside
// this stated static-JS closure.
async function staticClosure(entry) {
  const visited = new Map(), queue = [entry];
  while (queue.length) {
    const path = queue.pop();
    if (visited.has(path)) continue;
    const raw = await readFile(path), text = raw.toString('utf8');
    const dependencies = [];
    const pattern = /^\s*(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]/gm;
    for (const match of text.matchAll(pattern)) {
      const specifier = match[1];
      if (!specifier.startsWith('.')) continue;
      const dependency = resolve(dirname(path), specifier.split(/[?#]/, 1)[0]);
      dependencies.push({ specifier, path: dependency }); queue.push(dependency);
    }
    visited.set(path, { sha256: sha(raw), dependencies });
  }
  return Object.fromEntries(visited);
}
const closure = await staticClosure(self);
const requiredHashes = {
  'web/tools/qualify-native-immediate-win-v1.mjs': 'c7b529bac250376d36c8c8f0e9575551b721f4cacbeb75bcaac2615e2a9b8b90',
  'web/tools/terminal-selfplay-targets-v1.mjs': '1732b8f657ab4d628d15bf0c138c5987c3ce71448aae5d78816f74acde973402',
  'web/web前端/MultiplayerSearch.js': 'd44182690dfeea10a5d16bc6041408b3e356611b15e1b76eb72ab4fb1111efd3',
  'web/tools/defensive-neural-encoder-v1.mjs': '2349bab5f349fb7a4162de3f4d65510efcec972b039dd8524a91d196fa9ceca7',
  'web/web前端/AIEngine.js': '2e7ee491a89afca822b9db6c61eb4da839acdbec1c3fdeaaf9ba7c690c4f62df',
  'web/web前端/MultiplayerClock.js': '9cc62a1da3400222c41b07d128fba047f2a57688f13bf42ef3620d66e8d9df80',
  'web/web前端/MultiplayerNativeGeometry.js': 'd44282472047387b682e5cb51ff19b0744f2cf3b2aabc3d4ea5079ad7b5d6c66',
  'web/web前端/MultiplayerHardValue.js': '914f5ead2349aae7d3af3893af76dc3451a508bdfe58527181efbf19f291a874',
  'web/web前端/RootModeSearch.js': 'df89d89667f9f9b4f1180178c127c168d0b0434148d68d7a4852d651300b1671',
};
for (const [path, hash] of Object.entries(requiredHashes))
  check(closure[resolve(root, path)]?.sha256 === hash, `Frozen closure mismatch: ${path}`);
async function verifySources() {
  for (const [key, path] of Object.entries(paths))
    check(sha(await readFile(path)) === hashes[key], `Source changed during verification: ${key}`);
  for (const [path, info] of Object.entries(closure))
    check(sha(await readFile(path)) === info.sha256, `Closure source drift: ${path}`);
}
const config = JSON.parse(bytes.config), envelope = JSON.parse(bytes.checkpoint);
const { integrity, ...cp } = envelope;
check(integrity === digest(cp), 'Checkpoint integrity mismatch');
check(config.schema === 'lifeline-baseline-arena-v5-relation' && config.schedule?.length === 16 && cp.games?.length === 16,
  'Unexpected development evidence');
const long = cp.games.find(g => g.id === 'opening-c-black-0-white-1');
const short = cp.games.find(g => g.id === 'opening-c-black-1-white-0');
const opening = config.openings.find(o => o.id === 'c');
check(long?.actions?.length === 85 && short?.actions?.length === 6 && short.actions.at(-1).type === 'pass'
  && opening?.actions?.length === 2, 'Unexpected fixed prefixes');
const settings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1',
  startPlayer: 'BLACK', deferTerritoryUpdates: true };
const specs = [
  { id: 'long-before-last-5', game: long.id, openingCount: 2, arenaCount: 80 },
  { id: 'short-before-final-pass', game: short.id, openingCount: 2, arenaCount: short.actions.length - 1 },
];
function reconstruct(spec) {
  const game = cp.games.find(g => g.id === spec.game);
  const scheduled = config.schedule.find(g => g.id === spec.game);
  check(game && scheduled && game.opening.id === 'c' && scheduled.openingId === 'c'
    && game.opening.steps.length === 2 && game.actions.length >= spec.arenaCount, 'Prefix identity mismatch');
  const engine = new GameEngine(settings); engine._isReplayingBatch = true;
  const initial = serializeEngineState(engine), actions = [];
  const rows = [...game.opening.steps.slice(0, spec.openingCount), ...game.actions.slice(0, spec.arenaCount)];
  for (const [index, row] of rows.entries()) {
    check(!engine.gameOver && row.actor === engine.currentPlayer && digest(serializeEngineState(engine)) === row.before,
      `Prefix before/actor mismatch ${spec.id}/${index}`);
    if (index < spec.openingCount) {
      const expectedAction = opening.actions[index];
      check(row.actor === expectedAction.actor && row.type === expectedAction.type
        && isDeepStrictEqual(row.point, expectedAction.point), 'Opening action mismatch');
    } else {
      check(row.profileIndex === (row.actor === 'BLACK' ? scheduled.blackProfileIndex : scheduled.whiteProfileIndex),
        'Scheduled seat mismatch');
    }
    check(row.type === 'move' || row.type === 'pass' && row.point === null, 'Invalid prefix action');
    const result = row.type === 'pass' ? engine.skipTurn() : engine.playMove(row.point);
    check(result?.success && digest(serializeEngineState(engine)) === row.after,
      `Prefix action/after mismatch ${spec.id}/${index}`);
    actions.push({ actor: row.actor, type: row.type, point: row.point, before_sha256: row.before, after_sha256: row.after });
  }
  check(!engine.gameOver, `Prefix unexpectedly terminal: ${spec.id}`);
  const { deferTerritoryUpdates, ...prefixSettings } = settings;
  const prefix = { schema: 'lifeline-native-terminal-trajectory-v1', run_id: 'bridge_20261118', game_id: spec.game,
    source: { generator: 'bridge_fixture_v1', config_sha256: hashes.config, generator_source_sha256: hashes.script },
    settings: prefixSettings, initial_state: initial, initial_state_sha256: digest(initial), actions,
    result: { kind: 'truncated', final_state_sha256: digest(serializeEngineState(engine)), reason: 'bridge_fixture' } };
  return { engine, prefix };
}
function restoration(engine) {
  const scratchNames = ['_bfsQueue', '_bfsWall', '_bfsWater', '_bfsRequired'];
  return {
    state: serializeEngineState(engine), replay: engine._captureReplayState(), batch: engine._isReplayingBatch,
    scratch: scratchNames.map(name => Array.from(engine[name])), epoch: engine._bfsEpoch,
    legalCacheOwn: Object.hasOwn(engine, '_snapshotLegalCache'),
    legalCache: structuredClone(engine._snapshotLegalCache),
    probeOwn: Object.hasOwn(engine, '_moveProbeUndo'),
    probe: structuredClone(engine._moveProbeUndo),
  };
}
const states = specs.map(spec => {
  const { engine } = reconstruct(spec);
  return { ...spec, state_sha256: digest(serializeEngineState(engine)), actor: engine.currentPlayer };
});
await verifySources();
check(Date.now() < deadlineUtc, 'Authorization deadline passed before protocol');
const normalize = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const parent = await realpath(base), actualScratch = await realpath(scratch);
check(normalize(parent) === normalize(base) && normalize(actualScratch) === normalize(scratch)
  && normalize(base).startsWith(normalize(scratch) + sep), 'Redirected scratch path');
const output = resolve(base, `native-immediate-encoding-${randomUUID()}`);
await mkdir(output);
check(normalize(await realpath(output)) === normalize(output), 'Redirected output path');
async function writeExclusive(name, value) {
  const raw = Buffer.from(JSON.stringify(value) + '\n'), file = await open(resolve(output, name), 'wx');
  try { await file.writeFile(raw); await file.sync(); } finally { await file.close(); }
  return sha(raw);
}
check(states.find(state => state.id === 'short-before-final-pass').state_sha256
  === 'db979df25a05bd3fd343fcbebf1af84542fc562b111fae7bd2aa8b7076b71821', 'Counterexample state mismatch');
const protocol = { schema: 'native-immediate-win-encoding-verification-v1',
  created_utc: new Date().toISOString(), authorization_deadline_utc: new Date(deadlineUtc).toISOString(),
  source_paths: paths, source_sha256: hashes, static_relative_import_closure: closure, node_version: process.version,
  settings, states, proof_time_ms: 250,
  limitations: ['Two observed development fixtures only; not training, a holdout, a formal dataset or evidence of strength.',
    'No deep teacher, retired training entry, fitting or cross-split feedback. Targets are same-engine immediate-win proofs.',
    'Source claims in a prefix are not authenticated; closure hashes identify these local input bytes.',
    'The proof deadline is cooperative; the single child has a 30-second external cap and this is not a recovery test.'] };
const protocolHash = await writeExclusive('protocol.json', protocol), started = performance.now(), reports = [];
for (const spec of states) {
  check(Date.now() < deadlineUtc, 'Authorization deadline passed before proof');
  await verifySources();
  const { engine, prefix } = reconstruct(spec), before = restoration(engine);
  check(digest(before.state) === spec.state_sha256 && engine.currentPlayer === spec.actor, 'Frozen state mismatch');
  check(Date.now() < deadlineUtc, 'Authorization deadline passed before proof');
  const proof = proveNativeTerminalRoots(engine, { timeMs: 250 });
  check(isDeepStrictEqual(before, restoration(engine)), 'Proof did not restore full state/cache/scratch');
  const qualification = qualifyNativeImmediateWin(prefix, proof);
  check(digest(serializeEngineState(engine)) === spec.state_sha256, 'Qualification mutated source state');
  const fileBase = String(reports.length).padStart(2, '0') + '-' + spec.id;
  const prefixHash = await writeExclusive(fileBase + '.prefix.json', prefix);
  const proofHash = await writeExclusive(fileBase + '.proof.json', proof);
  const qualificationHash = await writeExclusive(fileBase + '.qualification.json', qualification);
  check(qualification.policy_mask && qualification.value_mask && qualification.value_target === 1
    && qualification.root_state_sha256 === spec.state_sha256 && qualification.root_actor === spec.actor,
    'No qualified immediate-win target: refused encoding');
  const beforeEncoding = serializeEngineState(engine);
  const moves = fastPolicyCandidates(engine).map(move => ({ point: move.point, features: [...move.features, 0] }));
  moves.push({ point: null, features: [...Array(16).fill(0), 1] });
  const observation = encodeDefensiveNeuralPosition(engine, moves);
  check(isDeepStrictEqual(serializeEngineState(engine), beforeEncoding), 'Encoding changed complete serialized state');
  check(isDeepStrictEqual(observation.legal, qualification.legal_mask)
    && isDeepStrictEqual(observation.legal, proof.legal_mask)
    && observation.actions.length === 67 && observation.actions.every(a => a.length === 17 && a.every(Number.isFinite)),
    'Encoded mask or feature shape mismatch');
  const wins = qualification.verified_terminal_roots.filter(row => row.value === 1).map(row => row.index);
  const target = qualification.policy_target;
  check(wins.length > 0 && target.length === observation.legal.length
    && target.every((value, index) => Number.isFinite(value) && value >= 0
      && (wins.includes(index) ? Math.abs(value - 1 / wins.length) < 1e-12 : value === 0))
    && Math.abs(target.reduce((a, b) => a + b, 0) - 1) < 1e-12, 'Policy target disagrees with verified wins');
  const example = { schema: 'native-immediate-win-encoded-example-v1', target_kind: qualification.target_kind,
    source_state_sha256: spec.state_sha256, root_actor: spec.actor, observation,
    policy_mask: true, policy_target: target, value_mask: true, value_target: 1,
    limitation: 'Two fixed development fixtures; untrained bridge verification only.' };
  const encodedHash = await writeExclusive(fileBase + '.encoded.json', example);
  reports.push({ state: spec.id, state_sha256: spec.state_sha256, actor: spec.actor,
    legal_roots: observation.legal.filter(Boolean).length, verified_winning_indices: wins,
    proof_elapsed_ms: proof.budget.elapsedMs, proof_timed_out: proof.budget.timedOut,
    prefix: fileBase + '.prefix.json', prefix_sha256: prefixHash, proof: fileBase + '.proof.json', proof_sha256: proofHash,
    qualification: fileBase + '.qualification.json', qualification_sha256: qualificationHash,
    encoded: fileBase + '.encoded.json', encoded_sha256: encodedHash, state_preserved: true });
}
await verifySources();
const report = { schema: 'native-immediate-win-encoding-verification-report-v1',
  status: 'COMPLETE_BRIDGE_VERIFICATION_ONLY', output_root: output, protocol_sha256: protocolHash,
  finished_utc: new Date().toISOString(), loop_wall_ms: performance.now() - started,
  worker_wall_ms_before_report: performance.now() - workerStarted, count: reports.length, reports,
  limitations: protocol.limitations };
const reportHash = await writeExclusive('report.json', report);
console.log(JSON.stringify({ status: report.status, output, report_sha256: reportHash, count: reports.length }));
