// Derived from supervise-ai-experiment-20261117.mjs SHA-256 c9aa523fdd126331060015470b327d59543f0ee38d5473c5712e5cb0d64cba2e.
// Generic entry point for the existing bounded supervisor; the worker owns
// checkpoint validation and incremental, idempotent completion.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const supervisor = resolve(dirname(self), 'supervise-three-player-job-v2.mjs');
try {
  const args = process.argv.slice(2);
  const index = args.indexOf('--job');
  if (index < 0 || !args[index + 1] || args.some((arg) => arg.startsWith('--') && !['--job', '--resume', '--detach'].includes(arg))) {
    throw new Error('Usage: node supervise-ai-experiment-20261122.mjs --job ABSOLUTE_JOB_JSON [--resume] [--detach]');
  }
  const jobPath = resolve(args[index + 1]);
  const job = JSON.parse(await readFile(jobPath, 'utf8'));
  if (!Array.isArray(job.identity_files) || !job.identity_files.some((path) => resolve(job.cwd, path) === self)) {
    throw new Error('Include this entry point in job.identity_files to freeze its identity.');
  }
  const detached = args.includes('--detach');
  const child = spawn(process.execPath, [supervisor, '--job', jobPath, ...(args.includes('--resume') ? ['--resume'] : [])], {
    cwd: job.cwd, detached, windowsHide: true, stdio: detached ? 'ignore' : 'inherit',
  });
  if (detached) {
    await new Promise((done, fail) => { child.once('spawn', done); child.once('error', fail); });
    child.unref();
    console.log(JSON.stringify({ status: 'STARTED_UNVERIFIED', supervisor_pid: child.pid, run_root: job.run_root }));
  } else {
    const result = await new Promise((done, fail) => {
      child.once('error', fail); child.once('exit', (code, signal) => done({ code, signal }));
    });
    process.exitCode = result.code ?? 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 78;
}
