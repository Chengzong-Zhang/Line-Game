// Short, frozen browser compatibility smoke. Not a strength or latency trial.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const SELF = fileURLToPath(import.meta.url), REPO = resolve(dirname(SELF), '../..');
const FRONTEND = resolve(REPO, 'web/web前端');
const [mode, rootArg, buildOrPort] = process.argv.slice(2);
assert(rootArg, 'Fresh run directory required');
const root = resolve(rootArg), sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = async path => sha(await readFile(path));
const writeNew = async (path, content) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, { flag: 'wx' });
};
const unseal = object => {
  const { integrity, ...body } = object;
  assert.equal(integrity, sha(JSON.stringify(body))); return body;
};
if (mode === 'prepare') {
  assert(buildOrPort, 'Build receipt directory required');
  const buildPath = resolve(buildOrPort, 'build-receipt.json');
  const build = unseal(JSON.parse(await readFile(buildPath)));
  assert.equal(build.status, 'BUILT_NOT_VERIFIED');
  const dependencies = [build.output, build.manifestFile, build.config, build.builder, ...build.inputs, ...build.evidence];
  const check = async () => { for (const row of dependencies) assert.equal(await hash(row.path), row.sha256, row.path); };
  await check();
  await mkdir(root);
  const names = (await readdir(FRONTEND, { withFileTypes: true }))
    .filter(row => row.isFile() && /\.(?:js|mjs)$/.test(row.name)).map(row => row.name);
  names.push('tests/multiplayer-hard-rules-v3-smoke.html', 'tests/multiplayer-hard-rules-v3-smoke.mjs',
    ...build.evidence.filter(row => row.name.startsWith('assets/')).map(row => row.name));
  const sources = [];
  for (const name of [...new Set(names)].sort()) {
    const originalPath = resolve(FRONTEND, name), bytes = await readFile(originalPath);
    const path = resolve(root, 'served', name);
    await writeNew(path, bytes);
    sources.push({ url: '/' + name, path, originalPath, sha256: sha(bytes) });
  }
  await check();
  for (const row of sources) assert.equal(await hash(row.originalPath), row.sha256, 'Source changed while freezing');
  const body = { schema: 'lifeline-hard-rules-browser-preparation-v1', status: 'PREPARED_NOT_VERIFIED',
    bundleSha256: build.output.sha256, buildReceipt: { path: buildPath, sha256: await hash(buildPath) },
    hostSha256: await hash(SELF), sources, maximumLifetimeMs: 180000,
    limits: ['Small-board browser compatibility only. No strength or universal one-second guarantee.'] };
  await writeNew(resolve(root, 'preparation.json'), JSON.stringify({ ...body, integrity: sha(JSON.stringify(body)) }, null, 2) + '\n');
  console.log(JSON.stringify({ status: body.status, sources: sources.length, bundleSha256: body.bundleSha256 }));
} else if (mode === 'serve') {
  const startedEpochMs = Date.now(), deadlineEpochMs = startedEpochMs + 180000;
  const prepBytes = await readFile(resolve(root, 'preparation.json')), prep = unseal(JSON.parse(prepBytes));
  assert.equal(prep.schema, 'lifeline-hard-rules-browser-preparation-v1');
  assert.equal(prep.hostSha256, await hash(SELF));
  const identity = sha(JSON.stringify(prep)), port = Number(buildOrPort ?? 8786);
  assert(Number.isInteger(port) && port >= 1024 && port <= 65535);
  await writeNew(resolve(root, 'server-lock.json'), JSON.stringify({ pid: process.pid, startedEpochMs, deadlineEpochMs }));
  const entries = new Map(prep.sources.map(row => [row.url, row]));
  assert.equal(entries.size, prep.sources.length);
  const verified = async row => { const bytes = await readFile(row.path); assert.equal(sha(bytes), row.sha256); return bytes; };
  for (const row of prep.sources) await verified(row);
  let stopping = false, marker, timer;
  const stop = async reason => {
    if (stopping) return; stopping = true; clearInterval(marker); clearTimeout(timer);
    server.close(); server.closeAllConnections();
    await writeNew(resolve(root, 'server-stopped.json'), JSON.stringify({ reason, pid: process.pid, startedEpochMs,
      deadlineEpochMs, stoppedEpochMs: Date.now() }, null, 2) + '\n');
  };
  const server = createServer(async (req, res) => {
    try {
      assert(Date.now() < deadlineEpochMs, 'Original server deadline reached');
      assert.equal(req.headers.host, `127.0.0.1:${port}`);
      if (req.headers.origin) assert.equal(req.headers.origin, `http://127.0.0.1:${port}`);
      const url = decodeURIComponent(new URL(req.url, `http://127.0.0.1:${port}`).pathname);
      if (req.method === 'POST' && url === '/__hard_rules/report') {
        let body = ''; for await (const chunk of req) { body += chunk; assert(body.length <= 2e6); }
        const report = JSON.parse(body);
        assert.equal(report.schema, 'lifeline-hard-rules-browser-v1');
        assert.equal(report.preparationIdentity, identity); assert.equal(report.bundleSha256, prep.bundleSha256);
        await writeNew(resolve(root, 'browser-report.json'), JSON.stringify(report, null, 2) + '\n');
        res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"saved":true}'); return;
      }
      assert.equal(req.method, 'GET');
      if (url === '/__hard_rules/catalogue') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ identity, bundleSha256: prep.bundleSha256 })); return;
      }
      const row = entries.get(url);
      if (!row) { res.writeHead(404); res.end('Outside frozen smoke scope'); return; }
      const bytes = await verified(row);
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' }[extname(row.path)] ?? 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(bytes);
    } catch (error) { res.writeHead(400); res.end('Smoke request rejected: ' + error.message); }
  });
  process.once('SIGINT', () => void stop('SIGINT')); process.once('SIGTERM', () => void stop('SIGTERM'));
  timer = setTimeout(() => void stop('absolute-deadline'), Math.max(1, deadlineEpochMs - Date.now()));
  marker = setInterval(async () => { try { await readFile(resolve(root, 'STOP')); await stop('STOP'); }
    catch (error) { if (error.code !== 'ENOENT') await stop('marker-error'); } }, 500);
  await new Promise((done, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', done); });
  const ready = { status: 'READY', pid: process.pid, identity, port, startedEpochMs, deadlineEpochMs,
    url: `http://127.0.0.1:${port}/tests/multiplayer-hard-rules-v3-smoke.html` };
  await writeNew(resolve(root, 'server-ready.json'), JSON.stringify(ready, null, 2) + '\n');
  console.log(JSON.stringify(ready));
} else throw new Error('Expected prepare or serve');
