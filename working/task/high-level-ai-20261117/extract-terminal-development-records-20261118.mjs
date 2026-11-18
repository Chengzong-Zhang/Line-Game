// One bounded, local conversion of the already-observed 16 development games.
// No search, model, teacher, new game, data split, or fitting is performed.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../../../web/web前端/GameEngine.js';
import { serializeEngineState } from '../../../web/web前端/AIStateProtocol.js';

// Keep the overall wall-clock watchdog outside the process that runs native
// synchronous work. On Windows terminate its process tree, including a CLI
// child, rather than leaving an orphan after a timeout.
const workerMode = process.argv[2] === '--supervised-worker';
if (!workerMode) {
  if (process.env.LIFELINE_TERMINAL_ADAPTER_GUARD) throw new Error('Unexpected adapter guard environment');
  const forwarded = process.argv.slice(2);
  if (!(forwarded.length === 0 || forwarded.length === 2 && forwarded[0] === '--output-root' && isAbsolute(forwarded[1])))
    throw new Error('Usage: node extract-terminal-development-records-20261118.mjs [--output-root ABS_NEW_DIR]');
  const worker = spawn(process.execPath, [fileURLToPath(import.meta.url), '--supervised-worker', ...forwarded], {
    cwd: resolve(dirname(fileURLToPath(import.meta.url)), '../../..'), windowsHide: true, stdio: 'inherit',
    detached: process.platform !== 'win32', env: { ...process.env, LIFELINE_TERMINAL_ADAPTER_GUARD: '1' },
  });
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    if (process.platform === 'win32') {
      const killer = spawn(resolve(process.env.SystemRoot, 'System32/taskkill.exe'), ['/PID', String(worker.pid), '/T', '/F'],
        { windowsHide: true, stdio: 'ignore' });
      killer.once('error', () => worker.kill());
      killer.once('close', code => { if (code !== 0) worker.kill(); });
    } else {
      try { process.kill(-worker.pid, 'SIGKILL'); } catch { worker.kill('SIGKILL'); }
    }
  }, 300000);
  const code = await new Promise((done, fail) => {
    worker.once('error', fail);
    worker.once('close', (exitCode, signal) => done(expired ? 124 : signal ? 1 : (exitCode ?? 1)));
  }).finally(() => clearTimeout(timer));
  if (expired) process.stderr.write('Five-minute wall-clock limit reached; supervised process tree was terminated.\n');
  process.exit(code);
}
if (process.env.LIFELINE_TERMINAL_ADAPTER_GUARD !== '1') throw new Error('Internal worker requires its supervisor');

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../../..');
const scratch = resolve(root, 'working/tmp'), base = resolve(scratch, 'high-level-ai-20261117');
const configPath = resolve(base, 'arena/relation-development-plan-FxiS9j/config.json');
const checkpointPath = resolve(base, 'continuation-standard-g11-20261118-eval-v1/checkpoint.json');
const cli = resolve(root, 'web/tools/terminal-selfplay-targets-v1.mjs');
const fixture = resolve(root, 'web/web前端/tests/verify-terminal-selfplay-targets-v1.mjs');
const files = [self, cli, fixture, resolve(root, 'web/web前端/GameEngine.js'),
  resolve(root, 'web/web前端/AIStateProtocol.js'), resolve(root, 'web/package.json'), configPath, checkpointPath];
const expectedConfig = 'a1a770cc67209f24eb4e4c054459d1ae058ca257ce6cf94ee065659d547c1441';
const expectedCheckpoint = 'c1faf585ada428720c3d67f0b1546579b3a5fc29754c000ee92ee0c5f25e90f7';
const sha = x => createHash('sha256').update(x).digest('hex'), digest = x => sha(JSON.stringify(x));
const same = isDeepStrictEqual, check = (condition, message) => { if (!condition) throw new Error(message); };
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const unseal = x => { const { integrity, ...body } = x ?? {}; check(integrity === digest(body), 'Invalid evidence integrity'); return body; };
const args = process.argv.slice(3);
check(args.length === 0 || args.length === 2 && args[0] === '--output-root' && isAbsolute(args[1]),
  'Usage: node extract-terminal-development-records-20261118.mjs [--output-root ABS_NEW_DIR]');
const output = args.length ? resolve(args[1]) : resolve(base, `terminal-development-${randomUUID()}`);
const timeLimit = 300000, started = Date.now(), deadline = started + timeLimit;
const budget = () => check(Date.now() < deadline, 'Overall five-minute deadline exceeded');
const hashes = {};
for (const path of files) { budget(); hashes[path] = sha(await readFile(path)); }
check(hashes[configPath] === expectedConfig && hashes[checkpointPath] === expectedCheckpoint, 'Wrong frozen config or checkpoint');
const actualScratch = await realpath(scratch), parent = await realpath(dirname(output));
check(norm(actualScratch) === norm(scratch) && (norm(parent) === norm(scratch) || within(parent, scratch))
  && norm(parent) === norm(dirname(output)) && within(output, scratch), 'Output must be new local scratch, without redirected parent');
// mkdir is exclusive: a pre-existing output directory is always an error.
await mkdir(output); check(norm(await realpath(output)) === norm(output), 'Output directory redirected');
async function exclusive(path, value) {
  const raw = Buffer.from(`${JSON.stringify(value)}\n`), file = await open(path, 'wx');
  try { await file.writeFile(raw); await file.sync(); } finally { await file.close(); }
  return sha(raw);
}
async function verifyFrozen() {
  for (const [path, hash] of Object.entries(hashes)) { budget(); check(sha(await readFile(path)) === hash, `Frozen input/source drift: ${path}`); }
}
// The child's timer is bounded by both 15 seconds and remaining overall time.
// The separate coordinator also enforces the overall wall-clock deadline.
async function runCli(input, out) {
  budget(); const remaining = deadline - Date.now(), timeout = Math.min(15000, remaining);
  check(timeout > 0, 'No time remains for terminal extractor');
  return await new Promise((done, fail) => {
    const child = spawn(process.execPath, [cli, '--input', input, '--output', out], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', timedOut = false, exceeded = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeout);
    const capture = (which, value) => { if (which === 'out') stdout += value; else stderr += value;
      if (stdout.length + stderr.length > 16384) { exceeded = true; child.kill(); } };
    child.stdout.on('data', b => capture('out', b)); child.stderr.on('data', b => capture('err', b));
    child.once('error', error => { clearTimeout(timer); fail(error); });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      if (timedOut || exceeded || code !== 0 || signal !== null) return fail(new Error(`Terminal extractor failed: code=${code}, signal=${signal}, timeout=${timedOut}, output_limit=${exceeded}, stderr=${stderr.slice(0, 1000)}`));
      try { const result = JSON.parse(stdout.trim()); budget(); done(result); } catch (error) { fail(error); }
    });
  });
}
const configRaw = await readFile(configPath), cpRaw = await readFile(checkpointPath);
check(sha(configRaw) === expectedConfig && sha(cpRaw) === expectedCheckpoint, 'Frozen data changed before parsing');
const config = JSON.parse(configRaw), cp = unseal(JSON.parse(cpRaw)), settings = config.settings;
check(config.schema === 'lifeline-baseline-arena-v5-relation' && settings.gridSize === 11 && settings.playerCount === 2
  && settings.boardShape === 'triangle' && settings.rulesVersion === 'territory-v3' && settings.rootMode === 'classic'
  && settings.protectionRule === 'duel-first-unprotected-v1' && config.schedule?.length === 16 && cp.games?.length === 16,
'Unexpected fixed development rules or schedule');
const nativeSettings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1', startPlayer: 'BLACK' };
const source = { generator: 'development_arena_adapter_v1', config_sha256: expectedConfig,
  generator_source_sha256: hashes[self], arena_checkpoint_sha256: expectedCheckpoint,
  note: 'Source hashes are caller-declared provenance claims; the adapter checked these exact fixed bytes.' };
const reports = [], totals = { games: 0, opening_actions: 0, arena_actions: 0, records: 0,
  explicit_passes: 0, same_actor_consecutive_pairs: 0, automatic_skip_events: 0, pre_action_skip1: 0 };
for (const [index, game] of cp.games.entries()) {
  budget(); await verifyFrozen();
  const scheduled = config.schedule[index], opening = config.openings.find(x => x.id === scheduled?.openingId);
  check(scheduled?.id === game.id && opening && game.opening?.id === opening.id
    && game.result?.status === 'terminal' && game.result.outcome?.area && Array.isArray(game.result.outcome.leaders)
    && Array.isArray(game.opening.steps) && game.opening.steps.length === opening.actions.length && opening.actions.length === 2
    && Array.isArray(game.actions), `Unexpected scheduled game ${index}`);
  const engine = new GameEngine({ ...nativeSettings, deferTerritoryUpdates: true }); engine._isReplayingBatch = true;
  const initial = serializeEngineState(engine), actions = [], expectedMasks = [];
  let previousActor = null, sameActor = 0, autoSkips = 0, skip1 = 0, passes = 0;
  const append = (row, stage) => {
    budget(); check(!engine.gameOver && row.actor === engine.currentPlayer && ['move', 'pass'].includes(row.type), `${stage}: actor or action mismatch`);
    const before = serializeEngineState(engine), beforeHash = digest(before);
    check(row.before === beforeHash, `${stage}: original before hash mismatch`);
    const legalMoves = engine.getLegalMoves(), mask = Array(engine.validPositions.length + 1).fill(false);
    for (const move of legalMoves) { const key = engine._keyToIdx.get(move.point.join(',')); check(Number.isInteger(key), 'Invalid native legal index'); mask[key] = true; }
    mask[engine.validPositions.length] = true;
    const point = row.type === 'pass' ? null : row.point;
    check(row.type === 'pass' ? row.point === null : Array.isArray(point) && point.length === 2
      && point.every(Number.isInteger) && legalMoves.some(m => same(m.point, point)), `${stage}: illegal action`);
    if (previousActor === row.actor) sameActor++;
    if (before.consecutiveSkips === 1) skip1++;
    const applied = row.type === 'pass' ? engine.skipTurn() : engine.playMove(point);
    check(applied?.success, `${stage}: native action rejected`);
    const after = serializeEngineState(engine), afterHash = digest(after);
    check(afterHash === row.after, `${stage}: original after hash mismatch`);
    const automatic = row.type === 'move' ? after.consecutiveSkips : after.consecutiveSkips - before.consecutiveSkips - 1;
    check(Number.isInteger(automatic) && automatic >= 0 && automatic <= 2, `${stage}: impossible automatic skip count`);
    autoSkips += automatic; if (row.type === 'pass') passes++;
    actions.push({ actor: row.actor, type: row.type, point, before_sha256: beforeHash, after_sha256: afterHash });
    expectedMasks.push(mask);
    previousActor = row.actor;
  };
  for (const [j, step] of game.opening.steps.entries()) {
    const expected = opening.actions[j]; check(step.type === expected.type && step.actor === expected.actor && same(step.point, expected.point), 'Opening config mismatch');
    append(step, `opening ${game.id}/${j}`);
  }
  check(digest(serializeEngineState(engine)) === game.opening.stateHash && same(serializeEngineState(engine), game.opening.state), 'Opening state mismatch');
  for (const [j, action] of game.actions.entries()) {
    const expectedProfile = action.actor === 'BLACK' ? scheduled.blackProfileIndex : scheduled.whiteProfileIndex;
    check(action.profileIndex === expectedProfile, 'Arena profile/seat mismatch'); append(action, `arena ${game.id}/${j}`);
  }
  check(engine.gameOver && engine.resignedPlayers.size === 0, 'Game did not end naturally');
  GameEngine.prototype._updateTerritories.call(engine);
  const finalState = serializeEngineState(engine), area = Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));
  const max = Math.max(...Object.values(area)), leaders = engine.activePlayers.filter(p => area[p] === max);
  const winner = leaders.length === 1 ? leaders[0] : 'DRAW';
  check(same(area, game.result.outcome.area) && same(leaders, game.result.outcome.leaders) && engine.getWinner() === winner
    && digest(serializeEngineState(engine)) === digest(finalState), 'Recorded/native terminal scoring mismatch');
  const trajectory = { schema: 'lifeline-native-terminal-trajectory-v1', run_id: 'continuation_development_20261118',
    game_id: game.id, source, settings: nativeSettings, initial_state: initial, initial_state_sha256: digest(initial), actions,
    result: { kind: 'natural_terminal', final_state_sha256: digest(finalState), area, leaders } };
  const name = String(index).padStart(2, '0'), inputPath = resolve(output, `${name}.trajectory.json`), valuePath = resolve(output, `${name}.values.json`);
  const inputHash = await exclusive(inputPath, trajectory), returned = await runCli(inputPath, valuePath);
  const valueRaw = await readFile(valuePath), value = unseal(JSON.parse(valueRaw));
  check(returned.status === 'EXTRACTED_NOT_TRAINED' && norm(returned.output) === norm(valuePath) && returned.sha256 === sha(valueRaw)
    && value.schema === 'lifeline-native-terminal-value-records-v1' && value.input_sha256 === inputHash
    && value.run_id === trajectory.run_id && value.game_id === game.id && same(value.source_claims, source)
    && same(value.domain, nativeSettings) && value.initial_state_sha256 === trajectory.initial_state_sha256
    && value.final_state_sha256 === trajectory.result.final_state_sha256 && same(value.outcome.area, area)
    && same(value.outcome.leaders, leaders) && value.outcome.winner === winner && value.records.length === actions.length,
  'Extractor output identity, outcome or count mismatch');
  for (const path of [cli, resolve(root, 'web/web前端/GameEngine.js'), resolve(root, 'web/web前端/AIStateProtocol.js'), resolve(root, 'web/package.json')])
    check(value.replay_source_hashes[path] === hashes[path], `Extractor source hash mismatch: ${path}`);
  for (const [j, record] of value.records.entries()) {
    const a = actions[j], expectedValue = winner === 'DRAW' ? 0 : winner === a.actor ? 1 : -1;
    check(record.step === j && record.actor === a.actor && record.state_sha256 === a.before_sha256
      && digest(record.state) === a.before_sha256 && record.after_state_sha256 === a.after_sha256
      && same(record.action, { type: a.type, point: a.point }) && same(record.legal_mask, expectedMasks[j])
      && record.value_mask === true && record.value_target === expectedValue && record.policy_mask === false && record.policy_target === null,
    `Extractor value or action mismatch ${game.id}/${j}`);
  }
  check(returned.records === actions.length && returned.qualified_values === actions.length, 'Extractor summary mismatch');
  reports.push({ game_id: game.id, opening_id: opening.id, opening_actions: opening.actions.length, arena_actions: game.actions.length,
    records: actions.length, winner, area, explicit_passes: passes, same_actor_consecutive_pairs: sameActor,
    automatic_skip_events: autoSkips, pre_action_skip1: skip1, trajectory_sha256: inputHash, values_sha256: sha(valueRaw) });
  totals.games++; totals.opening_actions += opening.actions.length; totals.arena_actions += game.actions.length; totals.records += actions.length;
  totals.explicit_passes += passes; totals.same_actor_consecutive_pairs += sameActor; totals.automatic_skip_events += autoSkips; totals.pre_action_skip1 += skip1;
}
check(totals.games === 16 && totals.opening_actions === 32 && totals.arena_actions === 665 && totals.records === 697
  && cp.units === totals.arena_actions + totals.games, 'Unexpected complete-game/action denominators');
await verifyFrozen(); budget();
const report = { schema: 'terminal-development-extraction-review-v1', status: 'COMPLETE_DEVELOPMENT_NOT_TRAINED',
  started_utc: new Date(started).toISOString(), finished_utc: new Date().toISOString(), output_root: output,
  scope: 'Existing 16 development games reprocessed from native genesis; no new game, teacher, search policy, split, fitting, blind test or product admission.',
  source_hashes: hashes, original_checkpoint_identity: cp.identity, totals, games: reports,
  limitations: ['Source and config fields in individual trajectories are caller-declared claims; this adapter separately checks fixed bytes.',
    'Extractor and adapter use the same native rules, not independent rule implementations.',
    'Per-CLI timeout is at most 15 seconds; the independent coordinator enforces a five-minute wall-clock process-tree timeout, subject to operating-system termination behavior.',
    'Full trajectories and value records remain in the local scratch directory and must not be represented as a new training split.'] };
const reportPath = resolve(output, 'report.json'), reportHash = await exclusive(reportPath, { ...report, integrity: digest(report) });
console.log(JSON.stringify({ status: report.status, report: reportPath, sha256: reportHash, totals }));
