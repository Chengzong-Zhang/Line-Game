// Single-writer lock for an append-only result file. A stale lock (dead PID) is taken over;
// a live owner makes the new process exit instead of writing concurrently.
import { openSync, writeSync, closeSync, readFileSync, unlinkSync, existsSync } from 'node:fs';

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

export function acquireLock(file) {
  const lock = `${file}.lock`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const fd = openSync(lock, 'wx');
      writeSync(fd, String(process.pid)); closeSync(fd);
      const release = () => { try { if (readFileSync(lock, 'utf8') === String(process.pid)) unlinkSync(lock); } catch { /* gone */ } };
      process.on('exit', release);
      return release;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let owner = NaN;
      try { owner = Number(readFileSync(lock, 'utf8')); } catch { continue; }
      if (Number.isInteger(owner) && owner > 0 && owner !== process.pid && alive(owner)) {
        throw Object.assign(new Error(`Live writer ${owner} holds ${lock}`), { code: 'AZ_LOCKED' });
      }
      try { unlinkSync(lock); } catch { /* raced */ }
    }
  }
  throw new Error(`Could not acquire ${lock}`);
}

/** Wait (polling) while a live previous writer still owns the file, then take the lock. */
export async function acquireLockWait(file, { deadlineEpochMs = Infinity, pollMs = 5000 } = {}) {
  for (;;) {
    try { return acquireLock(file); }
    catch (e) {
      if (e.code !== 'AZ_LOCKED' || Date.now() + pollMs >= deadlineEpochMs) throw e;
      await new Promise(done => setTimeout(done, pollMs));
    }
  }
}
