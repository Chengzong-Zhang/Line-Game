// Node is the test oracle only; the module under test has no Node dependencies.
import assert from 'node:assert/strict';
import { createHash as nodeHash } from 'node:crypto';
import { isDeepStrictEqual as nodeEqual } from 'node:util';
import { createHash, isDeepStrictEqual } from '../../tools/native-browser-primitives-v1.mjs';
import { GameEngine } from '../GameEngine.js';
import { serializeEngineState } from '../AIStateProtocol.js';

const vectors = ['', 'abc', '生命线🌏', 'e\u0301', '\ud800'];
for (const input of vectors) assert.equal(createHash('sha256').update(input).digest('hex'),
  nodeHash('sha256').update(input).digest('hex'));
assert.equal(createHash('sha256').update('').digest('hex'),
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
assert.equal(createHash('sha256').update('abc').digest('hex'),
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 120, 127, 128, 129]) {
  const bytes = Uint8Array.from({ length }, (_, i) => (i * 67 + 19) & 255);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), nodeHash('sha256').update(bytes).digest('hex'));
  assert.equal(createHash('sha256').update(bytes.subarray(0, 13)).update(bytes.subarray(13)).digest('hex'),
    nodeHash('sha256').update(bytes).digest('hex'));
}
assert.equal(createHash('sha256').update('中').update(new Uint8Array([0, 255])).update('🙂').digest('hex'),
  nodeHash('sha256').update('中').update(new Uint8Array([0, 255])).update('🙂').digest('hex'));
assert.throws(() => createHash('sha1')); assert.throws(() => createHash('sha256').update({}));
const finalized = createHash('sha256'); finalized.digest('hex'); assert.throws(() => finalized.update('x'));

function compare(a, b, expected) {
  assert.equal(nodeEqual(a, b), expected, 'Invalid test expectation for Node oracle');
  assert.equal(isDeepStrictEqual(a, b), expected, 'Browser equality differs from Node');
}
compare(NaN, NaN, true); compare(0, -0, false);
compare({ a: 1, b: [NaN, -0] }, { b: [NaN, -0], a: 1 }, true);
compare({ a: 1 }, { a: 1, b: undefined }, false);
compare([, 1], [undefined, 1], false);
compare(new Map([[{ x: 1 }, new Set([2, 3])], ['z', 4]]),
  new Map([['z', 4], [{ x: 1 }, new Set([3, 2])]]), true);
compare(new Map([[{ x: 1 }, 2]]), new Map([[{ x: 1 }, 3]]), false);
compare(new Set([{ x: 1 }, { x: 2 }]), new Set([{ x: 2 }, { x: 1 }]), true);
compare(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]), true);
compare(new Uint8Array([1, 2]), new Int8Array([1, 2]), false);
compare(new Float32Array([NaN, -0]), new Float32Array([NaN, -0]), true);
compare(new Float32Array([-0]), new Float32Array([0]), false);
compare(new Uint8Array([1, 2]).buffer, new Uint8Array([1, 3]).buffer, false);
compare(new DataView(new Uint8Array([9, 1, 2]).buffer, 1), new DataView(new Uint8Array([1, 2]).buffer), true);
const cycleA = { label: 'x' }, cycleB = { label: 'x' }; cycleA.self = cycleA; cycleB.self = cycleB;
compare(cycleA, cycleB, true);
const sym = Symbol('fixture'); compare({ [sym]: 1 }, { [sym]: 2 }, false);

for (const gridSize of [5, 11]) {
  const game = new GameEngine({ gridSize, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
    rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1',
    startPlayer: 'BLACK', deferTerritoryUpdates: true });
  const snapshot = { replay: game._captureReplayState(), serialized: serializeEngineState(game),
    scratch: ['_bfsQueue','_bfsWall','_bfsWater','_bfsRequired'].map(key => game[key].slice()) };
  const clone = structuredClone(snapshot);
  compare(snapshot, clone, true);
  const reordered = structuredClone(snapshot);
  reordered.replay.grid = new Map([...reordered.replay.grid].reverse());
  reordered.replay.historyHashes = new Set([...reordered.replay.historyHashes].reverse());
  compare(snapshot, reordered, true);
  const changed = structuredClone(snapshot); changed.replay.historyHashes.add('not-the-same-history');
  compare(snapshot, changed, false);
  const scratchChanged = structuredClone(snapshot); scratchChanged.scratch[0][0] ^= 1;
  compare(snapshot, scratchChanged, false);
  const json = JSON.stringify(snapshot.serialized);
  assert.equal(createHash('sha256').update(json).digest('hex'), nodeHash('sha256').update(json).digest('hex'));
}
console.log(JSON.stringify({ status: 'PASS_NATIVE_BROWSER_PRIMITIVES', scope: 'standard vectors and native snapshot comparisons; no search or games' }));
