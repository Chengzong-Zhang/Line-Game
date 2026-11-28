// Static-prepared bounded screen. No model/search imports and no product changes.
import assert from 'node:assert/strict';
import { readFile, writeFile, appendFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const MANIFEST = 'web/tools/experiments/live-native-edge-geometry-v1-screen.manifest.json';
const HARNESS = 'web/tools/experiments/screen-live-native-edge-geometry-v1.mjs';
const LIMITS = Object.freeze({ correctness: 20000, benefit: 25000 });
const EXPECTED_POINTS = Object.freeze({ 3: [6, 5], 4: [16, 0], 5: [25, 14], 6: [22, 8] });
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const stable = value => JSON.stringify(value, (_, v) => v instanceof Set || v instanceof Map ? [...v] : v);
const clone = value => structuredClone(value);
const median = values => { const a = [...values].sort((x, y) => x - y), n = a.length; assert(n); return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
const load = async name => JSON.parse(await readFile(resolve(ROOT, name)));
async function verifyHashes(hashes) {
  for (const [name, digest] of Object.entries(hashes)) assert.equal(sha(await readFile(resolve(ROOT, name))), digest, 'Source/input drift: ' + name);
}
async function inputs(mode, prerequisite) {
  const manifestBytes = await readFile(resolve(ROOT, MANIFEST)), manifest = JSON.parse(manifestBytes);
  assert.equal(manifest.id, 'live-native-edge-geometry-v1');
  await verifyHashes(manifest.sourceAndInputHashes);
  const hashes = { ...manifest.sourceAndInputHashes, [MANIFEST]: sha(manifestBytes) };
  const proof = await load(manifest.fixtureReceipt), attribution = await load(manifest.actionReceipt);
  assert.equal(proof.status, 'PASS_NATIVE_V3_FIXTURES'); assert(proof.workerTerminated && proof.sourcesUnchanged);
  assert.equal(attribution.status, 'PASS_CURRENT_POLICY_ATTRIBUTION');
  const fixtures = [];
  for (const players of [3, 4, 5, 6]) {
    const ref = proof.rows.find(row => row.players === players).rawRef;
    const action = attribution.rows.find(row => row.players === players);
    for (const entry of [ref, action.rawRef]) { hashes[entry.path] = entry.sha256; await verifyHashes({ [entry.path]: entry.sha256 }); }
    const row = (await load(ref.path)).find(item => item.state.turnCount === 128);
    assert.equal(row.state.playerCount, players); assert.equal(row.state.gridSize, 15); assert.equal(row.state.rulesVersion, 'territory-v3');
    assert.equal(row.provenance, 'native-v3-replay-of-frozen-v2-actions');
    assert.equal(row.sourceStateSha256, action.fixtureStateSha256);
    const point = (await load(action.rawRef.path)).expected[0].point;
    assert.deepEqual(point, EXPECTED_POINTS[players]);
    fixtures.push({ state: row.state, point, stateSha256: sha(stable(row.state)), fixtureRef: ref, actionRef: action.rawRef });
  }
  let preparedRoots = null;
  if (mode === 'benefit') {
    const priorBytes = await readFile(prerequisite), prior = JSON.parse(priorBytes);
    assert.equal(prior.status, 'PASS_LIVE_NATIVE_GEOMETRY_CORRECTNESS_ONLY');
    assert(prior.sourcesUnchanged && prior.workerTerminated && prior.preparedRoots.length === 4);
    assert.equal(prior.manifestSha256, sha(manifestBytes), 'Different correctness source/config binding');
    assert.deepEqual(prior.sourceAndInputHashes, hashes);
    hashes[prerequisite] = sha(priorBytes);
    preparedRoots = [];
    for (const players of [3, 4, 5, 6]) {
      const ref = prior.preparedRoots.find(row => row.players === players);
      assert(ref); hashes[ref.path] = ref.sha256; await verifyHashes({ [ref.path]: ref.sha256 });
      const root = await load(ref.path), fixture = fixtures.find(row => row.state.playerCount === players);
      assert.equal(root.stateSha256, fixture.stateSha256); assert.deepEqual(root.state, fixture.state); assert.deepEqual(root.point, fixture.point);
      assert.equal(root.cache.territoryCacheRevision, root.cache.territoryStateRevision);
      assert.equal(root.cache.territoryStateRevision, root.state.positionRevision);
      assert.equal(root.realNativeTerritoryCache, true);
      preparedRoots.push(root);
    }
  }
  return { manifest, manifestSha256: sha(manifestBytes), hashes, fixtures, preparedRoots, mode };
}
async function runWorker() {
  await verifyHashes(workerData.hashes);
  const [{ default: Native }, { default: Bare }, { GameController }, protocol, undo, candidate] = await Promise.all([
    import('../../web前端/GameEngine.js?v=20261021-frame-latency2'),
    import('../../web前端/GameEngine.js'),
    import('../../web前端/GameController.js'),
    import('../../web前端/AIStateProtocol.js'),
    import('../../web前端/LocalUndo.js'),
    import('./LiveNativeEdgeGeometryV1.mjs'),
  ]);
  const { serializeEngineState, deserializeEngineEdges, captureWorkerRequest, isWorkerResultForRequest } = protocol;
  const install = (engine, options = {}) => candidate.installLiveNativeEdgeGeometry(engine, { nativePrototype: Native.prototype, ...options });
  const record = (name, details = {}) => parentPort.postMessage({ kind: 'CASE', row: { name, pass: true, ...details } });
  const nativeMethods = ['getLegalMoves', '_hasValidMoves', '_evaluateMove', 'playMove', 'skipTurn', 'getSnapshot', '_createActionResult', '_checkAndAutoSkip', '_updateTerritories'];
  const assertNative = engine => {
    assert.equal(Object.getPrototypeOf(engine), Native.prototype, 'Must use actual Controller-tagged native class');
    for (const name of nativeMethods) assert.equal(engine[name], Native.prototype[name], 'Changed native control flow: ' + name);
    assert.equal(engine._isReplayingBatch, false);
  };
  const rules = e => stable({ state: serializeEngineState(e), territoryStateRevision: e._territoryStateRevision,
    territoryCacheRevision: e._territoryCacheRevision, cachedTerritories: e.cachedTerritories,
    moveProbeUndo: e._moveProbeUndo ?? null, isReplayingBatch: e._isReplayingBatch, deferTerritoryUpdates: e.deferTerritoryUpdates });
  const full = e => stable({ rules: rules(e), snapshotLegalCache: e._snapshotLegalCache ?? null,
    validPositions: e.validPositions, positionKeys: [...e.positionKeys], gridSize: e.gridSize, boardShape: e.boardShape });
  const same = (a, b) => assert.equal(full(b), full(a), 'Native rule/display/ordered cache state differs');
  const restore = (e, root) => {
    const s = root.state, cache = root.cache ?? { territoryStateRevision: s.positionRevision, territoryCacheRevision: -1, cachedTerritories: e.cachedTerritories };
    e._restoreReplayState({ ...s, grid: new Map(s.gridEntries), edges: deserializeEngineEdges(s, e.activePlayers),
      historyHashes: new Set(s.historyHashes), resignedPlayers: new Set(s.resignedPlayers), ...clone(cache) });
    assert.deepEqual(serializeEngineState(e), s); assertNative(e);
  };
  const create = (root, useCandidate = false, options = {}) => {
    const e = new Native({ ...root.state, deferTerritoryUpdates: true }); restore(e, root);
    assert.equal(e._snapshotLegalCache, undefined, 'Fresh instance must not reuse post-state legal enumeration');
    const handle = useCandidate ? install(e, options) : null;
    assertNative(e); return { e, handle };
  };
  const pair = (root, options = {}) => ({ A: create(root), B: create(root, true, options) });
  const warm = e => { for (const player of e.activePlayers) e._getOpponentConnectedPieces(player); };
  const snapshotIsolation = e => {
    const before = e.getSnapshot(), expected = stable(before), state = rules(e);
    before.boardMatrix[0][0] = -999;
    const player = e.activePlayers[0]; before.territories[player].area = -999; before.edges[player].push('corrupt');
    if (before.territories[player].polygon?.length) before.territories[player].polygon[0][0] = -999;
    if (before.legalMoves.length) before.legalMoves[0].point[0] = -999;
    assert.equal(stable(e.getSnapshot()), expected); assert.equal(rules(e), state);
  };
  const compareHelpers = (a, b) => {
    for (const player of a.activePlayers) assert.deepEqual([...b._getOpponentConnectedPieces(player)], [...a._getOpponentConnectedPieces(player)]);
    same(a, b);
  };
  if (workerData.mode === 'correctness') {
    const roots = [];
    for (const f of workerData.fixtures) {
      const players = f.state.playerCount, started = performance.now(), native = create(f).e;
      parentPort.postMessage({ kind: 'PROGRESS', players, stage: 'real-native-root-territory' });
      const scoringStarted = performance.now();
      native._updateTerritories();
      const nativeRootScoringMs = performance.now() - scoringStarted, replay = native._captureReplayState();
      assert(!native.hasPendingTerritoryUpdate());
      const root = { ...f, cache: { territoryStateRevision: replay.territoryStateRevision, territoryCacheRevision: replay.territoryCacheRevision,
        cachedTerritories: replay.cachedTerritories }, realNativeTerritoryCache: true, nativeRootScoringMs, rootPreparationMs: performance.now() - started };
      roots.push(root); parentPort.postMessage({ kind: 'ROOT', root });
      const { A, B } = pair(root), before = rules(A.e);
      const legal = A.e.getLegalMoves(); assert.deepEqual(B.e.getLegalMoves(), legal);
      for (const who of A.e.activePlayers) assert.equal(B.e._hasValidMoves(who), A.e._hasValidMoves(who));
      assert.equal(rules(A.e), before); assert.equal(rules(B.e), before); same(A.e, B.e);
      assert.deepEqual(B.e._evaluateMove(root.point), A.e._evaluateMove(root.point));
      assert(A.e._evaluateMove(root.point).legal); assert.equal(rules(A.e), before); assert.equal(rules(B.e), before);
      const oldHistory = new Set(A.e.historyHashes), resultA = A.e.playMove(root.point), resultB = B.e.playMove(root.point);
      assert(resultA.success && resultA.snapshot); assert.deepEqual(resultB, resultA); same(A.e, B.e);
      const added = [...A.e.historyHashes].filter(hash => !oldHistory.has(hash)); assert.equal(added.length, 1);
      snapshotIsolation(A.e); snapshotIsolation(B.e); same(A.e, B.e);
      restore(A.e, root); restore(B.e, root);
      assert.deepEqual(B.e.getSnapshot(), A.e.getSnapshot()); same(A.e, B.e);
      record('p' + players + '-late-full-legal-set-submit-snapshot-and-restore', { legalMoves: legal.length, point: root.point, nativeRootScoringMs });
      const denied = pair(root);
      for (const side of [denied.A, denied.B]) side.e.historyHashes.add(added[0]);
      const deniedBefore = rules(denied.A.e);
      assert.equal(denied.A.e._evaluateMove(root.point).reason, 'SUPERKO_VIOLATION');
      assert.deepEqual(denied.B.e._evaluateMove(root.point), denied.A.e._evaluateMove(root.point));
      assert.equal(rules(denied.B.e), deniedBefore);
      const invalidA = denied.A.e.playMove([-1, -1]), invalidB = denied.B.e.playMove([-1, -1]);
      assert(!invalidA.success); assert.deepEqual(invalidB, invalidA);
      const superkoA = denied.A.e.playMove(root.point), superkoB = denied.B.e.playMove(root.point);
      assert.equal(superkoA.reason, 'SUPERKO_VIOLATION'); assert.deepEqual(superkoB, superkoA);
      assert.equal(rules(denied.A.e), deniedBefore); assert.equal(rules(denied.B.e), deniedBefore); same(denied.A.e, denied.B.e);
      const failed = pair(root), marker = new Error('fixed injected post-addNode hash failure');
      for (const side of [failed.A, failed.B]) {
        const e = side.e, saved = rules(e), gridRef = e.grid, original = e._computeStateHash;
        e._computeStateHash = () => { throw marker; };
        assert.throws(() => e._evaluateMove(root.point), error => error === marker);
        delete e._computeStateHash; assert.equal(e._computeStateHash, original); assert.equal(e.grid, gridRef); assert.equal(rules(e), saved);
      }
      same(failed.A.e, failed.B.e);
      // Native playMove has no general exception rollback. Check parity, do not invent atomicity.
      for (const side of [failed.A, failed.B]) {
        side.e._computeStateHash = () => { throw marker; };
        assert.throws(() => side.e.playMove(root.point), error => error === marker); delete side.e._computeStateHash;
      }
      same(failed.A.e, failed.B.e);
      record('p' + players + '-illegal-superko-probe-exception-and-commit-exception-parity');
    }
    const representative = roots.find(root => root.state.playerCount === 4);
    const interior = e => {
      for (const player of e.activePlayers) {
        const alive = e._getOpponentConnectedPieces(player), line = e._getPlayerStates(player).line;
        for (const edge of e._getEdges(player)) {
          const [a, b] = edge.split('|').map(key => key.split(',').map(Number));
          const points = e.getLinePoints(a, b);
          const point = points.slice(1, -1).find(p => alive.has(p.join(',')) && e.grid.get(p.join(',')) === line);
          if (point) return { player, edge, key: point.join(','), aliveBeforeIncludesKey: true, wasLine: true };
        }
      }
      assert.fail('Fixed late fixture must contain a real edge interior; do not skip the witness');
    };
    const mutateMembership = (e, replace) => {
      const witness = interior(e), count = e.positionKeys.size;
      if (replace) e.positionKeys = new Set(e.positionKeys);
      e.positionKeys.delete(witness.key); e.positionKeys.add('999,999');
      assert.equal(e.positionKeys.size, count);
      // An old filtered-segment cache would now wrongly delete this edge.
      e.grid.set(witness.key, 0);
      return witness;
    };
    const mutations = [
      ['positionKeys-same-size-delete-add', e => mutateMembership(e, false)],
      ['positionKeys-replacement', e => mutateMembership(e, true)],
      ['validPositions-replacement', e => { e.validPositions = e.validPositions.map(point => [...point]); }],
      ['validPositions-in-place', e => { e.validPositions[0] = [999, 999]; }],
      ['shape-change', e => { e.boardShape = e.boardShape === 'hexagon' ? 'triangle' : 'hexagon'; }],
      ['size-change', e => { e.gridSize++; }],
      ['line-method-change', e => { e.getLinePoints = function(a, b) { return Native.prototype.getLinePoints.call(this, a, b).reverse(); }; }],
      ['state-method-change', e => { e._getState = function(p) { return Native.prototype._getState.call(this, p); }; }],
      ['live-grid-line-break', e => { const witness = interior(e); e.grid.set(witness.key, 0); return witness; }],
      ['live-explicit-edge-delete', e => { const witness = interior(e); e._getEdges(witness.player).delete(witness.edge); return witness; }],
      ['live-birth-node-remove', e => { const point = e.initialPositions[e.activePlayers[0]]; e.grid.set(point.join(','), 0); return { point }; }],
    ];
    for (const [name, mutate] of mutations) {
      const { A, B } = pair(representative); warm(A.e); warm(B.e);
      assert(B.handle.size > 0 && B.handle.stats.hits > 0, 'Must mutate genuinely warmed edge geometry');
      const witness = mutate(A.e); assert.deepEqual(mutate(B.e), witness); compareHelpers(A.e, B.e);
      if (name.startsWith('positionKeys-')) {
        assert(witness.aliveBeforeIncludesKey && witness.wasLine);
        assert(!A.e._getOpponentConnectedPieces(witness.player).has(witness.key), 'Membership mutation must change native alive output');
        assert(!B.e._getOpponentConnectedPieces(witness.player).has(witness.key));
        assert(A.e._getEdges(witness.player).has(witness.edge), 'Native filtered path must keep the edge despite removed-point empty occupancy');
        same(A.e, B.e);
      }
      record('geometry-' + name, { candidateActiveAfter: B.handle.active, witness });
    }
    const capacitySource = create(representative).e;
    const longestRawEdge = Math.max(...capacitySource.activePlayers.flatMap(player => [...capacitySource._getEdges(player)].map(edge => {
      const [a, b] = edge.split('|').map(key => key.split(',').map(Number));
      return capacitySource.canConnect(a, b) ? Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) + 1 : 0;
    })));
    assert(Number.isInteger(longestRawEdge) && longestRawEdge > 1);
    for (const options of [{ maximumEntries: 1 }, { maximumEntries: 2048, maximumCoordinates: longestRawEdge }]) {
      const { A, B } = pair(representative, options);
      compareHelpers(A.e, B.e); compareHelpers(A.e, B.e);
      assert(B.handle.size <= (options.maximumEntries ?? 2048)); assert(B.handle.coordinateCount <= (options.maximumCoordinates ?? 65536));
      if (options.maximumEntries === 1) assert(B.handle.stats.evictions > 0, 'Must actually exercise capacity eviction');
      else {
        assert(B.handle.coordinateCount > 0 && B.handle.stats.evictions > 0, 'Coordinate cap must retain lines and cause real eviction');
        const tiny = pair(representative, { maximumCoordinates: 1 }); compareHelpers(tiny.A.e, tiny.B.e);
        assert(tiny.B.handle.stats.bypasses > 0 && tiny.B.handle.coordinateCount === 0 && tiny.B.handle.size === 0, 'Oversized lines must actually exercise native bypass');
      }
      record('capacity-' + stable(options), { size: B.handle.size, coordinateCount: B.handle.coordinateCount, stats: B.handle.stats });
    }
    {
      const e = create(representative).e;
      assert.throws(() => candidate.installLiveNativeEdgeGeometry(e, { nativePrototype: Bare.prototype }));
      assert.throws(() => install(e, { maximumEntries: 0 }));
      assert.equal(e._cleanupBrokenEdges, Native.prototype._cleanupBrokenEdges);
      const h = install(e); assert.equal(install(e), h); assert.throws(() => install(e, { maximumEntries: 1 }));
      assert.deepEqual(h.limits, { maximumEntries: 2048, maximumCoordinates: 65536 });
      assert(Object.isFrozen(h.stats) && Object.isFrozen(h.limits));
      const savedCleanup = e._cleanupBrokenEdges, savedConnected = e._getOpponentConnectedPieces;
      const later = function(player) { return savedCleanup.call(this, player); };
      e._cleanupBrokenEdges = later; compareHelpers(create(representative).e, e);
      const removed = h.uninstall(); assert.equal(h.uninstall(), removed); assert.equal(removed.failed.length, 0);
      assert.equal(e._cleanupBrokenEdges, later);
      assert.equal(e._getOpponentConnectedPieces, Native.prototype._getOpponentConnectedPieces);
      const otherA = create(representative).e, otherB = create(representative).e;
      for (const player of otherA.activePlayers) assert.deepEqual([...savedConnected.call(otherB, player)], [...otherA._getOpponentConnectedPieces(player)]);
      same(otherA, otherB);
      const control = create(representative).e;
      for (const player of control.activePlayers) assert.deepEqual([...savedConnected.call(e, player)], [...control._getOpponentConnectedPieces(player)]);
      same(control, e);
      const blocked = create(representative).e, firstDescriptor = Object.getOwnPropertyDescriptor(blocked, '_cleanupBrokenEdges');
      Object.defineProperty(blocked, '_getOpponentConnectedPieces', { value: Native.prototype._getOpponentConnectedPieces, configurable: false, writable: true });
      assert.throws(() => install(blocked)); assert.equal(blocked._cleanupBrokenEdges, Native.prototype._cleanupBrokenEdges);
      assert.deepEqual(Object.getOwnPropertyDescriptor(blocked, '_cleanupBrokenEdges'), firstDescriptor);
      const sealed = create(representative).e; Object.preventExtensions(sealed);
      assert.throws(() => install(sealed)); assert.equal(sealed._cleanupBrokenEdges, Native.prototype._cleanupBrokenEdges);
      assert.equal(Object.getOwnPropertyDescriptor(sealed, '_cleanupBrokenEdges'), undefined);
      const fresh = create(representative, true); assert.notEqual(fresh.handle, h); assert.equal(fresh.handle.size, 0);
      record('tagged-prototype-install-repeat-conflict-uninstall-and-fresh-instance');
    }
    for (const name of ['_cleanupBrokenEdges', '_getOpponentConnectedPieces']) {
      const inherited = pair(representative), ownA = create(representative).e, ownB = create(representative).e;
      const descriptor = { value: Native.prototype[name], writable: true, configurable: true, enumerable: false };
      Object.defineProperty(ownA, name, descriptor); Object.defineProperty(ownB, name, descriptor);
      const ownHandle = install(ownB), original = Native.prototype[name], calls = new WeakMap();
      Native.prototype[name] = function(player) { calls.set(this, (calls.get(this) ?? 0) + 1); return original.call(this, player); };
      try {
        compareHelpers(inherited.A.e, inherited.B.e); compareHelpers(ownA, ownB);
        assert((calls.get(inherited.A.e) ?? 0) > 0 && (calls.get(inherited.B.e) ?? 0) > 0, 'Inherited fallback must observe current prototype helper');
        assert.equal(calls.get(ownA) ?? 0, 0); assert.equal(calls.get(ownB) ?? 0, 0, 'Own native descriptor must continue shadowing prototype helper');
      } finally { Native.prototype[name] = original; }
      assert.equal(ownHandle.uninstall().failed.length, 0);
      assert.deepEqual(Object.getOwnPropertyDescriptor(ownB, name), descriptor);
    }
    record('prototype-helper-drift-inherited-versus-own-descriptor-semantics');
    const noop = () => {};
    const controllerFor = (settings, optimized) => {
      const handles = new WeakMap(), controller = Object.assign(Object.create(GameController.prototype), {
        options: { engine: settings }, _engineEpoch: 0, _cancelTerritoryRefresh: noop, _scheduleTerritoryRefresh: noop,
        canvas: { style: {}, setAttribute: noop }, _updateLargeBoardClass: noop,
        renderer: { invalidate: noop, render(snapshot) { if (this.failNext) { this.failNext = false; throw new Error('fixed renderer failure'); } this.lastSnapshot = clone(snapshot); }, clearHintPoint: noop },
        multiplayerEnabled: false, lastAction: null, localPlayer: null, networkErrorListener: noop,
      });
      controller._createEngine = function(options) {
        const e = GameController.prototype._createEngine.call(this, options);
        assert.equal(Object.getPrototypeOf(e), Native.prototype);
        if (optimized) handles.set(e, install(e)); assertNative(e); return e;
      };
      controller.engine = controller._createEngine(settings); controller._validGridPoints = controller.engine.getValidPositions();
      return { controller, handles };
    };
    for (const players of [3, 4, 5, 6]) {
      const opening = new Native({ playerCount: players, gridSize: 5, rulesVersion: 'territory-v3', deferTerritoryUpdates: true });
      const colors = opening.activePlayers;
      const settings = { playerCount: players, gridSize: 5, rulesVersion: 'territory-v3', deferTerritoryUpdates: true,
        initialPositions: Object.fromEntries(colors.map((p, i) => [p, opening.initialPositions[colors[(i + 1) % players]]])),
        startPlayer: colors[players - 1] };
      const left = controllerFor(settings, false), right = controllerFor(settings, true), a = left.controller, b = right.controller;
      const point = a.engine.getLegalMoves()[0].point, actor = a.engine.currentPlayer, actions = [{ type: 'player_move', point }];
      assert.deepEqual(b._applyMove(point), a._applyMove(point)); same(a.engine, b.engine);
      const participants = Object.fromEntries(colors.map(p => [p, { choice: p === actor ? 'human' : 'minimax' }]));
      const plan = undo.planLocalUndo({ settings, actions, players: participants, currentPlayer: b.engine.currentPlayer });
      assert(plan && plan.actionIndex === 0);
      const oldA = a.engine, oldB = b.engine, request = captureWorkerRequest(oldB, 71);
      const reply = { requestId: 71, positionRevision: request.positionRevision, rulesVersion: request.rulesVersion, currentPlayer: request.currentPlayer };
      assert(isWorkerResultForRequest(oldB, request, reply));
      assert.deepEqual(b.restoreMatchState({ settings, actions: actions.slice(0, plan.actionIndex) }), a.restoreMatchState({ settings, actions: [] }));
      assert.notEqual(a.engine, oldA); assert.notEqual(b.engine, oldB); assert(right.handles.has(b.engine));
      assert(!isWorkerResultForRequest(b.engine, request, reply)); same(a.engine, b.engine);
      const keepA = a.engine, keepB = b.engine, beforeA = rules(keepA), beforeB = rules(keepB);
      const renderFields = snapshot => Object.fromEntries(['positionRevision', 'boardMatrix', 'territories', 'edges', 'legalMoves', 'gameOver', 'winner', 'renderEpoch', 'lastAction'].map(key => [key, clone(snapshot[key])]));
      const controllerBefore = [a, b].map(c => ({ options: c.options.engine, points: c._validGridPoints, epoch: c._engineEpoch,
        lastAction: clone(c.lastAction), rendered: renderFields(c.renderer.lastSnapshot) }));
      const invalid = { settings, actions: [{ type: 'player_move', point: [-1, -1] }] };
      const rejectedA = a.restoreMatchState(invalid), rejectedB = b.restoreMatchState(invalid);
      assert(!rejectedA.success); assert.deepEqual(rejectedB, rejectedA); assert.equal(a.engine, keepA); assert.equal(b.engine, keepB);
      a.renderer.failNext = b.renderer.failNext = true;
      const failureA = a.restoreMatchState({ settings, actions }), failureB = b.restoreMatchState({ settings, actions });
      assert(!failureA.success); assert.deepEqual(failureB, failureA); assert.equal(a.engine, keepA); assert.equal(b.engine, keepB);
      assert.equal(rules(keepA), beforeA); assert.equal(rules(keepB), beforeB); same(a.engine, b.engine);
      [a, b].forEach((c, index) => {
        const prior = controllerBefore[index]; assert.equal(c.options.engine, prior.options); assert.equal(c._validGridPoints, prior.points);
        assert.equal(c._engineEpoch, prior.epoch); assert.deepEqual(c.lastAction, prior.lastAction);
        assert.deepEqual(renderFields(c.renderer.lastSnapshot), prior.rendered);
      });
      const marker = new Error('fixed replay callback failure');
      for (const e of [a.engine, b.engine]) {
        const before = rules(e);
        assert.throws(() => e.replayBatch(transaction => { transaction.playMove(point); throw marker; }), error => error === marker);
        assert.equal(rules(e), before);
      }
      // Ordinary _applyMove commits before rendering; it does not promise rollback.
      const nextPoint = a.engine.getLegalMoves()[0].point, turnBefore = a.engine.turnCount;
      a.renderer.failNext = b.renderer.failNext = true;
      assert.throws(() => a._applyMove(nextPoint), /fixed renderer failure/);
      assert.throws(() => b._applyMove(nextPoint), /fixed renderer failure/);
      assert.equal(a.engine, keepA); assert.equal(b.engine, keepB);
      assert.equal(a.engine.turnCount, turnBefore + 1); same(a.engine, b.engine);
      for (let skip = 0; skip < players && !a.engine.gameOver; skip++) assert.deepEqual(b.engine.skipTurn(), a.engine.skipTurn());
      assert(a.engine.gameOver); assert.deepEqual(b.engine.getSnapshot(), a.engine.getSnapshot()); same(a.engine, b.engine);
      assert.equal(a.engine.hasPendingTerritoryUpdate(), false);
      record('p' + players + '-real-controller-custom-starts-undo-replay-renderer-failure-stale-result-terminal', { renderer: 'Node method mock; no pixels/browser', controllerTaggedPrototype: true });
    }
    parentPort.postMessage({ kind: 'DONE', expectedCases: 27 });
  } else {
    for (const root of workerData.preparedRoots) {
      const players = root.state.playerCount;
      for (let repeat = 0; repeat < 3; repeat++) for (const mode of ['cold', 'warm']) {
        const A = create(root), B = create(root), values = {}, states = {}, results = {}, handles = {};
        const before = full(A.e); assert.equal(full(B.e), before);
        if (mode === 'warm') {
          handles.B = install(B.e);
          warm(A.e); warm(B.e); assert.equal(full(A.e), before); assert.equal(full(B.e), before);
          assert.equal(A.e._snapshotLegalCache, undefined); assert.equal(B.e._snapshotLegalCache, undefined);
        }
        const order = (players + repeat + Number(mode === 'warm')) % 2 ? ['B', 'A'] : ['A', 'B'];
        for (const side of order) {
          const e = side === 'A' ? A.e : B.e, start = performance.now();
          if (side === 'B' && mode === 'cold') handles.B = install(e);
          const installed = performance.now(), probe = e._evaluateMove(root.point), probed = performance.now();
          const result = e.playMove(root.point), finished = performance.now();
          assert(probe.legal && result.success && result.snapshot); assertNative(e);
          assert.equal(e.turnCount, root.state.turnCount + 1);
          values[side] = { installMs: installed - start, probeMs: probed - installed, commitMs: finished - probed, totalMs: finished - start };
          results[side] = stable(result); states[side] = full(e);
        }
        assert.equal(results.B, results.A); assert.equal(states.B, states.A);
        assert(handles.B.size <= 2048 && handles.B.coordinateCount <= 65536);
        parentPort.postMessage({ kind: 'PAIR', row: { players, gridSize: 15, turnCount: 128, mode, repeat, order, point: root.point,
          stateSha256: root.stateSha256, realRootTerritoryCache: true, A: values.A, B: values.B,
          ratio: values.A.totalMs / values.B.totalMs, savedMs: values.A.totalMs - values.B.totalMs,
          completeSnapshotAndStateEqual: true, resultSha256: sha(results.A), stateSha256After: sha(states.A), geometryStats: handles.B.stats } });
      }
    }
    parentPort.postMessage({ kind: 'DONE', expectedPairs: 24 });
  }
}
if (!isMainThread) {
  try { await runWorker(); } catch (error) { parentPort.postMessage({ kind: 'FAIL', error: { message: error.message, stack: error.stack } }); }
} else {
  const started = performance.now(), [mode, reportArg, journalArg, extraArg] = process.argv.slice(2);
  assert(Object.hasOwn(LIMITS, mode) && reportArg && journalArg && extraArg, 'mode report journal roots-directory|correctness-report required');
  const output = resolve(reportArg), journal = resolve(journalArg), extra = resolve(extraArg), maximumWallMs = LIMITS[mode];
  assert(output !== journal && !existsSync(output) && !existsSync(journal), 'Fresh output and journal paths required');
  if (mode === 'correctness') assert(!existsSync(extra), 'Fresh prepared-root directory required');
  await mkdir(dirname(journal), { recursive: true }); await writeFile(journal, '', { flag: 'wx' });
  if (mode === 'correctness') await mkdir(extra, { recursive: false });
  const report = { schema: 'lifeline-live-native-edge-geometry-screen-v1', mode, status: 'PREFLIGHT', maximumWallMs,
    command: [process.execPath, ...process.argv.slice(1)], cases: [], pairs: [], preparedRoots: [],
    productChanged: false, performanceAcceptance: false, strengthClaim: false,
    scope: ['Actual Controller-tagged native engine, unchanged legal enumeration/auto-skip/full snapshot.',
      'Node native-code proxy and Controller renderer method mocks; no browser/end-to-end or playing-strength claim.',
      'Cold/warm describe geometry cache only, not OS/JIT/module/browser cold start.',
      'Native direct playMove has no general exception rollback; only equivalence is tested for injected commit exceptions.'] };
  let hashes, writes = Promise.resolve(), worker;
  const writeErrors = [];
  try {
    const prepared = await inputs(mode, extra); hashes = prepared.hashes;
    report.sourceAndInputHashes = hashes; report.manifestSha256 = prepared.manifestSha256; report.gate = prepared.manifest.gate;
    if (mode === 'benefit') report.correctnessReceipt = { path: extra, sha256: hashes[extra] };
    worker = new Worker(new URL(import.meta.url), { workerData: prepared });
    await new Promise(done => {
      let settled = false;
      const finish = async (status, error) => {
        if (settled) return; settled = true; clearTimeout(timer); report.status = status; if (error) report.error = error;
        report.workerTerminationExitCode = await worker.terminate(); report.workerTerminated = true; done();
      };
      const timer = setTimeout(() => finish('TIMEOUT_INCOMPLETE'), Math.max(1, maximumWallMs - (performance.now() - started) - 2000));
      worker.on('message', message => {
        if (settled) return;
        if (message.kind === 'ROOT') {
          const root = message.root, path = resolve(extra, 'p' + root.state.playerCount + '-native-v3-real-root.json'), bytes = JSON.stringify(root, null, 2) + '\n';
          writes = writes.then(async () => { await writeFile(path, bytes, { flag: 'wx' }); report.preparedRoots.push({ players: root.state.playerCount, path, sha256: sha(bytes), bytes: Buffer.byteLength(bytes) }); }).catch(error => writeErrors.push(error.message));
        } else if (message.kind === 'CASE' || message.kind === 'PAIR' || message.kind === 'PROGRESS') {
          if (message.kind === 'CASE') report.cases.push(message.row);
          if (message.kind === 'PAIR') report.pairs.push(message.row);
          report.latestProgress = message.kind === 'PROGRESS' ? message : { kind: message.kind, count: report.cases.length + report.pairs.length };
          writes = writes.then(() => appendFile(journal, JSON.stringify(message) + '\n')).catch(error => writeErrors.push(error.message));
        } else if (message.kind === 'DONE') { report.expectedCompletion = message; finish('OBSERVATION_COMPLETE'); }
        else if (message.kind === 'FAIL') finish('FAIL_WORKER', message.error);
      });
      worker.on('error', error => finish('FAIL_WORKER', { message: error.message }));
      worker.on('exit', code => { if (!settled) finish('EARLY_WORKER_EXIT', { code }); });
    });
    await writes; assert.equal(writeErrors.length, 0, 'Incremental evidence write failed: ' + writeErrors.join('; '));
    await verifyHashes(hashes); report.sourcesUnchanged = true;
    if (report.status === 'OBSERVATION_COMPLETE' && mode === 'correctness') {
      assert.equal(report.cases.length, report.expectedCompletion.expectedCases); assert.equal(report.preparedRoots.length, 4);
      report.status = 'PASS_LIVE_NATIVE_GEOMETRY_CORRECTNESS_ONLY';
    } else if (report.status === 'OBSERVATION_COMPLETE') {
      assert.equal(report.pairs.length, 24);
      const summarize = rows => ({ pairs: rows.length, medianRatio: median(rows.map(row => row.ratio)), medianSavedMs: median(rows.map(row => row.savedMs)) });
      const cells = [3, 4, 5, 6].flatMap(players => ['cold', 'warm'].map(mode => {
        const rows = report.pairs.filter(row => row.players === players && row.mode === mode); assert.equal(rows.length, 3);
        return { players, mode, ...summarize(rows) };
      }));
      report.summary = { overall: summarize(report.pairs), cells };
      const gate = report.gate;
      report.potentialScreenPass = report.summary.overall.medianRatio >= gate.overallMedianRatioAtLeast
        && report.summary.overall.medianSavedMs >= gate.overallMedianSavedMsAtLeast
        && cells.every(cell => cell.medianRatio >= gate.eachPlayerModeMedianRatioAtLeast && cell.medianSavedMs >= gate.eachPlayerModeMedianSavedMsAtLeast);
      report.status = report.potentialScreenPass ? 'PASS_LIVE_NATIVE_GEOMETRY_POTENTIAL_ONLY' : 'REJECTED_BY_PREDECLARED_LIVE_GEOMETRY_GATE';
    }
  } catch (error) {
    report.status = 'FAIL_SOURCE_OR_EVIDENCE'; report.error = { message: error.message, stack: error.stack };
    if (worker && !report.workerTerminated) { report.workerTerminationExitCode = await worker.terminate(); report.workerTerminated = true; }
  }
  report.elapsedBeforeReportWriteMs = performance.now() - started;
  if (report.elapsedBeforeReportWriteMs >= maximumWallMs) report.status = 'FAIL_INTERNAL_BOUNDARY';
  report.journal = { path: journal, sha256: sha(await readFile(journal)) };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, cases: report.cases.length, pairs: report.pairs.length, elapsedBeforeReportWriteMs: report.elapsedBeforeReportWriteMs, summary: report.summary, error: report.error }));
  if (!report.status.startsWith('PASS_')) process.exitCode = 1;
}

