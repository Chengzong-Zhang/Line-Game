// App-bridge verification: exact accepted source derivation plus native rule
// transitions on ordinary and generic contexts, without model/search execution.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { isolatedSearchEngine } from '../MultiplayerSearch.js';

const output = process.argv[2];
assert(output, 'Pass a new verification report path');
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = name => readFile(resolve(repo, name));
const acceptedGeometry = await read('web/tools/experiments/NativeEdgeGeometryV1.mjs');
const acceptedSearch = await read('web/tools/experiments/MultiplayerEdgeGeometrySearch.generated.mjs');
assert.equal(sha(acceptedGeometry), 'ee1d98a1046ee1a5165a0db03db79bda91d4f810a58843fcd8403e51d0ceaccf');
assert.equal(sha(acceptedSearch), 'b6fcc70b462a56ce48b60284abedf36dabf400a88fa27115e5c702f25e2483d3');
const geometry = await read('web/web前端/MultiplayerNativeGeometry.js');
const search = await read('web/web前端/MultiplayerSearch.js');
assert.equal(geometry.toString(), acceptedGeometry.toString().replace("from '../../web前端/GameEngine.js'", "from './GameEngine.js'"));
assert.equal(search.toString(), acceptedSearch.toString()
  .replace('from "./NativeEdgeGeometryV1.mjs"', 'from "./MultiplayerNativeGeometry.js"')
  .replaceAll('from "../../web前端/', 'from "./'));

const sources = Object.fromEntries(await Promise.all([
  'GameEngine.js', 'AIEngine.js', 'AIStateProtocol.js', 'MultiplayerSearch.js',
  'MultiplayerNativeGeometry.js', 'LocalAIWorkerFactory.js',
].map(async name => [name, sha(await read('web/web前端/' + name))])));
const canonicalMoves = moves => moves.map(({ point, state, isAttack }) => ({ point, state, isAttack }))
  .sort((a, b) => a.point[1] - b.point[1] || a.point[0] - b.point[0]);
const started = performance.now(), cases = [];
for (const playerCount of [2, 3, 4, 5, 6]) for (const boardShape of ['triangle', 'hexagon']) for (const gridSize of [5, 9, 15]) {
  assert(performance.now() - started < 50000, 'Bounded app semantic check expired');
  const settings = { playerCount, boardShape, gridSize, rulesVersion: 'territory-v2', deferTerritoryUpdates: true };
  // isolatedSearchEngine carries an explicit opening. Give the native control
  // the same opening metadata instead of comparing implicit vs explicit saves.
  const opening = new GameEngine(settings);
  const native = new GameEngine({ ...settings, initialPositions: opening.initialPositions });
  native._isReplayingBatch = true;
  const candidate = isolatedSearchEngine(native), actions = [];
  assert.equal(native._cleanupBrokenEdges, GameEngine.prototype._cleanupBrokenEdges, 'Only private search engine may be optimized');
  assert.notEqual(candidate._cleanupBrokenEdges, GameEngine.prototype._cleanupBrokenEdges);
  for (let ply = 0; ply < 5 && !native.gameOver; ply++) {
    assert(performance.now() - started < 50000, 'Bounded app semantic check expired');
    const before = serializeEngineState(native), moves = native.getLegalMoves();
    assert.deepEqual(canonicalMoves(candidate.getLegalMoves()), canonicalMoves(moves));
    for (const player of native.activePlayers) assert.equal(candidate._hasValidMoves(player), native._hasValidMoves(player));
    assert.deepEqual(serializeEngineState(candidate), before, 'Legal enumeration changed position/history');
    const point = moves.length ? moves[(playerCount + gridSize + ply * 7) % moves.length].point : null;
    const one = point ? native.playMove(point) : native.skipTurn();
    const two = point ? candidate.playMove(point) : candidate.skipTurn();
    assert.equal(one.success, true); assert.equal(two.success, true);
    assert.deepEqual(serializeEngineState(candidate), serializeEngineState(native));
    actions.push(point);
  }
  cases.push({ playerCount, boardShape, gridSize, actions, finalStateSha256: sha(JSON.stringify(serializeEngineState(native))) });
}
for (const [name, expected] of Object.entries(sources)) assert.equal(sha(await read('web/web前端/' + name)), expected);
const report = { schema: 'lifeline-native-geometry-application-bridge-v1', status: 'PASS_ACCEPTED_DERIVATION_AND_30_CONTEXT_NATIVE_TRANSITIONS',
  acceptedGeometrySha256: sha(acceptedGeometry), acceptedSearchSha256: sha(acceptedSearch), sources,
  cases, elapsedMs: performance.now() - started, command: process.argv,
  verifierSha256: sha(await readFile(fileURLToPath(import.meta.url))),
  limits: ['Short deterministic rule-transition check, not a formal strength experiment or universal performance bound.',
    'The accepted isolated edge-geometry verification provides additional complex-state coverage; this check bridges exact bytes to the live application and generic contexts.'] };
await writeFile(resolve(output), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, cases: cases.length, elapsedMs: report.elapsedMs }));
