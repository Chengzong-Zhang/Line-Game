import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFile, readFile, open, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { GameEngine, PLAYER_ORDER, getBoardPositions } from '../../web/web前端/GameEngine.js';
import { serializeEngineState, captureWorkerRequest, isWorkerResultForRequest } from '../../web/web前端/AIStateProtocol.js';
import { defensiveTrainingLabel } from '../../web/web前端/DefensiveTrainingTeacher.js';
import { GameEngine as TeacherGameEngine } from '../../web/web前端/GameEngine.js?v=20261029-unified-r1';

function hash(value) {
  const contents = typeof value === 'string' ? value : JSON.stringify(value);
  return createHash('sha256').update(contents).digest('hex');
}

function createGame(playerCount, gridSize = 5, spread = false) {
  const positions = getBoardPositions(gridSize, playerCount, 'hexagon');
  const initialPositions = playerCount > 6
    ? Object.fromEntries(PLAYER_ORDER.slice(0, playerCount).map((player, index) => {
      const positionIndex = spread ? Math.floor(index * positions.length / playerCount) : index * 3;
      return [player, positions[positionIndex]];
    }))
    : undefined;
  return new GameEngine({
    gridSize,
    playerCount,
    rulesVersion: 'territory-v3',
    ...(initialPositions ? { initialPositions } : {}),
    deferTerritoryUpdates: true,
  });
}

function playPrefix(engine, moveCount) {
  const played = [];
  for (let index = 0; index < moveCount && !engine.gameOver; index++) {
    const legalMoves = engine.getLegalMoves();
    if (!legalMoves.length) {
      if (!engine.skipTurn().success) break;
      played.push(null);
      continue;
    }
    const point = legalMoves[(index * 7 + 3) % legalMoves.length].point;
    if (!engine.playMove(point).success) throw Error('prefix transition failed');
    played.push(point);
  }
  return played;
}

if (!isMainThread) {
  try {
    const started = performance.now();
    const engine = createGame(workerData.count, 5, !!workerData.spread);
    engine._isReplayingBatch = true;
    let played = [];
    if (workerData.fixture) {
      for (const point of [[2, 0], [3, 1], [0, 1], [0, 4]]) {
        if (!engine.playMove(point).success) throw Error('fixture invalid');
        played.push(point);
      }
    } else if (workerData.stage === 'mid') {
      played = playPrefix(engine, Math.max(4, workerData.count * 2));
    }
    const state = serializeEngineState(engine);
    const inputHash = hash(state);
    const legalRoots = engine.getLegalMoves().length + 1;
    const surviving = engine.activePlayers.filter(player => !engine.resignedPlayers.has(player));
    const actionable = engine.activePlayers.filter(player =>
      !engine.resignedPlayers.has(player) && engine.getLegalMoves(player).length > 0);
    if (workerData.preflight) {
      parentPort.postMessage({
        type: 'PREFLIGHT', state, inputHash, actor: engine.currentPlayer,
        gameOver: engine.gameOver, surviving, actionable, legalRoots, played,
      });
      await new Promise(resolve => parentPort.once('message', resolve));
    }
    let terminalLeaves = 0;
    const originalUpdateTerritories = TeacherGameEngine.prototype._updateTerritories;
    if (workerData.instrument) {
      TeacherGameEngine.prototype._updateTerritories = function (...args) {
        if (this.gameOver) terminalLeaves++;
        return originalUpdateTerritories.apply(this, args);
      };
    }
    const teacherStarted = performance.now();
    const result = defensiveTrainingLabel(engine, { timeMs: 500, maxNodes: 10000 });
    const teacherEnded = performance.now();
    if (workerData.instrument) {
      TeacherGameEngine.prototype._updateTerritories = originalUpdateTerritories;
    }
    parentPort.postMessage({
      count: workerData.count, stage: workerData.stage, fixture: !!workerData.fixture,
      inputHash, source: 'deterministic legal prefix from new GameEngine', played,
      actor: engine.currentPlayer, surviving, actionable, legalRoots, gameOver: engine.gameOver,
      instrumented: !!workerData.instrument,
      terminalLeafEvaluations: workerData.instrument ? terminalLeaves : null,
      status: result.status, teacher: result.search,
      externalTeacherMs: teacherEnded - teacherStarted, preparationMs: teacherStarted - started,
      sourceUnchanged: hash(serializeEngineState(engine)) === inputHash,
      wallMs: performance.now() - started,
    });
  } catch (error) {
    parentPort.postMessage({ ...workerData, status: 'ERROR', error: String(error.stack) });
  }
} else {
  await mkdir(new URL('../tmp/ai-reliability-20261117/measurements/', import.meta.url), { recursive: true });
  const started = performance.now();
  const cpuStart = process.cpuUsage();
  const memoryStart = process.memoryUsage();
  const rows = [];
  const workers = [];
  let globalAbort = false;
  const elapsed = () => performance.now() - started;
  const cpuMs = () => {
    const usage = process.cpuUsage(cpuStart);
    return (usage.user + usage.system) / 1000;
  };
  const canStart = () => elapsed() < 100000 && cpuMs() < 75000;

  async function measureLabel(spec) {
    if (!canStart()) {
      globalAbort = true;
      return { ...spec, status: 'NOT_RUN_GLOBAL_BUDGET' };
    }
    const worker = new Worker(new URL(import.meta.url), { workerData: spec });
    try {
      return await new Promise(resolve => {
        let done = false;
        const finish = result => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve(result);
          }
        };
        const timer = setTimeout(() => finish({ ...spec, status: 'HARD_TIMEOUT_4000MS' }), 4000);
        worker.once('message', finish);
        worker.once('error', error => finish({ ...spec, status: 'ERROR', error: String(error) }));
        worker.once('exit', code => {
          if (code !== 0) finish({ ...spec, status: 'WORKER_EXIT', code });
        });
      });
    } finally {
      await worker.terminate();
    }
  }

  async function measureActualWorker(playerCount, gridSize) {
    if (!canStart()) {
      globalAbort = true;
      return { count: playerCount, size: gridSize, status: 'NOT_RUN_GLOBAL_BUDGET' };
    }
    const engine = createGame(playerCount, gridSize);
    const state = serializeEngineState(engine);
    const beforeHash = hash(state);
    const request = captureWorkerRequest(engine, `${playerCount}-${gridSize}`);
    const adapter = `
      const { parentPort, workerData } = require('node:worker_threads');
      globalThis.self = { postMessage: message => parentPort.postMessage(message) };
      import(workerData)
        .then(() => parentPort.on('message', data => self.onmessage({ data })))
        .catch(error => { throw error; });
    `;
    const worker = new Worker(adapter, {
      eval: true,
      workerData: new URL('../../web/web前端/AIWorker.js', import.meta.url).href,
    });
    const requestStarted = performance.now();
    const times = {};
    const reasons = [];
    try {
      return await new Promise(resolve => {
        let done = false;
        const finish = result => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve({
              count: playerCount, size: gridSize, inputHash: beforeHash, ...result,
              times, reasons, sourceUnchanged: hash(serializeEngineState(engine)) === beforeHash,
            });
          }
        };
        const timer = setTimeout(() => finish({ status: 'HARD_TIMEOUT_5000MS' }), 5000);
        worker.on('error', error => finish({ status: 'ERROR', error: String(error) }));
        worker.on('message', message => {
          if (!isWorkerResultForRequest(engine, request, message)) {
            return finish({ status: 'IDENTITY_MISMATCH' });
          }
          times[message.type] ??= performance.now() - requestStarted;
          if (message.type === 'PROGRESS') {
            reasons.push({
              reason: message.searchInfo?.fallbackReason,
              legal: Array.isArray(message.moves?.[0]?.point)
                && engine._evaluateMove(message.moves[0].point).legal,
            });
          }
          if (message.type === 'RESULT') {
            finish({
              status: 'RESULT', move: message.moves?.[0],
              searchStats: message.searchStats ?? null, tacticalInfo: message.tacticalInfo ?? null,
            });
          }
          if (message.type === 'ERROR') finish({ status: 'ERROR', error: message.message });
        });
        worker.postMessage({
          type: 'COMPUTE', requestId: request.requestId, serializedState: state,
          aiPlayer: engine.currentPlayer, strategy: 'minimax', depth: 2, topN: 1,
          timeLimitMs: 500, enableProgress: true,
        });
      });
    } finally {
      await worker.terminate();
    }
  }

  if (process.argv.includes('--r3')) {
    const output = await open(new URL('../tmp/ai-reliability-20261117/measurements/D-measurements-r3.json', import.meta.url), 'wx');
    const probeStarted = performance.now();
    const probeCpuStart = process.cpuUsage();
    async function measureProbe(spec) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { ...spec, preflight: true } });
      let first = true;
      try {
        return await new Promise(resolve => {
          let done = false;
          const finish = result => {
            if (!done) {
              done = true;
              clearTimeout(timer);
              resolve(result);
            }
          };
          const timer = setTimeout(() => finish({ status: 'HARD_TIMEOUT_4000MS' }), 4000);
          worker.on('error', error => finish({ status: 'ERROR', error: String(error) }));
          worker.on('message', async message => {
            if (message.type === 'PREFLIGHT' && first) {
              first = false;
              try {
                await output.write(JSON.stringify(message));
                await output.sync();
                await output.write(',"measurement":');
                worker.postMessage('continue');
              } catch (error) {
                finish({ status: 'PREFLIGHT_WRITE_ERROR', error: String(error) });
              }
            } else {
              finish(message);
            }
          });
          worker.on('exit', code => {
            if (code !== 0) finish({ status: 'WORKER_EXIT', code });
          });
        });
      } finally {
        await worker.terminate();
      }
    }
    try {
      await output.write('{"schema":"lifeline-ai-cost-probe-r3","rows":[{"preflight":');
      const threePlayer = await measureProbe({ count: 3, stage: 'mid', instrument: true });
      await output.write(JSON.stringify(threePlayer) + '},{"preflight":');
      const fifteenPlayer = await measureProbe({ count: 15, stage: 'mid', spread: true, instrument: true });
      const usage = process.cpuUsage(probeCpuStart);
      await output.write(JSON.stringify(fifteenPlayer) + '}],"elapsedMs":'
        + JSON.stringify(performance.now() - probeStarted) + ',"cpuMs":'
        + JSON.stringify((usage.user + usage.system) / 1000) + '}\n');
      await output.sync();
      console.log(JSON.stringify({
        a: threePlayer, b: fifteenPlayer, elapsedMs: performance.now() - probeStarted,
        cpuMs: (usage.user + usage.system) / 1000,
      }));
    } finally {
      await output.close();
    }
    process.exit(0);
  }

  const supplement = process.argv.includes('--supplement');
  if (supplement) {
    for (const count of [8, 15]) {
      for (const stage of ['early', 'mid']) {
        rows.push(await measureLabel({ count, stage, spread: true }));
      }
    }
    rows.push(await measureLabel({ count: 3, stage: 'mid', instrument: true }));
  } else {
    for (const count of [2, 3, 4, 5, 6, 8, 15]) {
      for (const stage of ['early', 'mid']) {
        rows.push(await measureLabel({ count, stage }));
      }
    }
    rows.push(await measureLabel({ count: 2, stage: 'fixture', fixture: true }));
    for (const [count, size] of [[2, 5], [3, 5], [2, 15]]) {
      workers.push(await measureActualWorker(count, size));
    }
  }
  const values = rows.filter(row => Number.isFinite(row.externalTeacherMs))
    .map(row => row.externalTeacherMs).sort((a, b) => a - b);
  const quantile = probability => values.length ? values[Math.ceil(probability * values.length) - 1] : null;
  const sources = [
    'web/web前端/GameEngine.js', 'web/web前端/DefensiveTrainingTeacher.js',
    'web/web前端/AIWorker.js', 'web/web前端/AIStateProtocol.js',
  ];
  const sourceHashes = Object.fromEntries(await Promise.all(sources.map(async path => [
    path, hash(await readFile(new URL('../../' + path, import.meta.url), 'utf8')),
  ])));
  const completeCount = rows.filter(row => row.status === 'COMPLETE_LABEL').length;
  const report = {
    schema: 'lifeline-ai-cost-bounded-20261117', node: process.version, platform: process.platform,
    cpus: os.cpus().map(cpu => cpu.model).slice(0, 1), sourceHashes,
    limits: {
      labelTimeMs: 500, maxNodes: 10000, perLabelWallMs: 4000, perWorkerWallMs: 5000,
      globalStartLimitMs: 100000, cpuStartLimitMs: 75000,
    },
    elapsedMs: elapsed(), cpuMs: cpuMs(), memoryStart, memoryEnd: process.memoryUsage(),
    globalAbort, rows, workers,
    externalTeacherMs: {
      n: values.length, median: quantile(.5), p95: quantile(.95), p99: quantile(.99),
      worst: values.at(-1) ?? null,
    },
    qualificationRate: {
      complete: completeCount, measured: values.length,
      perHourObservedWindow: completeCount / (rows.reduce((sum, row) => sum + (row.externalTeacherMs ?? 0), 0) / 3600000) || 0,
      scope: 'Small convenience sample; rate uses summed external teacher calls only, not pipeline throughput; do not extrapolate.',
    },
  };
  await writeFile(
    new URL(`../tmp/ai-reliability-20261117/measurements/D-measurements${supplement ? '-r2' : ''}.json`, import.meta.url),
    JSON.stringify(report, null, 2) + '\n',
    { flag: 'wx' },
  );
  console.log(JSON.stringify({
    elapsedMs: report.elapsedMs, cpuMs: report.cpuMs,
    counts: rows.map(row => [row.count, row.stage, row.status]),
    workers: workers.map(worker => [worker.count, worker.size, worker.status]),
    rate: report.qualificationRate, quantiles: report.externalTeacherMs,
  }));
}
