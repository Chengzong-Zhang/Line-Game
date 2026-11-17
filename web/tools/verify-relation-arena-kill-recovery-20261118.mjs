// Windows-only supervised v5 integration fixture. It never trains or alters
// candidate/dataset evidence. Two short games are not a strength assessment.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { isAbsolute, resolve } from 'node:path';
import { sources } from './run-ai-baseline-arena-20261117.mjs';

const started = Date.now(), hardDeadline = started + 120000;
assert.equal(process.platform, 'win32', 'This process-identity fixture requires Windows');
const args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name), value = args[index + 1];
  assert.ok(index >= 0 && value && isAbsolute(value), `Required absolute ${name}`);
  return resolve(value);
}
const profile = { strategy: 'relation-policy-g11-v1', timeLimitMs: 10000,
  candidatePath: option('--candidate'), fitReceiptPath: option('--fit-receipt'),
  datasetManifestPath: option('--dataset-manifest'), pythonPath: option('--python') };
const root = process.cwd(), base = resolve('working/tmp/high-level-ai-20261117/arena');
await mkdir(base, { recursive: true });
const run = await mkdtemp(resolve(base, 'relation-supervised-kill-'));
const arena = resolve('web/tools/run-ai-baseline-arena-20261117.mjs');
const supervisor = resolve('web/tools/supervise-ai-experiment-20261117.mjs');
const verifier = resolve('web/tools/verify-ai-baseline-screening-20261118.mjs');
const configPath = resolve(run, 'config.json'), jobPath = resolve(run, 'job.json');
const config = { schema: 'lifeline-baseline-arena-v5-relation',
  description: 'supervised kill/recovery fixture; no strength evaluation',
  settings: { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
    rootMode: 'classic', deferTerritoryUpdates: true, protectionRule: 'duel-first-unprotected-v1' },
  profiles: [profile, { strategy: 'minimax', depth: 4, timeLimitMs: 5000 }], timeoutMs: 10000, maxPlies: 4,
  openings: [{ id: 'a', actions: [{ type: 'move', actor: 'BLACK', point: [1, 0] },
    { type: 'move', actor: 'WHITE', point: [9, 0] }] }],
  schedule: [{ id: 'opening-a-black-0-white-1', openingId: 'a', blackProfileIndex: 0, whiteProfileIndex: 1 },
    { id: 'opening-a-black-1-white-0', openingId: 'a', blackProfileIndex: 1, whiteProfileIndex: 0 }] };
await writeFile(configPath, JSON.stringify(config), { flag: 'wx' });
const sourceHashes = await sources(config); // validates the real fit before launch
const workerDeadline = Math.min(started + 95000, hardDeadline - 20000);
assert.ok(Date.now() + 10000 < workerDeadline, 'Preflight exhausted fixture budget');
const job = { schema: 'lifeline-supervised-job-v1', run_root: run, cwd: root,
  command: [process.execPath, arena, '--run-root', run, '--config', configPath],
  identity_files: [supervisor, configPath, ...Object.keys(sourceHashes)], absolute_deadline_epoch_ms: workerDeadline,
  max_wall_seconds: 95, worker_wall_seconds: 85, max_restarts: 3, max_no_progress_exits: 3,
  poll_ms: 100, stop_grace_seconds: 1 };
await writeFile(jobPath, JSON.stringify(job), { flag: 'wx' });
const child = spawn(process.execPath, [supervisor, '--job', jobPath], { cwd: root, windowsHide: true });
let output = '';
child.stdout.on('data', chunk => { output += chunk; });
child.stderr.on('data', chunk => { output += chunk; });
const done = new Promise((ok, fail) => { child.once('error', fail); child.once('close', code => ok(code)); });
const timeout = setTimeout(() => { void writeFile(resolve(run, 'STOP'), 'fixture deadline'); },
  Math.max(1, workerDeadline - Date.now()));
const read = async name => JSON.parse(await readFile(resolve(run, name), 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function runPowerShell(script, timeoutMs = 5000) {
  return spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
    Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true, timeout: timeoutMs });
}
const psLiteral = text => `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(text).toString('base64')}'))`;
try {
  let before, state;
  const waitUntil = Math.min(workerDeadline - 10000, Date.now() + 45000);
  while (Date.now() < waitUntil) {
    try {
      before = await read('checkpoint.json'); state = await read('supervisor-state.json');
      if (before.games?.[0]?.actions?.length >= 1 && state.worker_pid && state.active_attempt) break;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    await new Promise(doneWaiting => setTimeout(doneWaiting, 25));
  }
  assert.ok(before?.games?.[0]?.actions?.length >= 1 && state?.worker_pid && state.active_attempt,
    'NO_INFLIGHT_FAIL: expected a durable real relation action before the deadline');
  const prefix = before.games[0].actions, first = prefix[0], opening = before.games[0].opening;
  assert.equal(first.profileIndex, 0); assert.ok(first.workerEvidence?.candidateSha256);
  const launchPath = resolve(run, `worker-${state.active_attempt}.launch.json`);
  const launchBytes = await readFile(launchPath), launch = JSON.parse(launchBytes);
  assert.equal(launch.worker_pid, state.worker_pid); assert.equal(launch.attempt, state.active_attempt);
  assert.equal(launch.identity, state.identity); assert.ok(Number.isSafeInteger(launch.started_epoch_ms));
  const pid = Number(launch.worker_pid);
  assert.ok(Number.isSafeInteger(pid) && pid > 0);
  const probeScript = `$ErrorActionPreference='Stop'; $p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}'; `
    + `if (!$p) { throw 'NO_INFLIGHT_FAIL: worker already exited' }; $created=([DateTimeOffset]($p.CreationDate.ToUniversalTime())).ToUnixTimeMilliseconds(); `
    + `if ([Math]::Abs($created - ${launch.started_epoch_ms}) -gt 10000 -or $created -gt ${launch.started_epoch_ms} + 1000) { throw 'Worker creation mismatch' }; `
    + `$need=@(${psLiteral(arena)},${psLiteral(run)},${psLiteral(configPath)}); foreach($s in $need){ `
    + `if ($p.CommandLine.IndexOf($s,[StringComparison]::OrdinalIgnoreCase) -lt 0) { throw 'Worker command mismatch' } }; `
    + `[Console]::Write($created)`;
  const probe = runPowerShell(probeScript);
  assert.equal(probe.status, 0, probe.stderr || probe.error?.message);
  const expectedCreation = Number(probe.stdout.trim());
  assert.ok(Number.isSafeInteger(expectedCreation) && expectedCreation > 0);
  const current = await read('supervisor-state.json');
  assert.equal(current.worker_pid, launch.worker_pid, 'NO_INFLIGHT_FAIL: active worker changed');
  assert.equal(current.active_attempt, launch.attempt, 'NO_INFLIGHT_FAIL: active attempt changed');
  assert.equal(current.identity, launch.identity); assert.equal(current.deadline_epoch_ms, workerDeadline);
  // Check required command fields and OS creation time. Open a native process
  // handle, recheck its creation time, and terminate through that same handle.
  const nativeKill = `using System;using System.ComponentModel;using System.Runtime.InteropServices;using FILETIME=System.Runtime.InteropServices.ComTypes.FILETIME;public static class RelationFixtureProcess {`
    + `[DllImport("kernel32.dll",SetLastError=true)]static extern IntPtr OpenProcess(uint a,bool b,int p);`
    + `[DllImport("kernel32.dll",SetLastError=true)]static extern bool GetProcessTimes(IntPtr h,out FILETIME c,out FILETIME e,out FILETIME k,out FILETIME u);`
    + `[DllImport("kernel32.dll",SetLastError=true)]static extern bool TerminateProcess(IntPtr h,uint c);`
    + `[DllImport("kernel32.dll")]static extern bool CloseHandle(IntPtr h);`
    + `public static void Kill(int pid,long expected){IntPtr h=OpenProcess(0x1001,false,pid);if(h==IntPtr.Zero)throw new Exception("NO_INFLIGHT_FAIL: worker unavailable or inaccessible",new Win32Exception());`
    + `try{FILETIME c,e,k,u;if(!GetProcessTimes(h,out c,out e,out k,out u))throw new Win32Exception();`
    + `long ticks=((long)(uint)c.dwHighDateTime<<32)|(uint)c.dwLowDateTime;`
    + `long actual=new DateTimeOffset(DateTime.FromFileTimeUtc(ticks)).ToUnixTimeMilliseconds();`
    + `if(actual!=expected)throw new Exception("Worker process was replaced");`
    + `if(!TerminateProcess(h,1))throw new Exception("NO_INFLIGHT_FAIL: worker unavailable or inaccessible",new Win32Exception());}finally{CloseHandle(h);}}}`;
  const script = `$ErrorActionPreference='Stop'; $p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}'; if (!$p) { throw 'NO_INFLIGHT_FAIL: worker already exited' }; `
    + `$created=([DateTimeOffset]($p.CreationDate.ToUniversalTime())).ToUnixTimeMilliseconds(); `
    + `if ($created -ne ${expectedCreation}) { throw 'Worker process was replaced' }; `
    + `$need=@(${psLiteral(arena)},${psLiteral(run)},${psLiteral(configPath)}); foreach($s in $need){ if ($p.CommandLine.IndexOf($s,[StringComparison]::OrdinalIgnoreCase) -lt 0) { throw 'Worker command mismatch' } }; `
    + `Add-Type -TypeDefinition (${psLiteral(nativeKill)}); `
    + `[RelationFixtureProcess]::Kill(${pid},${expectedCreation}); `
    + `[Console]::Write((@{pid=${pid};creation_epoch_ms=$created;launch_epoch_ms=${launch.started_epoch_ms}}|ConvertTo-Json -Compress))`;
  const killed = runPowerShell(script);
  assert.equal(killed.status, 0, killed.stderr || killed.error?.message);
  const processIdentity = JSON.parse(killed.stdout);
  let completionTimer;
  const completed = await Promise.race([done.then(code => ({ finished: true, code })), new Promise(resolveWait => {
    completionTimer = setTimeout(() => resolveWait({ finished: false }), Math.max(1, hardDeadline - Date.now()));
  })]);
  clearTimeout(completionTimer);
  assert.equal(completed.finished, true, 'Supervisor did not exit before the fixture deadline');
  const code = completed.code;
  clearTimeout(timeout);
  assert.equal(code, 0, output);
  const checkpoint = await read('checkpoint.json'), progress = await read('progress.json');
  const after = await read('supervisor-state.json');
  assert.equal(progress.status, 'COMPLETE'); assert.equal(progress.completed_games, 2);
  assert.equal(after.status, 'COMPLETE'); assert.equal(after.active_attempt, null); assert.equal(after.worker_pid, null);
  assert.ok(after.attempts >= 2); assert.equal(after.deadline_epoch_ms, workerDeadline);
  const exit = await read(`worker-${launch.attempt}.exit.json`);
  assert.equal(exit.attempt, launch.attempt); assert.equal(exit.worker_pid, launch.worker_pid);
  assert.equal(exit.identity, launch.identity); assert.equal(exit.cancelled, null);
  assert.ok(exit.exit_code !== 0 || exit.signal);
  assert.equal(JSON.stringify(checkpoint.games[0].actions.slice(0, prefix.length)), JSON.stringify(prefix));
  assert.equal(JSON.stringify(checkpoint.games[0].opening), JSON.stringify(opening));
  assert.equal(hash(await readFile(launchPath)), hash(launchBytes));
  assert.equal(checkpoint.games.length, 2);
  assert.ok(checkpoint.games.every(game => ['terminal', 'truncated'].includes(game.result?.status)
    && game.actions.some(action => action.profileIndex === 0)));
  const expectedUnits = checkpoint.games.reduce((sum, game) => sum + game.actions.length + 1, 0);
  assert.equal(checkpoint.units, expectedUnits); assert.equal(progress.progress_units, expectedUnits);
  for (const action of checkpoint.games.flatMap(game => game.actions).filter(action => action.profileIndex === 0)) {
    assert.equal(action.workerEvidence.candidateSha256, sourceHashes[profile.candidatePath]);
    assert.equal(action.workerEvidence.receiptSha256, sourceHashes[profile.fitReceiptPath]);
    assert.equal(action.workerEvidence.manifestSha256, sourceHashes[profile.datasetManifestPath]);
  }
  const launches = [];
  for (let attempt = 1; attempt <= after.attempts; attempt++) {
    const launched = await read(`worker-${attempt}.launch.json`), finished = await read(`worker-${attempt}.exit.json`);
    assert.equal(finished.identity, launched.identity); assert.equal(finished.worker_pid, launched.worker_pid);
    launches.push(launched);
  }
  const remaining = hardDeadline - Date.now();
  assert.ok(remaining > 1000, 'No time remains for independent replay');
  const checked = spawnSync(process.execPath, [verifier, '--config', configPath, '--checkpoint', resolve(run, 'checkpoint.json')],
    { cwd: root, encoding: 'utf8', windowsHide: true, timeout: remaining });
  assert.equal(checked.status, 0, checked.stderr || checked.error?.message);
  // Only inspect processes whose command line includes this scratch run/job;
  // the PowerShell query embeds paths as base64 and therefore cannot match itself.
  const inspect = `$need=@(${psLiteral(run)},${psLiteral(jobPath)}); $p=Get-CimInstance Win32_Process | Where-Object { $cmd=$_.CommandLine; $cmd -and ($need | Where-Object { $cmd.IndexOf($_,[StringComparison]::OrdinalIgnoreCase) -ge 0 }) }; [Console]::Write(@($p).Count)`;
  assert.ok(hardDeadline - Date.now() > 0, 'No time remains for process-exit checks');
  const remainingProcesses = runPowerShell(inspect, Math.min(5000, hardDeadline - Date.now()));
  assert.equal(remainingProcesses.status, 0, remainingProcesses.stderr || remainingProcesses.error?.message);
  assert.equal(remainingProcesses.stdout.trim(), '0', 'Scratch-run processes remain');
  const guardians = launches.filter(item => Number.isSafeInteger(item.guardian_pid));
  const guardianInput = psLiteral(JSON.stringify(guardians));
  const inspectGuardians = `$records=ConvertFrom-Json (${guardianInput}); foreach($g in @($records)){ `
    + `$p=Get-CimInstance Win32_Process -Filter ("ProcessId = " + $g.guardian_pid); `
    + `if ($p -and $p.CommandLine -and $p.CommandLine.Contains('windows-job-guardian-20261117.ps1')) { `
    + `$t=([DateTimeOffset]($p.CreationDate.ToUniversalTime())).ToUnixTimeMilliseconds(); `
    + `if ([Math]::Abs($t-$g.started_epoch_ms) -le 10000) { throw 'Registered guardian remains' } } }; [Console]::Write('0')`;
  assert.ok(hardDeadline - Date.now() > 0, 'No time remains for guardian-exit checks');
  const guardianCheck = runPowerShell(inspectGuardians, Math.min(5000, hardDeadline - Date.now()));
  assert.equal(guardianCheck.status, 0, guardianCheck.stderr || guardianCheck.error?.message);
  assert.equal(guardianCheck.stdout.trim(), '0');
  assert.ok(Date.now() <= hardDeadline, 'Fixture exceeded 120-second absolute deadline');
  await writeFile(resolve(run, 'relation-kill-verification.json'), JSON.stringify({ status: 'PASS',
    scope: 'real fitted g11 profile; two bounded games; identified worker kill and supervised recovery',
    elapsedMs: Date.now() - started, attempts: after.attempts, units: checkpoint.units,
    originalPrefixSha256: hash(JSON.stringify(prefix)), originalLaunchSha256: hash(launchBytes), processIdentity,
    candidateSha256: sourceHashes[profile.candidatePath], receiptSha256: sourceHashes[profile.fitReceiptPath],
    manifestSha256: sourceHashes[profile.datasetManifestPath], replayVerified: true, noScratchProcesses: true }, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: 'PASS', run, attempts: after.attempts, units: checkpoint.units }));
} finally {
  clearTimeout(timeout);
  if (child.exitCode === null && child.signalCode === null) {
    await writeFile(resolve(run, 'STOP'), 'fixture cleanup');
    let cleanupTimer;
    const cleaned = await Promise.race([done.then(() => true), new Promise(resolveWait => {
      cleanupTimer = setTimeout(() => resolveWait(false), Math.max(1, Math.min(5000, hardDeadline - Date.now())));
    })]);
    clearTimeout(cleanupTimer);
    if (!cleaned) {
      child.stdout.destroy(); child.stderr.destroy(); child.unref();
      process.stderr.write(`Supervisor did not exit after STOP; inspect ${run}\n`);
      process.exitCode = 78;
    }
  }
}
