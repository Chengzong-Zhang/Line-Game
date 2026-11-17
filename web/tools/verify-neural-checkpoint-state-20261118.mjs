// Creates a supervised, read-only comparison job; it never starts the job.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const self = fileURLToPath(import.meta.url);
const checker = resolve(root, 'web/tools/verify_neural_checkpoint_state_20261118.py');
const supervisor = resolve(root, 'web/tools/supervise-ai-experiment-20261117.mjs');
const fixtures = resolve(root, 'working/tmp/defensive-neural-fixtures');
const baseline = resolve(fixtures, 'run-ea20ff43c5a240f5acaaac7e23da76b3');
const final = resolve(fixtures, 'final-source-f15802bead794d478ae91d6e76363f13');
const checkpoint = (run, name) => resolve(run, name, 'neural-checkpoint.json');
const pairs = {
  'baseline-cpu': [checkpoint(baseline, 'clean'), checkpoint(baseline, 'direct-cpu-kill')],
  'baseline-cuda': [checkpoint(baseline, 'cuda-clean'), checkpoint(baseline, 'direct-cuda-kill')],
  'final-cpu': [checkpoint(final, 'clean'), checkpoint(final, 'direct-cpu-kill')],
};
const option = name => {
  const matches = process.argv.flatMap((value, i) => value === name ? [i] : []);
  if (matches.length !== 1 || !process.argv[matches[0] + 1]) throw new Error(`Exactly one ${name} value is required`);
  return process.argv[matches[0] + 1];
};
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = async path => sha(await readFile(path));
try {
  const pair = option('--pair'), requested = option('--run-root'), interpreter = option('--python');
  if (!Object.hasOwn(pairs, pair) || !isAbsolute(requested) || !isAbsolute(interpreter))
    throw new Error('Use a supported pair and absolute run-root/python paths');
  const runRoot = resolve(requested), tempRoot = resolve(root, 'working/tmp');
  const inside = (candidate, base) => {
    const a = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
    const b = process.platform === 'win32' ? base.toLowerCase() : base;
    return a.startsWith(`${b}\\`) || a.startsWith(`${b}/`);
  };
  if (!inside(runRoot, tempRoot)) throw new Error('Comparison run root must be under working/tmp');
  const [left, right] = pairs[pair];
  for (const file of [left, right, checker, interpreter, supervisor])
    if (!(await stat(file)).isFile()) throw new Error(`Not a regular file: ${file}`);
  await mkdir(runRoot, { recursive: true });
  if (!inside(await realpath(runRoot), await realpath(tempRoot))) throw new Error('Run root resolves outside working/tmp');
  if ((await readdir(runRoot)).length) throw new Error('Use a new empty comparison run root');
  const [leftHash, rightHash, checkerHash, pythonHash] = await Promise.all([left, right, checker, interpreter].map(digest));
  const identity = sha(JSON.stringify({ schema: 'lifeline-checkpoint-comparison-job-v1', pair,
    left_sha256: leftHash, right_sha256: rightHash, checker_sha256: checkerHash, python_sha256: pythonHash }));
  const job = { schema: 'lifeline-supervised-job-v1', run_root: runRoot, cwd: root,
    command: [resolve(interpreter), checker, '--pair', pair, '--run-root', runRoot,
      '--left', left, '--right', right, '--left-sha256', leftHash, '--right-sha256', rightHash,
      '--checker-sha256', checkerHash, '--python-sha256', pythonHash, '--identity', identity],
    identity_files: [supervisor, self, checker, resolve(interpreter), left, right],
    max_wall_seconds: 60, worker_wall_seconds: 50, max_restarts: 0,
    max_no_progress_exits: 1, poll_ms: 250, stop_grace_seconds: 2 };
  const jobPath = resolve(runRoot, 'job.json');
  await writeFile(jobPath, `${JSON.stringify(job, null, 2)}\n`, { flag: 'wx' });
  console.log(JSON.stringify({ status: 'JOB_CREATED_NOT_RUN', pair, jobPath, supervisor,
    left_sha256: leftHash, right_sha256: rightHash, checker_sha256: checkerHash, identity,
    max_wall_seconds: job.max_wall_seconds, worker_wall_seconds: job.worker_wall_seconds }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 78;
}
