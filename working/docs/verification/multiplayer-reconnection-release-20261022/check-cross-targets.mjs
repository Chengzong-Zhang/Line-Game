import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const [frontend, miniCandidate, output] = process.argv.slice(2).map(p => resolve(p));
const { GameEngine } = await import(pathToFileURL(resolve(frontend, 'GameEngine.js')));
const { canonicalize, serializeRuleState } = await import(pathToFileURL(resolve(frontend, 'ReplayCodec.js')));
const worker = await readFile(resolve(miniCandidate, 'project/dist/workers/index.js'));
let receive, answer;
const plain = value => JSON.parse(JSON.stringify(value));
const context = vm.createContext({ worker: { onMessage: f => { receive = f; }, postMessage: value => { answer = plain(value); } } });
vm.runInContext(worker.toString('utf8'), context, { timeout: 10000 });
const settings = { gridSize: 5, playerCount: 4, boardShape: 'hexagon', startPlayer: 'BLACK',
  rulesVersion: 'territory-v2', initialPositions: { BLACK: [2,4], WHITE: [4,0], PURPLE: [8,2], GREEN: [6,6] } };
const points = [[6,4], null, null, null, [2,8], [4,4], [4,2], [4,6]];
const actions = [], engine = new GameEngine(settings), serverProbes = [];
for (const point of points) {
  const action = point ? { type: 'move', point } : { type: 'skip' };
  const before = [...actions];
  assert.equal((point ? engine.playMove(point) : engine.skipTurn()).success, true);
  actions.push(action);
  receive({ id: actions.length, kind: 'STATE', payload: { settings, actions }, context: { epoch: 1 } });
  assert.equal(answer?.ok, true, answer?.error);
  assert.deepEqual(answer.result.ruleState, plain(serializeRuleState(engine)));
  const stateHash = 'sha256:' + createHash('sha256').update(canonicalize(serializeRuleState(engine))).digest('hex');
  assert.equal(answer.result.stateHash, stateHash);
  if (actions.length >= 7) {
    assert.equal(engine.getStateAt([4,4]), 2);
    assert.equal(engine.getStateAt([6,4]), 1);
    assert.ok(engine.edges.BLACK.has('2,4|6,4'));
    serverProbes.push({ payload: { settings, actions: before, action }, expectedStateHash: stateHash });
  }
}
const report = { status: 'PASS_WEB_MINIGAME_COMPILED_WORKER_RECONNECTION_PARITY', positions: actions.length,
  engineSha256: createHash('sha256').update(await readFile(resolve(frontend, 'GameEngine.js'))).digest('hex'),
  workerSha256: createHash('sha256').update(worker).digest('hex'), serverProbes,
  boundary: 'Node execution of frozen candidates; no physical-device claim' };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, positions: report.positions }));
