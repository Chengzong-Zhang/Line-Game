// Separate loopback-only host for the frozen Hard V2 browser experiment.
// Never changes production files, the AIWorker bytes, or any frozen algorithm.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, extname, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const SELF = fileURLToPath(import.meta.url), HERE = dirname(SELF), REPO = resolve(HERE, '../../..');
const MODEL = 'multiplayer-hard-heuristic-deadline-v2-experiment';
const HARD_MANIFEST = '8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc';
const sha = value => createHash('sha256').update(value).digest('hex');
const hashFile = async path => sha(await readFile(path));
const plain = async path => JSON.parse(await readFile(path, 'utf8'));
const unseal = raw => { const { integrity, ...body } = raw; assert.equal(integrity, sha(JSON.stringify(body))); return body; };
const seal = body => ({ ...body, integrity: sha(JSON.stringify(body)) });
const writeNew = async (path, body) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(body) + '\n', { flag: 'wx' }); };
const args = Object.fromEntries(process.argv.slice(3).reduce((all, word, i, words) => i % 2 ? all : [...all, [word.replace(/^--/, ''), words[i + 1]]], []));
const childPath = (root, name) => { const path = resolve(root, name), rel = relative(root, path); assert(rel && !rel.startsWith('..') && !isAbsolute(rel)); return path; };
const mime = path => ({ '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.f32': 'application/octet-stream' }[extname(path)] ?? 'application/octet-stream');

async function prepare() {
  assert(args.root && args.arena && args.audit, 'Expected --root, --arena, --audit');
  const root = resolve(args.root), arena = resolve(args.arena), auditPath = resolve(args.audit);
  const protocolPath = resolve(arena, 'protocol.json'), protocol = unseal(await plain(protocolPath)), audit = unseal(await plain(auditPath));
  assert.equal(protocol.schema, 'lifeline-hard-strength-protocol-v2');
  assert.equal(protocol.hardManifestSha256, HARD_MANIFEST);
  assert.equal(audit.status, 'PASS_ISOLATED_HARD_STRENGTH_NATIVE_REPLAY_V2');
  assert.equal(audit.combinedDevelopmentGate, 'PASS-HARD-FIXED-OPENING-DEVELOPMENT-GATES');
  assert.equal(audit.identity, sha(JSON.stringify(protocol))); assert.equal(audit.protocolSha256, await hashFile(protocolPath));
  const sources = [];
  for (const [name, expected] of Object.entries(protocol.frozen)) {
    const path = childPath(resolve(arena, 'frozen'), name); assert.equal(await hashFile(path), expected);
    const normalized = name.replaceAll('\\', '/');
    if (!normalized.startsWith('web/')) continue;
    const url = '/isolated/' + (normalized === 'web/web前端/MultiplayerRuntime.js'
      ? 'web/web前端/MultiplayerRuntime.oracle.js' : normalized);
    sources.push({ name: `frozen/${normalized}`, url, path, sha256: expected });
  }
  assert.equal(sources.filter(row => row.name === 'frozen/web/tools/experiments/hard-heuristic-anytime-v2.manifest.json')[0]?.sha256, HARD_MANIFEST);
  await mkdir(root, { recursive: true });
  const workerSource = resolve(REPO, 'web/web前端/AIWorker.js'), workerPath = resolve(root, 'AIWorker.original.js');
  const workerBytes = await readFile(workerSource); await writeFile(workerPath, workerBytes, { flag: 'wx' });
  const fixtureSource = resolve(REPO, 'local_artifacts/multiplayer-20261022/latency/fixtures.json'), fixturePath = resolve(root, 'fixtures.json');
  const fixtureBytes = await readFile(fixtureSource); await writeFile(fixturePath, fixtureBytes, { flag: 'wx' });
  const fixtures = JSON.parse(fixtureBytes); assert.equal(fixtures.length, 12);
  for (const fixture of fixtures) assert([3, 4, 5, 6].includes(fixture.state.playerCount) && fixture.state.gridSize === 15);
  for (const [name, url, path] of [
    ['worker-original-bytes', '/isolated/web/web前端/AIWorker.js', workerPath],
    ['runtime-shim', '/isolated/web/web前端/MultiplayerRuntime.js', resolve(HERE, 'HardV2BrowserRuntime.mjs')],
    ['browser-harness', '/hard-v2-browser.mjs', resolve(HERE, 'hard-v2-browser.mjs')],
    ['browser-page', '/', resolve(HERE, 'hard-v2-browser.html')],
    ['fixtures', '/__hard_v2/fixtures', fixturePath],
    ['server-source', '/__hard_v2/server-source', SELF],
    ['hard-native-audit', '/__hard_v2/native-audit', auditPath],
  ]) sources.push({ name, url, path, sha256: await hashFile(path) });
  assert.equal(new Set(sources.map(row => row.url)).size, sources.length);
  assert.equal(new Set(sources.map(row => row.name)).size, sources.length);
  const body = { schema: 'lifeline-hard-v2-browser-preparation-v1', status: 'PREPARED_NOT_BROWSER_TESTED', modelId: MODEL,
    arenaProtocolRef: { path: protocolPath, sha256: await hashFile(protocolPath), identity: audit.identity },
    nativeAuditRef: { path: auditPath, sha256: await hashFile(auditPath) }, hardManifestSha256: HARD_MANIFEST,
    originalWorkerRef: { path: workerSource, sha256: sha(workerBytes) }, originalFixturesRef: { path: fixtureSource, sha256: sha(fixtureBytes) },
    sources, contract: { topN: 5, residentCaseCount: 28, coldCaseCount: 12, batchSize: 24, requestTimeoutMs: 3000,
      requestBatchMs: 45000, latencyLimitMs: 1000, host: '127.0.0.1', productionSourcesChanged: false,
      unchangedWorkerBytes: true, frozenHardAlgorithmChanged: false, browserGateIsSeparateFromStrength: true } };
  await writeNew(resolve(root, 'preparation.json'), seal(body));
  console.log(JSON.stringify({ status: body.status, root, identity: sha(JSON.stringify(body)), sources: sources.length, originalWorkerSha256: sha(workerBytes) }));
}

async function serve() {
  assert(args.root, 'Expected --root');
  const root = resolve(args.root), preparationPath = resolve(root, 'preparation.json'), preparationBytes = await readFile(preparationPath);
  const preparation = unseal(JSON.parse(preparationBytes)), identity = sha(JSON.stringify(preparation));
  assert.equal(preparation.schema, 'lifeline-hard-v2-browser-preparation-v1'); assert.equal(preparation.modelId, MODEL);
  const port = Number(args.port ?? 8784); assert(Number.isInteger(port) && port >= 1024 && port <= 65535);
  const entries = new Map(preparation.sources.map(row => [row.url, row]));
  const verifiedBytes = async row => { const bytes = await readFile(row.path); assert.equal(sha(bytes), row.sha256, `Experiment source changed: ${row.name}`); return bytes; };
  assert.equal(preparation.sources.find(row => row.name === 'server-source')?.path, SELF);
  for (const row of preparation.sources) await verifiedBytes(row);
  await mkdir(resolve(root, 'reports'), { recursive: true });
  let serial = 0;
  const descriptor = { schema: 'lifeline-hard-v2-browser-source-catalogue-v1', identity, modelId: MODEL,
    hardManifestSha256: HARD_MANIFEST, originalWorkerSha256: preparation.originalWorkerRef.sha256,
    sources: preparation.sources.map(({ name, url, sha256 }) => ({ name, url, sha256 })) };
  const server = createServer(async (req, res) => {
    try {
      assert.equal(req.headers.host, `127.0.0.1:${port}`, 'Unexpected host');
      if (req.headers.origin) assert.equal(req.headers.origin, `http://127.0.0.1:${port}`, 'Unexpected origin');
      const path = decodeURIComponent(new URL(req.url, `http://127.0.0.1:${port}`).pathname);
      if (req.method === 'POST' && path === '/__hard_v2/report') {
        let body = ''; for await (const chunk of req) { body += chunk; assert(body.length <= 5e6, 'Oversized browser receipt'); }
        const receipt = JSON.parse(body); assert.equal(receipt.schema, 'lifeline-hard-v2-browser-v1');
        assert.equal(receipt.preparationIdentity, identity); assert.equal(receipt.modelId, MODEL); assert.equal(receipt.requestedTopN, 5);
        assert(['resident', 'cold'].includes(receipt.mode)); assert(Number.isInteger(receipt.batchIndex) && receipt.batchIndex >= 0);
        const path = resolve(root, 'reports', `${receipt.mode}-${receipt.batchIndex}-${Date.now()}-${serial++}.json`);
        await writeNew(path, receipt); res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end('{"saved":true}'); return;
      }
      assert.equal(req.method, 'GET', 'Unsupported method');
      assert.equal(sha(await readFile(preparationPath)), sha(preparationBytes), 'Preparation changed');
      if (path === '/__hard_v2/sources') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(descriptor)); return;
      }
      const row = entries.get(path); if (!row) { res.writeHead(404); res.end('Unknown isolated verification resource'); return; }
      const bytes = await verifiedBytes(row);
      res.writeHead(200, { 'Content-Type': mime(row.path), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(bytes);
    } catch (error) { res.writeHead(400, { 'Content-Type': 'text/plain' }); res.end(`Isolated verification request rejected: ${error.message}`); }
  });
  const stop = () => server.close(() => process.exit(0));
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
  const lifetime = Number(args['lifetime-seconds'] ?? 900); assert(lifetime > 0 && lifetime <= 1800);
  const timer = setTimeout(stop, lifetime * 1000); timer.unref();
  const marker = setInterval(async () => { try { await readFile(resolve(root, 'STOP')); stop(); } catch (error) { if (error.code !== 'ENOENT') stop(); } }, 500); marker.unref();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', done); });
  const ready = { schema: 'lifeline-hard-v2-browser-server-v1', status: 'READY', pid: process.pid, identity, port, lifetimeSeconds: lifetime,
    url: `http://127.0.0.1:${port}/`, preparationSha256: sha(preparationBytes), startedEpochMs: Date.now(), stop: resolve(root, 'STOP') };
  await writeNew(resolve(root, `server-ready-${process.pid}.json`), ready); console.log(JSON.stringify(ready));
}

(process.argv[2] === 'prepare' ? prepare() : process.argv[2] === 'serve' ? serve() : Promise.reject(new Error('Expected prepare or serve')))
  .catch(error => { console.error(error.stack); process.exitCode = 1; });
