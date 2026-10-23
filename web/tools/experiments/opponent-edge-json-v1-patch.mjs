// Frozen-input, data-only generator. Importing this file does not run the game,
// create generated files, time anything, or modify product sources.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const ORIGINALS = Object.freeze({
  'GameEngine.js': '3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627',
  'AIEngine.js': 'e4305b1fa918482863995cd7c235daf610faa25dfc23e073746ffb27fc508380',
  'MultiplayerSearch.js': 'de2b68377c3297e046d97417c94d4d0df9b5c72d75c32762fc08f9bd6a88108f',
  'MultiplayerNativeGeometry.js': 'fc0a65a9c935d6922731e5f5ca983520cf8290de0d9b831b9ca05cffa65b13fe',
  'AIStateProtocol.js': 'bd82e144304f429b354d7d7a722f1a691b7902a6e6e418f3739342191b5291a2',
});

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function replaceOnce(source, before, after) {
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  before = before.replaceAll('\r\n', '\n').replaceAll('\n', newline);
  after = after.replaceAll('\r\n', '\n').replaceAll('\n', newline);
  assert.equal(source.split(before).length - 1, 1, 'Exact patch anchor changed: ' + before.slice(0, 100));
  return source.replace(before, after);
}

// Helpers exist only in the generated candidate Search module. Default/public
// product APIs are not modified. All cached contents are independent snapshots.
const HELPER = String.raw`
const nativeEdgeHashV1 = GameEngine.prototype._computeStateHash;
const nativeGetEdgesV1 = GameEngine.prototype._getEdges;
const nativePlayerStatesV1 = GameEngine.prototype._getPlayerStates;
const nativeSetIteratorV1 = Set.prototype[Symbol.iterator];
const nativeSetHasV1 = Set.prototype.has;
const nativeSetSizeV1 = Object.getOwnPropertyDescriptor(Set.prototype, 'size').get;

function dataMethodIsV1(object, name, expected) {
  for (let owner = object; owner; owner = Object.getPrototypeOf(owner)) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, name);
    if (descriptor) return Object.hasOwn(descriptor, 'value') && descriptor.value === expected;
  }
  return false;
}
function nativeStringSetShapeV1(value) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Set.prototype) return false;
  for (const key of [Symbol.iterator, 'has', 'size']) {
    if (Object.getOwnPropertyDescriptor(value, key)) return false;
  }
  return Object.getOwnPropertyDescriptor(Set.prototype, Symbol.iterator)?.value === nativeSetIteratorV1
    && Object.getOwnPropertyDescriptor(Set.prototype, 'has')?.value === nativeSetHasV1
    && Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get === nativeSetSizeV1;
}

export function createOpponentEdgeJSONV1(engine, player, originalHash, trace = null) {
  if (trace) {
    trace.hashes ??= []; trace.guards ??= []; trace.cacheEvents ??= [];
    trace.hits ??= 0; trace.builds ??= 0; trace.invalidations ??= 0;
  }
  const players = [...engine.activePlayers];
  let saved = null, disabled = false;
  const disable = reason => {
    if (!disabled && trace) { trace.cacheEvents.push(reason); trace.invalidations++; }
    disabled = true;
    return undefined;
  };
  return () => {
    if (disabled) return undefined;
    if (originalHash !== nativeEdgeHashV1) return disable('disabled-custom-hash');
    if (!dataMethodIsV1(engine, '_getEdges', nativeGetEdgesV1)) return disable('disabled-custom-get-edges');
    if (engine.activePlayers.length !== players.length
      || players.some((p, i) => engine.activePlayers[i] !== p)) return disable('disabled-player-order');
    // Accessor-backed edge containers are not native field reads. Do not invoke
    // their getters during qualification; let the original hasher do so once.
    const edgeDescriptor = Object.getOwnPropertyDescriptor(engine, 'edges');
    if (!edgeDescriptor || !Object.hasOwn(edgeDescriptor, 'value')) return disable('disabled-custom-get-edges');
    const edgeObject = edgeDescriptor.value, next = saved ?? new Map(), fragments = [];
    if (!edgeObject || typeof edgeObject !== 'object') return disable('disabled-custom-get-edges');
    for (const p of players) {
      const descriptor = Object.getOwnPropertyDescriptor(edgeObject, p);
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) return disable('disabled-custom-get-edges');
      const edges = descriptor.value;
      if (!nativeStringSetShapeV1(edges)) return disable('disabled-custom-set');
      let size;
      try { size = nativeSetSizeV1.call(edges); }
      catch { return disable('disabled-custom-set'); }
      const old = p === player ? null : saved?.get(p);
      if (old && size !== nativeSetSizeV1.call(old.contents)) return disable('disabled-content-mismatch');
      const entries = old ? null : [];
      for (const edge of nativeSetIteratorV1.call(edges)) {
        if (typeof edge !== 'string') return disable('disabled-nonstring-edge');
        if (old && !nativeSetHasV1.call(old.contents, edge)) return disable('disabled-content-mismatch');
        if (entries) entries.push(edge);
      }
      if (p === player) fragments.push(JSON.stringify(entries.sort()));
      else if (old) fragments.push(old.json);
      else {
        const contents = new Set(entries), json = JSON.stringify(entries.sort());
        next.set(p, { contents, json }); fragments.push(json);
      }
    }
    if (trace) {
      if (saved) { trace.hits++; trace.cacheEvents.push('cache-hit'); }
      else { trace.builds++; trace.cacheEvents.push('cache-built'); }
    }
    saved = next;
    return '[' + fragments.join(',') + ']';
  };
}

`;

const HASH_WRAPPER = String.raw`  engine._computeStateHash = function (nextPlayer, orderedPoints) {
    let edgeJSON, guard;
    if (!pending) guard = 'no-pending';
    else if (readingFeatures) guard = 'nested';
    else if (this !== engine) guard = 'wrong-receiver';
    else if (orderedPoints !== hashOrder) guard = 'wrong-order';
    else if (pending.hashCalls !== 0) guard = 'original';
    else if (pending.previous !== PointState.EMPTY
      && pending.previous !== nativePlayerStatesV1.call(engine, player).line) guard = 'attack';
    else { edgeJSON = edgeJSONForProbe(); guard = edgeJSON === undefined ? 'original' : 'reuse'; }
    if (edgeJSONTrace) edgeJSONTrace.guards.push(guard);
    const identity = edgeJSON === undefined
      ? originalHash.call(this, nextPlayer, orderedPoints)
      : originalHash.call(this, nextPlayer, orderedPoints, edgeJSON);
    if (edgeJSONTrace) edgeJSONTrace.hashes.push(identity);`;

export function deriveModules(inputBytesByBasename) {
  assert.deepEqual(Object.keys(inputBytesByBasename).sort(), Object.keys(ORIGINALS).sort());
  const baseline = {};
  for (const [name, expected] of Object.entries(ORIGINALS)) {
    const bytes = Buffer.from(inputBytesByBasename[name]);
    assert.equal(sha(bytes), expected, 'Frozen input changed: ' + name);
    // Preserve original line endings; only exact patch/import sites change.
    baseline[name.replace(/\.js$/, '.mjs')] = bytes.toString('utf8');
  }
  baseline['AIEngine.mjs'] = replaceOnce(baseline['AIEngine.mjs'],
    'import { GameEngine, Player, PointState } from "./GameEngine.js?v=20261020-three1";',
    'import { GameEngine, Player, PointState } from "./GameEngine.mjs?v=20261020-three1";');
  baseline['MultiplayerNativeGeometry.mjs'] = replaceOnce(baseline['MultiplayerNativeGeometry.mjs'],
    "import { GameEngine } from './GameEngine.js';", "import { GameEngine } from './GameEngine.mjs';");
  for (const name of ['GameEngine', 'AIEngine', 'MultiplayerNativeGeometry']) {
    baseline['MultiplayerSearch.mjs'] = replaceOnce(baseline['MultiplayerSearch.mjs'],
      'from "./' + name + '.js";', 'from "./' + name + '.mjs";');
  }
  const candidate = { ...baseline };
  let engine = candidate['GameEngine.mjs'];
  engine = replaceOnce(engine,
    '  _computeStateHash(nextPlayer, orderedPoints = this._getStateHashOrder()) {',
    '  _computeStateHash(nextPlayer, orderedPoints = this._getStateHashOrder(), edgeJSONV1 = undefined) {');
  engine = replaceOnce(engine,
    '    const edgeLists = this.activePlayers.map((player) =>\n      [...this._getEdges(player)].sort(),\n    );',
    '    const edgeLists = edgeJSONV1 === undefined ? this.activePlayers.map((player) =>\n      [...this._getEdges(player)].sort(),\n    ) : null;');
  engine = replaceOnce(engine,
    '    return `[${JSON.stringify(nextPlayer)},${JSON.stringify(resignedPlayers)},[${gridEntries.join(",")}],${JSON.stringify(edgeLists)}]`;',
    '    return `[${JSON.stringify(nextPlayer)},${JSON.stringify(resignedPlayers)},[${gridEntries.join(",")}],${edgeJSONV1 === undefined ? JSON.stringify(edgeLists) : edgeJSONV1}]`;');
  candidate['GameEngine.mjs'] = engine;
  let search = candidate['MultiplayerSearch.mjs'];
  search = replaceOnce(search, 'import { GameEngine } from "./GameEngine.mjs";',
    'import { GameEngine, PointState } from "./GameEngine.mjs";');
  search = replaceOnce(search, 'const order = (a, b) =>', HELPER + 'const order = (a, b) =>');
  search = replaceOnce(search, '  featureReader = defaultFeatures, diagnostics = null\n',
    '  featureReader = defaultFeatures, diagnostics = null, edgeJSONTrace = null\n');
  search = replaceOnce(search, '  let pending = null, features, readingFeatures = false;\n',
    '  let pending = null, features, readingFeatures = false;\n'
    + '  if (edgeJSONTrace) Object.assign(edgeJSONTrace, { hashes: [], guards: [], cacheEvents: [], hits: 0, builds: 0, invalidations: 0 });\n'
    + '  const edgeJSONForProbe = createOpponentEdgeJSONV1(engine, player, originalHash, edgeJSONTrace);\n');
  search = replaceOnce(search,
    '  engine._computeStateHash = function (nextPlayer, orderedPoints) {\n    const identity = originalHash.call(this, nextPlayer, orderedPoints);',
    HASH_WRAPPER);
  candidate['MultiplayerSearch.mjs'] = search;
  return { baseline, candidate };
}
