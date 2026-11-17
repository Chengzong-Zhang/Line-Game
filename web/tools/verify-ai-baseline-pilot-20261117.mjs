// Read-only independent replay of an already completed pilot; never runs AI.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {GameEngine} from '../web前端/GameEngine.js';
import {serializeEngineState} from '../web前端/AIStateProtocol.js';

const started = performance.now();
const root = process.cwd();
const run = resolve(root, 'working/tmp/high-level-ai-20261117/arena/g11-pilot-20261117-v1');
const protoPath = resolve(root, 'working/docs/verification/high-level-ai-20261117/PILOT-PROTOCOL-v1.json');
const bytes = (path) => readFile(path);
const json = async (path) => JSON.parse(await bytes(path));
const hash = (data) => createHash('sha256').update(data).digest('hex');
const digest = (v) => hash(JSON.stringify(v));
const unseal = (value) => {
  const {integrity, ...body} = value;
  assert.equal(typeof integrity, 'string');
  assert.equal(digest(body), integrity, 'seal mismatch');
  return body;
};
const eq = (x, y, msg) => assert.deepEqual(x, y, msg);
const file = (name) => resolve(run, name);
const [protocol, jobRaw, cpRaw, summaryRaw, progressRaw, supervisorRaw, eventsRaw, launch, exit] = await Promise.all([
  json(protoPath), bytes(file('job.json')), bytes(file('checkpoint.json')), bytes(file('summary.json')),
  bytes(file('progress.json')), bytes(file('supervisor-state.json')), bytes(file('supervisor-events.jsonl')),
  json(file('worker-1.launch.json')), json(file('worker-1.exit.json')),
]);
const job = JSON.parse(jobRaw), cp = unseal(JSON.parse(cpRaw)), summary = JSON.parse(summaryRaw);
const progress = JSON.parse(progressRaw), supervisor = unseal(JSON.parse(supervisorRaw));
const events = eventsRaw.toString('utf8').trim().split(/\r?\n/).map(JSON.parse);
assert.equal(hash(jobRaw), protocol.job_sha256);
eq(job, protocol.job, 'job differs from protocol');
assert.equal(resolve(job.run_root), run);
assert.equal(resolve(job.cwd), root);
assert.ok(!job.command.includes('--fixture'));
assert.equal(summary.fixture, false);
assert.equal(Date.parse(protocol.deadline), job.absolute_deadline_epoch_ms);
assert.equal(job.max_wall_seconds, 3900);
assert.equal(hash(await bytes(job.command[5])), protocol.config_sha256);
assert.equal(summary.configHash, protocol.config_sha256);
const config = await json(job.command[5]);
eq(summary.profiles, config.profiles);
assert.equal(summary.responseTimeoutMs, config.timeoutMs);
eq(summary.sourceHashes, protocol.source_hashes);
for (const [path, expected] of Object.entries(protocol.source_hashes)) assert.equal(hash(await bytes(path)), expected, path);
for (const path of [...Object.keys(protocol.source_hashes), job.command[5], resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs')])
  assert.ok(job.identity_files.includes(path), `missing identity file ${path}`);
const runtime = summary.runtime;
eq(runtime, {nodeVersion: process.version, nodeExecPath: process.execPath, nodeExecArgv: [], platform: process.platform,
  arch: process.arch, environment: {NODE_OPTIONS: null, NODE_PATH: null}});
assert.ok(!process.env.NODE_OPTIONS && !process.env.NODE_PATH);
assert.equal(digest({configHash: summary.configHash, sourceHashes: summary.sourceHashes, runtime}), cp.identity);
assert.equal(cp.identity, progress.identity);
assert.equal(cp.identity, supervisor.worker_identity);
const hostPaths = [resolve(root, 'web/tools/supervise-three-player-job.mjs'),
  resolve(root, 'web/tools/windows-job-guardian-20261117.ps1'),
  resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), process.execPath,
  ...job.identity_files.map((p) => resolve(job.cwd, p))];
const identityFiles = {};
for (const path of hostPaths) identityFiles[path] = hash(await bytes(path));
assert.equal(digest({raw_job_sha256: hash(jobRaw), identity_files: identityFiles}), supervisor.identity);
assert.equal(supervisor.status, 'COMPLETE');
assert.equal(supervisor.attempts, 1);
assert.equal(supervisor.abnormal_exits, 0);
assert.equal(supervisor.active_attempt, null);
assert.equal(supervisor.deadline_epoch_ms, job.absolute_deadline_epoch_ms);
assert.equal(progress.status, 'COMPLETE');
assert.equal(progress.planned_games, 2);
assert.equal(progress.completed_games, 2);
eq(events.map(e => e.type), ['WORKER_START', 'WORKER_EXIT', 'COMPLETE']);
assert.equal(events[1].code, 0);
assert.equal(events[1].cancellation, null);
assert.equal(exit.exit_code, 0);
assert.equal(exit.cancelled, null);
for (const k of ['attempt', 'host_pid', 'guardian_pid', 'worker_pid', 'identity']) assert.equal(exit[k], launch[k]);
assert.equal(launch.identity, supervisor.identity);

const settings = {gridSize:11, playerCount:2, boardShape:'triangle', rulesVersion:'territory-v3', rootMode:'classic', deferTerritoryUpdates:true};
eq(config.settings, settings);
assert.equal(cp.games.length, 2);
assert.equal(summary.games.length, 2);
let units = 0;
const actions = [], games = [];
for (let i = 0; i < cp.games.length; i++) {
  const record = cp.games[i], game = new GameEngine(settings);
  assert.equal(record.id, `paired-${i}`);
  for (let n = 0; n < record.actions.length; n++) {
    const action = record.actions[n];
    assert.equal(game.gameOver, false);
    assert.equal(action.actor, game.currentPlayer);
    assert.equal(action.profileIndex, action.actor === 'BLACK' ? i : 1-i);
    const beforeState = serializeEngineState(game), before = digest(beforeState);
    assert.equal(before, action.before, `game ${i} action ${n} pre-state`);
    eq(beforeState.historyHashes, [...game.historyHashes]);
    let result;
    if (action.type === 'pass') { assert.equal(action.point, null); result = game.skipTurn(); }
    else {
      assert.equal(action.type, 'move');
      assert.ok(Array.isArray(action.point));
      assert.ok(game.getLegalMoves().some(m => JSON.stringify(m.point) === JSON.stringify(action.point)), `illegal game ${i} action ${n}`);
      result = game.playMove(action.point);
    }
    assert.equal(result.success, true, `game ${i} action ${n}`);
    const afterState = serializeEngineState(game), after = digest(afterState);
    eq(afterState.historyHashes, [...game.historyHashes]);
    assert.equal(after, action.after, `game ${i} action ${n} post-state`);
    for (const key of ['returnedMs','acceptedActionMs']) assert.ok(Number.isFinite(action[key]) && action[key] >= 0);
    assert.equal(action.acceptedWithinResponseBudget, action.acceptedActionMs <= config.timeoutMs);
    actions.push({game:record.id, index:n, actor:action.actor, type:action.type, point:action.point,
      profileIndex:action.profileIndex, before, after, historyCount:afterState.historyHashes.length,
      returnedMs:action.returnedMs, acceptedActionMs:action.acceptedActionMs});
  }
  assert.equal(game.gameOver, true);
  assert.equal(record.result.status, 'terminal');
  game._updateTerritories();
  const area = Object.fromEntries(['BLACK','WHITE'].map(p => [p,game.cachedTerritories[p].area]));
  const best = Math.max(...Object.values(area)), leaders = Object.keys(area).filter(p => area[p] === best);
  eq(record.result.outcome, {area, leaders});
  eq(summary.games[i], {id:record.id, actions:record.actions.length, result:record.result});
  units += record.actions.length + 1;
  games.push({id:record.id, actions:record.actions.length, area, leaders,
    seats:{BLACK:config.profiles[i].strategy, WHITE:config.profiles[1-i].strategy}});
}
assert.equal(cp.units, units);
assert.equal(progress.progress_units, units);
assert.equal(supervisor.progress_units, units);
eq(summary.counts, {terminal:2,truncated:0,timeout:0,error:0,'identity-error':0,'no-result':0,illegal:0});
const over = actions.filter(a => a.acceptedActionMs > config.timeoutMs).length;
assert.equal(over, summary.actionsAcceptedAfterResponseBudget);
function stats(key) {
  const values = actions.map(a => a[key]).sort((a, b) => a - b);
  const quantile = p => values[Math.ceil(p * values.length) - 1];
  return {
    method: 'nearest-rank', n: values.length,
    p50: quantile(.50), p95: quantile(.95), max: values.at(-1),
  };
}
const report = {status:'PASS', checked_at:new Date().toISOString(), elapsed_ms:performance.now()-started,
  units, action_count:actions.length, games, response_ms:stats('returnedMs'), acceptance_ms:stats('acceptedActionMs'),
  accepted_after_response_budget:over, actions, evidence_sha256:{job:hash(jobRaw),checkpoint:hash(cpRaw),summary:hash(summaryRaw),
    progress:hash(progressRaw),supervisor:hash(supervisorRaw),events:hash(eventsRaw)},
  identities:{worker:cp.identity,supervisor:supervisor.identity}, pids:{supervisor:supervisor.supervisor_pid,
    host:launch.host_pid, guardian:launch.guardian_pid, worker:launch.worker_pid}};
process.stdout.write(JSON.stringify(report, null, 2)+'\n');
