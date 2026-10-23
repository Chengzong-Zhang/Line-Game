// Fixed synthetic process tree for the Job Object lifecycle gate. No game imports.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, openSync, fsyncSync, closeSync, renameSync, mkdirSync, realpathSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const option = key => {
  const at = process.argv.indexOf(key);
  assert(at >= 0 && process.argv[at + 1], `Missing ${key}`);
  return process.argv[at + 1];
};
const canonical = path => realpathSync(path).toLowerCase();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const run = resolve(option('--run-root')), requestPath = resolve(option('--request'));
const token = option('--launch-token');
const requestBytes = readFileSync(requestPath), request = JSON.parse(requestBytes);
assert.equal(request.schema, 'lifeline-v3-cost-job-mechanism-request-v3');
assert.equal(request.fixture, true);
assert.match(token, /^[a-f0-9]{64}$/);
assert.equal(token, request.launchToken);
assert.equal(canonical(run), canonical(request.runRoot));
assert.equal(canonical(self), canonical(request.entryPath));
assert.equal(canonical(process.execPath), canonical(request.nodePath));
assert.equal(canonical(requestPath), canonical(resolve(run, 'request.json')));
assert(['normal', 'stress', 'host-death'].includes(request.mode));
for (const [path, expected] of Object.entries(request.sourceHashes)) {
  assert.equal(hash(readFileSync(path)), expected, `Source identity changed: ${path}`);
}
assert(Object.hasOwn(request.sourceHashes, self));
const roleIndex = process.argv.indexOf('--role');
const role = roleIndex < 0 ? 'root' : process.argv[roleIndex + 1];
assert(['root', 'child', 'grandchild'].includes(role));
assert(request.mode !== 'normal' || role === 'root');
assert.equal(request.expectedMembers, request.mode === 'normal' ? 1 : 3);

const durable = (path, value) => {
  const raw = { ...value, sha256: hash(JSON.stringify(value)) };
  const temporary = `${path}.${process.pid}.tmp`;
  const fd = openSync(temporary, 'wx');
  try { writeFileSync(fd, JSON.stringify(raw) + '\n'); fsyncSync(fd); }
  finally { closeSync(fd); }
  renameSync(temporary, path);
};
mkdirSync(resolve(run, 'fixture'), { recursive: true });
durable(resolve(run, 'fixture', `${role}-ready.json`), {
  schema: 'lifeline-job-fixture-member-ready-v3', role, pid: process.pid,
  parentPid: process.ppid, launchToken: token, requestSha256: hash(requestBytes),
  mode: request.mode, entrySha256: hash(readFileSync(self)), createdEpochMs: Date.now(),
});
if (role === 'root') {
  mkdirSync(resolve(run, 'fixture', 'steps'), { recursive: true });
  let previous = null;
  for (let sequence = 1; sequence <= (request.mode === 'normal' ? 3 : 1); sequence++) {
    const step = { schema: 'lifeline-job-fixture-step-v3', sequence, previous,
      launchToken: token, requestSha256: hash(requestBytes), syntheticOnly: true };
    const path = resolve(run, 'fixture', 'steps', `${sequence}.json`);
    durable(path, step); previous = hash(readFileSync(path));
    durable(resolve(run, 'fixture', 'checkpoint.json'), {
      schema: 'lifeline-job-fixture-checkpoint-v3', sequence, latestStepSha256: previous,
      launchToken: token, syntheticOnly: true,
    });
  }
}
if (request.mode !== 'normal') {
  if (role !== 'grandchild') {
    const child = spawn(process.execPath, [self, '--request', requestPath, '--run-root', run,
      '--launch-token', token, '--role', role === 'root' ? 'child' : 'grandchild'], {
      cwd: dirname(self), windowsHide: true, detached: true, stdio: 'ignore',
    });
    child.on('error', error => { throw error; });
    child.unref();
  }
  // A synchronous stall cannot service JavaScript timers or cooperate with STOP.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
}
