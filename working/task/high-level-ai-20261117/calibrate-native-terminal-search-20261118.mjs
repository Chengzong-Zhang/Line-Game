import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../../../web/web前端/GameEngine.js';
import { serializeEngineState } from '../../../web/web前端/AIStateProtocol.js';
import { searchNativeTerminalPolicy } from '../../../web/tools/native-terminal-search-policy-v1.mjs';

// Bounded calibration only: reconstruct existing prefixes, then search isolated
// states. No model, teacher, training, new arena game, or product admission.
const deadlineUtc = 1794981188343;
const workerStarted = performance.now();
const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../../..');
const worker = process.argv[2] === '--worker';
const check = (ok, message) => { if (!ok) throw new Error(message); };
if (!worker) {
  check(process.argv.length === 2 && !process.env.LIFELINE_CALIBRATION_GUARD, 'Usage: node calibrate-native-terminal-search-20261118.mjs');
  const remaining = deadlineUtc - Date.now();
  check(remaining > 0, 'Authorization deadline passed; no worker started');
  const child = spawn(process.execPath, [self, '--worker'], {
    cwd: root, windowsHide: true, stdio: 'inherit',
    env: { ...process.env, LIFELINE_CALIBRATION_GUARD: '1' },
  });
  let expired = false;
  const timer = setTimeout(() => { expired = true; child.kill(); }, Math.min(45000, remaining));
  const code = await new Promise((done, fail) => {
    child.once('error', fail);
    child.once('close', (exitCode, signal) => done(expired ? 124 : signal ? 1 : exitCode ?? 1));
  }).finally(() => clearTimeout(timer));
  if (expired) process.stderr.write('Calibration worker exceeded its time limit; incomplete output must not be treated as a result.\n');
  process.exit(code);
}
check(process.argv.length === 3 && process.env.LIFELINE_CALIBRATION_GUARD === '1', 'Worker requires coordinator');
check(Date.now() < deadlineUtc, 'Authorization deadline passed');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const scratch = resolve(root, 'working/tmp');
const paths = {
  script: self,
  module: resolve(root, 'web/tools/native-terminal-search-policy-v1.mjs'),
  native: resolve(root, 'web/web前端/GameEngine.js'),
  protocol: resolve(root, 'web/web前端/AIStateProtocol.js'),
  web_package: resolve(root, 'web/package.json'),
  config: resolve(base, 'arena/relation-development-plan-FxiS9j/config.json'),
  checkpoint: resolve(base, 'continuation-standard-g11-20261118-eval-v1/checkpoint.json'),
  node: process.execPath,
};
const expected = {
  module: '29c23ef0152e8ff566520611df5a6d9e4b6845ac3c51a9dd181c6e8e7a6cf332',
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
async function verifySources() {
  for (const [key, path] of Object.entries(paths))
    check(sha(await readFile(path)) === hashes[key], `Source changed during calibration: ${key}`);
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
  { id: 'fresh-genesis', game: long.id, openingCount: 0, arenaCount: 0 },
  { id: 'c-opening-2', game: long.id, openingCount: 2, arenaCount: 0 },
  { id: 'long-after-20', game: long.id, openingCount: 2, arenaCount: 20 },
  { id: 'long-before-last-5', game: long.id, openingCount: 2, arenaCount: 80 },
  { id: 'short-before-final-pass', game: short.id, openingCount: 2, arenaCount: short.actions.length - 1 },
];
function reconstruct(spec) {
  const game = cp.games.find(g => g.id === spec.game);
  const scheduled = config.schedule.find(g => g.id === spec.game);
  check(game && scheduled && game.opening.id === 'c' && scheduled.openingId === 'c'
    && game.opening.steps.length === 2 && game.actions.length >= spec.arenaCount, 'Prefix identity mismatch');
  const engine = new GameEngine(settings); engine._isReplayingBatch = true;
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
  }
  check(!engine.gameOver, `Prefix unexpectedly terminal: ${spec.id}`);
  return engine;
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
  const engine = reconstruct(spec);
  return { ...spec, state_sha256: digest(serializeEngineState(engine)), actor: engine.currentPlayer };
});
await verifySources();
check(Date.now() < deadlineUtc, 'Authorization deadline passed before protocol');
const normalize = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const parent = await realpath(base), actualScratch = await realpath(scratch);
check(normalize(parent) === normalize(base) && normalize(actualScratch) === normalize(scratch)
  && normalize(base).startsWith(normalize(scratch) + sep), 'Redirected scratch path');
const output = resolve(base, `native-search-calibration-${randomUUID()}`);
await mkdir(output);
check(normalize(await realpath(output)) === normalize(output), 'Redirected output path');
async function writeExclusive(name, value) {
  const raw = Buffer.from(JSON.stringify(value) + '\n'), file = await open(resolve(output, name), 'wx');
  try { await file.writeFile(raw); await file.sync(); } finally { await file.close(); }
  return sha(raw);
}
const protocol = {
  schema: 'native-terminal-search-cost-calibration-v1', created_utc: new Date().toISOString(),
  authorization_deadline_utc: new Date(deadlineUtc).toISOString(),
  source_paths: paths, source_sha256: hashes, node_version: process.version,
  settings, states, budgets_ms: [250, 1000], maxAttempts: 64, maxRolloutSteps: 200,
  seed: 20261118, exploration: Math.SQRT2,
  limitations: ['Local bounded calibration, not training, a new arena game, blind evaluation, strength evidence or product admission.',
    'π, Q and WDL condition on natural terminals completed within this budget and are selection biased; PASS probability 1 does not prove it is optimal.',
    'Cooperative search deadlines are not hard limits; the single child has a 45-second external cap, not a recovery test.'],
};
const protocolHash = await writeExclusive('protocol.json', protocol);
const start = performance.now(), rows = [];
for (const spec of states) {
  for (const timeMs of [250, 1000]) {
    check(Date.now() < deadlineUtc, 'Authorization deadline passed before search');
    await verifySources();
    const engine = reconstruct(spec), before = restoration(engine);
    check(digest(before.state) === spec.state_sha256 && engine.currentPlayer === spec.actor, 'Frozen state mismatch');
    check(Date.now() < deadlineUtc, 'Authorization deadline passed before search');
    const t0 = performance.now();
    const result = searchNativeTerminalPolicy(engine, { seed: 20261118, maxAttempts: 64,
      maxRolloutSteps: 200, timeMs, exploration: Math.SQRT2 });
    const wallMs = performance.now() - t0, after = restoration(engine);
    check(isDeepStrictEqual(before, after), `State/cache restoration failed: ${spec.id}/${timeMs}`);
    const reportName = `${String(rows.length).padStart(2, '0')}-${spec.id}-${timeMs}.json`;
    const rawHash = await writeExclusive(reportName, { spec, timeMs, wall_ms: wallMs, restored: true, result });
    const zero = result.roots.filter(edge => edge.completed === 0).length;
    const attempted = result.roots.filter(edge => edge.attempts > 0).length;
    const pass = result.roots.find(edge => edge.action.type === 'pass');
    check(pass && result.roots.filter(edge => edge.action.type === 'pass').length === 1, 'Invalid PASS root');
    rows.push({ state: spec.id, state_sha256: spec.state_sha256, time_ms: timeMs, wall_ms: wallMs,
      elapsed_ms: result.budget.elapsedMs, timed_out: result.budget.timedOut,
      attempts: result.stats.attempts, completed: result.stats.completed, unknown: result.stats.unknown,
      legal_root_count: result.roots.length, placement_root_count: result.roots.length - 1,
      pass_attempted: pass.attempts, pass_completed: pass.completed,
      pass_pi: result.policy_target ? result.policy_target[pass.index] : null,
      zero_completion_roots: zero, attempted_root_coverage: attempted / result.roots.length,
      completed_root_coverage: (result.roots.length - zero) / result.roots.length,
      status: result.status, restored: true, report: reportName, report_sha256: rawHash });
  }
}
await verifySources();
const summary = { schema: 'native-terminal-search-cost-calibration-summary-v1', status: 'COMPLETE_CALIBRATION_ONLY',
  output_root: output, protocol_sha256: protocolHash, finished_utc: new Date().toISOString(),
  search_loop_wall_ms: performance.now() - start, worker_wall_ms_before_summary: performance.now() - workerStarted,
  count: rows.length, rows,
  limitations: protocol.limitations };
const summaryHash = await writeExclusive('summary.json', summary);
console.log(JSON.stringify({ status: summary.status, output, summary_sha256: summaryHash, count: rows.length }));
