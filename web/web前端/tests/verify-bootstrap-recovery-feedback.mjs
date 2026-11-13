import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = (await fs.readFile(new URL('../main.js', import.meta.url), 'utf8'))
  .replaceAll('import.meta.url', '"http://localhost/main.js"').replace('void bootstrap();', '');
const timers = new Map(), scripts = [];
let timerId = 0;
const context = vm.createContext({
  URL,
  console,
  setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id; },
  clearTimeout(id) { timers.delete(id); },
  document: {
    createElement() { return { remove() { this.removed = true; } }; },
    head: { appendChild(script) {
      scripts.push(script);
      if (scripts.length === 2) queueMicrotask(() => {
        context.Vue = { createApp() {} };
        script.onload();
      });
    } },
  },
});
vm.runInContext(source, context);
const loading = vm.runInContext('ensureVueRuntime()', context);
assert.equal(scripts.length, 1);
assert.equal(timers.size, 1, 'A stalled CDN must have a deadline so the fallback can run');
const lateLoad = scripts[0].onload;
const expire = timers.values().next().value;
expire();
await loading;
assert.equal(scripts.length, 2, 'A stalled first CDN must fall back to a working CDN');
assert.equal(scripts[0].removed, true);
assert.equal(timers.size, 0);
lateLoad();
assert.equal(scripts.length, 2, 'Late completion must not create another bootstrap attempt');
context.Vue = undefined;
context.document.head.appendChild = () => { throw new Error('Script insertion refused'); };
await assert.rejects(vm.runInContext('ensureVueRuntime()', context), /Script insertion refused/);
assert.equal(timers.size, 0, 'Synchronous insertion failures must release their timers');
console.log('PASS stalled CDN fallback, timer cleanup and late response isolation');
