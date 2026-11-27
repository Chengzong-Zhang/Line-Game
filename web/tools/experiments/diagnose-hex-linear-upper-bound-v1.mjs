// Potential only: native complete scores versus a conservative pre-probe bound.
// No search implementation, native rule, candidate set or policy is changed.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURE = 'local_artifacts/multiplayer-20261022/latency/fixtures.json';
const FIXTURE_SHA = '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e';
const POLICY = 'web/web前端/assets/research-ai/hex-player-policy-v1.json';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const S = 1n << 256n, U_DEN = 1n << 53n;
const bits = new DataView(new ArrayBuffer(8));
function ratio(x) {
  assert(Number.isFinite(x)); if (x === 0) return [0n, 1n];
  bits.setFloat64(0, x, false); const b = bits.getBigUint64(0, false);
  const sign = b >> 63n ? -1n : 1n, exponent = Number((b >> 52n) & 2047n);
  const mantissa = (b & ((1n << 52n) - 1n)) + (exponent ? 1n << 52n : 0n);
  const power = (exponent ? exponent - 1023 : -1022) - 52;
  return power >= 0 ? [sign * (mantissa << BigInt(power)), 1n] : [sign * mantissa, 1n << BigInt(-power)];
}
function scaled(x) { const [a, b] = ratio(x); assert.equal(S % b, 0n); return a * (S / b); }
function nextUp(x) {
  if (x === 0) return Number.MIN_VALUE;
  bits.setFloat64(0, x, false); let b = bits.getBigUint64(0, false);
  b += x > 0 ? 1n : -1n; bits.setBigUint64(0, b, false); return bits.getFloat64(0, false);
}
function upperDouble(a, b) {
  let value = Number(a) / Number(b); assert(Number.isFinite(value));
  while (true) { const [p, q] = ratio(value); if (p * b >= a * q) return value; value = nextUp(value); }
}
async function sources() {
  const pending = ['web/web前端/MultiplayerSearch.js', 'web/web前端/AIEngine.js', 'web/web前端/AIStateProtocol.js',
    'web/tools/experiments/diagnose-hex-linear-upper-bound-v1.mjs'], result = {};
  const pattern = /(?:\bfrom\s*|\bimport\s*\()\s*['"](\.[^'"]+)['"]/g;
  while (pending.length) {
    const name = resolve(ROOT, pending.pop()); if (result[name]) continue;
    const bytes = await readFile(name); result[name] = sha(bytes);
    for (const match of bytes.toString('utf8').matchAll(pattern)) {
      const path = resolve(dirname(name), match[1].split('?')[0]);
      if (/\.(?:mjs|js)$/.test(path)) pending.push(path);
    }
  }
  return result;
}
function upper(engine, actor, point, before, policy) {
  const w = policy.weights.map(scaled), N = engine.validPositions.length, n = before[actor].nodes, C0 = before[actor].coverage;
  const previous = engine._getState(point), physical = engine.activePlayers.filter(p => p !== actor);
  const living = physical.filter(p => !engine.resignedPlayers.has(p));
  const target = physical.find(p => previous === engine._getPlayerStates(p).line) ?? null;
  const lows = Object.fromEntries(physical.map(p => {
    const rootPresent = Number(engine._getState(engine.initialPositions[p]) === engine._getPlayerStates(p).node);
    return [p, p === target ? { nodes: rootPresent, coverage: rootPresent } : before[p]];
  }));
  const Mn = Math.max(0, ...living.map(p => lows[p].nodes)), Mc = Math.max(0, ...living.map(p => lows[p].coverage));
  const dn = living.reduce((sum, p) => sum + before[p].nodes - lows[p].nodes, 0);
  const dc = living.reduce((sum, p) => sum + before[p].coverage - lows[p].coverage, 0);
  const R = target === null ? before[actor].reach : N - physical.reduce((sum, p) => sum + lows[p].coverage, 0);
  const r = engine.gridSize - 1, home = engine.initialPositions[actor];
  const distance = (x, y) => Math.max(Math.abs(x), Math.abs(y), Math.abs(x + y));
  const cheap = [Number(living.includes(target)), Number(previous === engine._getPlayerStates(actor).line),
    distance(point[0] - home[0], point[1] - home[1]) / (2 * r), 1 - distance(point[0] - r, point[1] - r) / r];
  const AC = w[1] + w[4] + w[9], AR = w[2] + w[5], AF = w[14] + w[15];
  assert(AC > AF && AR >= 0n && AF >= 0n && R >= n + 1);
  const metric = (w[0] + w[3]) * BigInt(n + 1) + w[8] - w[3] * BigInt(Mn) - w[9] * BigInt(C0)
    + w[6] * BigInt(dn) + w[7] * BigInt(dc) - (w[4] + w[5]) * BigInt(Mc) + (AC + AR) * BigInt(R);
  const geo = cheap.reduce((sum, value, i) => sum + w[i + 10] * scaled(value), 0n);
  const a = metric * S + geo * BigInt(N), b = BigInt(N) * S * S;
  // All normalized features have absolute value <= 1. Binary64 feature
  // division + 16 multiplications + 16 sequential additions use fewer than
  // 64 rounding stages. gamma_64 * sum(abs(weights)) safely covers their
  // total forward error; temperature is exactly 1. This is a derived IEEE
  // bound, not an empirical tolerance. Bound arithmetic below is exact BigInt.
  const errorA = 64n * w.reduce((sum, value) => sum + (value < 0n ? -value : value), 0n);
  const errorB = S * (U_DEN - 64n);
  return { value: upperDouble(a * errorB + errorA * b, b * errorB), physicalAttack: target !== null,
    target, Rcap: R, Ccap: R, cheap, arithmetic: 'exact-dyadic-rational-plus-gamma64-outward-binary64' };
}
async function runWorker() {
  const [{ GameEngine }, { restoreState }, { serializeEngineState, deserializeEngineEdges }, search] = await Promise.all([
    import('../../web前端/GameEngine.js'), import('../../web前端/AIEngine.js'), import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/MultiplayerSearch.js')]);
  const { fixtures, policy } = workerData;
  assert.equal(policy.temperature, 1); assert.equal(policy.weights.length, 16);
  assert(policy.weights.every((w, i) => Number.isFinite(w) && (i === 11 ? w < 0 : w >= 0)));
  for (const row of fixtures) {
    const started = performance.now(), state = row.state;
    const source = new GameEngine({ ...state, deferTerritoryUpdates: true });
    restoreState(source, { ...state, grid: new Map(state.gridEntries), edges: deserializeEngineEdges(state, source.activePlayers),
      historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers ?? []), cachedTerritories: source.cachedTerritories });
    source._isReplayingBatch = true;
    const engine = search.isolatedSearchEngine(source), beforeState = JSON.stringify(serializeEngineState(engine));
    assert.equal(engine.boardShape, 'hexagon'); assert.equal(engine.gridSize, 15); assert.equal(engine.turnCount, 128);
    const actor = engine.currentPlayer, before = search.multiplayerMetrics(engine), potential = search.potentialMoves(engine, actor);
    const boundStart = performance.now(), bounds = new Map(potential.map(point => [point.join(','), upper(engine, actor, point, before, policy)]));
    const boundMs = performance.now() - boundStart, truth = [], diagnostics = {}, nativeStart = performance.now();
    search.visitPolicyCandidates(engine, actor, candidate => {
      const score = candidate.features.reduce((sum, value, i) => sum + value * policy.weights[i], 0) / policy.temperature;
      const bound = bounds.get(candidate.point.join(',')); assert(bound);
      assert(candidate.features.every(value => Math.abs(value) <= 1));
      assert.deepEqual(candidate.features.slice(10, 14), bound.cheap);
      assert(bound.value >= score, 'Conservative upper bound below native score');
      truth.push({ point: candidate.point, features: candidate.features, score, bound });
    }, { before, diagnostics });
    const nativeMs = performance.now() - nativeStart;
    assert.equal(JSON.stringify(serializeEngineState(engine)), beforeState, 'Native enumeration changed rule state');
    assert(truth.length > 0 && truth.length === diagnostics.legalCandidates);
    const best = [...truth].sort((a, b) => b.score - a.score || a.point[1] - b.point[1] || a.point[0] - b.point[0])[0];
    const group = attack => {
      const items = truth.filter(item => item.bound.physicalAttack === attack);
      return { legalCandidates: items.length, ideallyPrunableStrict: items.filter(item => item.bound.value < best.score).length,
        boundTiesExcluded: items.filter(item => item.bound.value === best.score).length,
        minimumBoundMinusBest: items.length ? Math.min(...items.map(item => item.bound.value - best.score)) : null,
        minimumSlackAgainstOwnNativeScore: items.length ? Math.min(...items.map(item => item.bound.value - item.score)) : null };
    };
    parentPort.postMessage({ kind: 'ROW', row: { players: engine.playerCount, gridSize: 15, turnCount: 128,
      fixtureStateSha256: sha(JSON.stringify(state)), potentialCandidates: potential.length, legalCandidates: truth.length,
      best: { point: best.point, score: best.score }, attack: group(true), nonAttack: group(false), diagnostics,
      everyBoundAtLeastNativeScore: true, nativeEnumerationMs: nativeMs, boundDiagnosticMs: boundMs,
      elapsedMs: performance.now() - started, truth } });
  }
  parentPort.postMessage({ kind: 'DONE' });
}

if (!isMainThread) {
  try { await runWorker(); } catch (error) { parentPort.postMessage({ kind: 'FAIL', error: { message: error.message, stack: error.stack } }); }
} else {
  const started = performance.now(), deadline = started + 30000;
  const option = name => { const i = process.argv.indexOf(name); assert(i >= 0 && process.argv[i + 1]); return resolve(process.argv[i + 1]); };
  const output = option('--output'), rawDir = option('--raw-dir'); assert(!existsSync(output) && !existsSync(rawDir));
  await mkdir(rawDir, { recursive: true });
  const sourceHashes = await sources(), fixtureBytes = await readFile(resolve(ROOT, FIXTURE)), policyBytes = await readFile(resolve(ROOT, POLICY));
  assert.equal(sha(fixtureBytes), FIXTURE_SHA);
  const fixtures = JSON.parse(fixtureBytes).filter(row => row.state.turnCount === 128 && [4, 5, 6].includes(row.state.playerCount));
  assert.deepEqual(fixtures.map(row => row.state.playerCount).sort(), [4, 5, 6]);
  const report = { schema: 'lifeline-hex-linear-upper-bound-potential-v1', status: 'RUNNING', sourceHashes,
    fixtureRef: { path: FIXTURE, sha256: sha(fixtureBytes) }, policyRef: { path: POLICY, sha256: sha(policyBytes) },
    command: process.argv, maximumWallMs: 30000, rows: [], teacherQualified: false, strengthVerified: false,
    productionPromoted: false, candidateOnly: true,
    limits: ['Oracle best is already known: prunable counts are an optimistic potential ceiling, not speed evidence.',
      'Three frozen deployed-scope hex late positions only; ties never count toward benefit.',
      'No root removal, search variant, runtime edit, new training or gameplay evaluation.',
      'Only the cheapest joint bound; no graph-cut or optimistic-reach simulation was added.'] };
  const worker = new Worker(new URL(import.meta.url), { workerData: { fixtures, policy: JSON.parse(policyBytes) } });
  let writes = Promise.resolve();
  await new Promise(done => {
    let settled = false;
    const finish = async (status, error) => { if (settled) return; settled = true; clearTimeout(timer);
      report.status = status; if (error) report.error = error; await worker.terminate(); report.workerTerminated = true; done(); };
    const timer = setTimeout(() => finish('TIMEOUT_POTENTIAL_DIAGNOSTIC'), Math.max(1, deadline - performance.now() - 2000));
    worker.on('message', message => {
      if (message.kind === 'ROW') {
        const { truth, ...row } = message.row, path = resolve(rawDir, `p${row.players}-s15-t128-native-truth.json`);
        const bytes = JSON.stringify(truth) + '\n'; row.nativeTruthRef = { path, sha256: sha(bytes) };
        report.rows.push(row); writes = writes.then(() => writeFile(path, bytes, { flag: 'wx' }));
      } else if (message.kind === 'DONE') finish('PASS_FIXED_POOL_SAFE_BOUND_POTENTIAL');
      else if (message.kind === 'FAIL') finish('FAIL_POTENTIAL_DIAGNOSTIC', message.error);
    });
    worker.on('error', error => finish('FAIL_POTENTIAL_DIAGNOSTIC', { message: error.message }));
    worker.on('exit', code => { if (!settled) finish('EARLY_EXIT_POTENTIAL_DIAGNOSTIC', { code }); });
  });
  await writes;
  report.sourcesUnchanged = JSON.stringify(await sources()) === JSON.stringify(sourceHashes)
    && sha(await readFile(resolve(ROOT, FIXTURE))) === sha(fixtureBytes) && sha(await readFile(resolve(ROOT, POLICY))) === sha(policyBytes);
  report.elapsedMs = performance.now() - started;
  if (!report.sourcesUnchanged || report.elapsedMs >= 30000) report.status = 'FAIL_SOURCE_OR_OUTER_BOUNDARY';
  report.summary = { rows: report.rows.length, legalCandidates: report.rows.reduce((s, r) => s + r.legalCandidates, 0),
    attack: report.rows.reduce((s, r) => s + r.attack.legalCandidates, 0),
    attackIdeallyPrunableStrict: report.rows.reduce((s, r) => s + r.attack.ideallyPrunableStrict, 0),
    nonAttack: report.rows.reduce((s, r) => s + r.nonAttack.legalCandidates, 0),
    nonAttackIdeallyPrunableStrict: report.rows.reduce((s, r) => s + r.nonAttack.ideallyPrunableStrict, 0) };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, elapsedMs: report.elapsedMs, summary: report.summary }));
  if (report.status !== 'PASS_FIXED_POOL_SAFE_BOUND_POTENTIAL' || report.rows.length !== 3) process.exitCode = 1;
}
