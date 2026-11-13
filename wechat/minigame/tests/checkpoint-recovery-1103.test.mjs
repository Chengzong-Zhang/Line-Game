import test from 'node:test';
import assert from 'node:assert/strict';
import { sut, memoryStorage, localScheduler, until } from './helpers.mjs';
import { createTopologySetup, useTopologyPreset, changeTopologyStarts, setTopologyRootAtVertex } from '../src/topology-setup.js';
import { uiHarness } from './ui-harness.mjs';

const prefix = 'lifeline-wechat-session-v1-';
function settings() {
  const setup = useTopologyPreset(createTopologySetup(), 'torus', { gridSize: 5, playerCount: 2 }).setup;
  return { gridSize: 5, playerCount: 2, startPlayer: 'BLACK', rulesVersion: 'surface-v1', boardDefinition: setup.definition };
}
const roles = { BLACK: 'human', WHITE: 'human' };
const firstMove = session => { const move = session.snapshot.legalMoves[0]; return move?.vertexId ?? move?.point ?? move; };
async function game(storage) {
  const scheduler = localScheduler(), store = new sut.SaveStore(storage), session = new sut.GameSession(scheduler, store);
  assert.equal(await session.newTopologyGame(settings(), 'human', 'simple', { controllers: roles }), true);
  return { scheduler, store, session };
}

test('one unreadable slot leaves the readable checkpoint available but blocks resuming or overwriting unknown progress', async () => {
  const storage = memoryStorage(), g = await game(storage), get = storage.get, before = new Map(storage.map);
  try {
    storage.get = key => { if (key === prefix + '1') throw Error('temporary read failure'); return get(key); };
    const record = new sut.SaveStore(storage).read();
    assert.equal(record.records.length, 1);
    assert.deepEqual(record.unreadable, [1]);
    assert.throws(() => new sut.SaveStore(storage).save(g.session.capture()), /SAVE_READ_FAILED/);
    assert.deepEqual(storage.map, before);
    const restored = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
    assert.equal(await restored.restore(), false);
    assert.equal(restored.restorePending, true);
    assert.equal(restored.error, 'SAVE_READ_FAILED');
    restored.resume();
    assert.ok(!restored.canPlay());
    storage.get = get;
    assert.equal(await restored.restore(), true);
    assert.equal(restored.stateHash, g.session.stateHash);
    restored.save();
    assert.equal(restored.saveError, false);
  } finally { g.scheduler.cancel(); }
});

test('temporary Worker failure cannot load an older valid checkpoint or let hide overwrite the latest move', async () => {
  const storage = memoryStorage(), g = await game(storage);
  try {
    const old = g.session.capture();
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const latestHash = g.session.stateHash, before = new Map(storage.map);
    const request = g.scheduler.request.bind(g.scheduler);
    for (const priorSnapshot of [false, true]) {
      const restored = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
      if (priorSnapshot) assert.equal(await restored.load(old.session.settings, old.session.actions,
        { ...old, save: false, autoplay: false }), true);
      let requests = 0, loads = 0, failedLatest = false;
      g.scheduler.request = (kind, ...args) => {
        if (kind === 'STATE') loads++;
        if (kind === 'VALIDATE_SAVE') {
          requests++;
          if (args[0].payload.session.actions.length === 1 && !failedLatest) {
            failedLatest = true; return Promise.reject(Error('WORKER_TIMEOUT'));
          }
        }
        return request(kind, ...args);
      };
      assert.equal(await restored.restore(), false);
      assert.equal(requests, 2, 'both stored slots are checked in isolation');
      assert.equal(failedLatest, true);
      assert.equal(loads, 0, 'must not load the older record after latest-slot validation fails');
      assert.equal(restored.restorePending, true);
      restored.resume();
      assert.ok(!restored.canPlay());
      assert.equal(await restored.act({ type: 'skip' }, true), false);
      restored.hide(); restored.show(); restored.save();
      assert.deepEqual(storage.map, before);
      assert.equal(await restored.restore(), true);
      assert.equal(restored.restorePending, false);
      assert.equal(restored.stateHash, latestHash);
      assert.equal(restored.actions.length, 1);
      restored.pause();
      assert.deepEqual(storage.map, before);
    }
  } finally { g.scheduler.cancel(); }
});

test('unknown latest slot cannot become an overwritten old branch after storage starts reading again', async () => {
  const storage = memoryStorage(), g = await game(storage);
  try {
    const old = g.session.capture();
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const latest = g.store.read().records[0], before = new Map(storage.map), get = storage.get;
    const restored = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
    await restored.load(old.session.settings, [], { ...old, save: false });
    storage.get = key => { if (key === prefix + latest.slot) throw Error('temporarily unavailable'); return get(key); };
    assert.equal(await restored.restore(), false);
    storage.get = get;
    restored.resume(); restored.pause();
    assert.equal(restored.save(), false);
    assert.deepEqual(storage.map, before);
    assert.equal(await restored.restore(), true);
    assert.equal(restored.stateHash, latest.payload.session.stateHash);
  } finally { g.scheduler.cancel(); }
});

test('any Worker load error on a valid ordinary game keeps the latest checkpoint protected', async () => {
  const storage = memoryStorage(), scheduler = localScheduler();
  const source = new sut.GameSession(scheduler, new sut.SaveStore(storage));
  try {
    await source.newGame(5, 'human');
    await source.act({ type: 'move', point: source.snapshot.legalMoves[0].point });
    const before = new Map(storage.map), request = scheduler.request.bind(scheduler);
    let calls = 0;
    scheduler.request = (kind, ...args) => kind === 'STATE' && ++calls === 1
      ? Promise.reject(Error('INTERNAL_ERROR')) : request(kind, ...args);
    const restored = new sut.GameSession(scheduler, new sut.SaveStore(storage));
    assert.equal(await restored.restore(), false);
    assert.equal(calls, 1);
    assert.equal(restored.restorePending, true);
    restored.pause();
    assert.deepEqual(storage.map, before);
    assert.equal(await restored.restore(), true);
    assert.equal(restored.stateHash, source.stateHash);
  } finally { scheduler.cancel(); }
});

test('unknown validation failures protect the latest topology record instead of declaring it damaged', async () => {
  const storage = memoryStorage(), g = await game(storage);
  try {
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const latest = g.store.read().records[0], before = new Map(storage.map);
    // Exercise a cold validation. The live game's exact verified Worker cache
    // can otherwise avoid invoking the deliberately failed rule operation.
    await g.scheduler.request('STATE', { settings: sut.settingsFor(5), actions: [] }, { epoch: 0 });
    const prototype = Object.getPrototypeOf(sut.restoreGame(g.session.settings)), play = prototype.playMove;
    prototype.playMove = () => { throw Error('TEMPORARY_RUNTIME_FAILURE'); };
    const restored = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
    try {
      const result = new sut.SaveStore(storage).read();
      assert.deepEqual(result.damaged, []);
      assert.deepEqual(result.unreadable, [latest.slot]);
      assert.equal(await restored.restore(), false);
    } finally { prototype.playMove = play; }
    restored.resume(); restored.pause();
    assert.deepEqual(storage.map, before);
    assert.equal(await restored.restore(), true);
    assert.equal(restored.stateHash, latest.payload.session.stateHash);
  } finally { g.scheduler.cancel(); }
});

test('tutorials and ordinary load calls cannot clear a pending recovery and auto-save a replacement', async () => {
  const storage = memoryStorage(), g = await game(storage);
  try {
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const before = new Map(storage.map), request = g.scheduler.request.bind(g.scheduler);
    g.scheduler.request = () => Promise.reject(Error('WORKER_TIMEOUT'));
    const restored = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
    assert.equal(await restored.restore(), false);
    g.scheduler.request = request;
    assert.equal(await restored.tutorialLevel(0), false);
    assert.equal(await restored.exitTutorial(), false);
    assert.equal(await restored.load(sut.settingsFor(5), []), false);
    assert.equal(restored.restorePending, true);
    restored.hide(); restored.show();
    assert.deepEqual(storage.map, before);
    assert.equal(await restored.restore(), true);
    assert.equal(restored.stateHash, g.session.stateHash);
  } finally { g.scheduler.cancel(); }
});

test('retry-reading UI restores the original game without creating or saving a new match', async () => {
  const storage = memoryStorage(), g = await game(storage);
  let h;
  try {
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const before = new Map(storage.map), get = storage.get;
    let writes = 0;
    const set = storage.set;
    storage.set = (key, value) => { if (key.startsWith(prefix)) writes++; set(key, value); };
    storage.get = key => { if (key.startsWith(prefix)) throw Error('temporarily unavailable'); return get(key); };
    h = uiHarness({ storage });
    await until(() => h.app.session.error === 'SAVE_READ_FAILED'); await h.render();
    assert.ok(h.texts.includes('重试读取'));
    assert.ok(!h.texts.includes('重试保存'));
    assert.equal(writes, 0);
    const states = [], request = h.app.session.scheduler.request.bind(h.app.session.scheduler);
    h.app.session.scheduler.request = (kind, payload, ...args) => {
      if (kind === 'VALIDATE_SAVE') states.push(payload.payload.session);
      return request(kind, payload, ...args);
    };
    storage.get = get;
    await h.tap('load-retry');
    await until(() => h.app.session.snapshot && !h.app.session.busy);
    assert.equal(h.app.session.stateHash, g.session.stateHash);
    assert.deepEqual(h.app.session.actions, g.session.actions);
    assert.equal(writes, 0);
    assert.deepEqual(new Map([...storage.map].filter(([key]) => key.startsWith(prefix))), before);
    assert.deepEqual(states.map(state => state.actions.length).sort(), [0, 1]);
  } finally { h?.app.dispose(); g.scheduler.cancel(); }
});

function rawRecord(payload, sequence = 1) {
  return JSON.stringify({ version: 1, sequence, payload, hash: sut.checksum({ sequence, payload }) });
}

test('legacy Unicode records retain the old character read limit and are never classified as damaged by a new byte limit', async () => {
  const g = await game(memoryStorage());
  try {
    const payload = g.session.capture(); payload.legacyNote = '汉'.repeat(710000);
    const raw = rawRecord(payload), storage = memoryStorage();
    assert.ok(raw.length < 2 * 1024 * 1024);
    assert.ok(Buffer.byteLength(raw) > 2 * 1024 * 1024);
    storage.set(prefix + '0', raw);
    const store = new sut.SaveStore(storage);
    assert.equal(store.read().records.length, 1);
    assert.deepEqual(store.read().damaged, []);
    assert.throws(() => store.save(payload), /SAVE_TOO_LARGE/);
    assert.equal(storage.get(prefix + '0'), raw);
  } finally { g.scheduler.cancel(); }
});

test('cached validation still returns fresh payloads and detects changed native bytes', async () => {
  const storage = memoryStorage(), g = await game(storage);
  try {
    const read = g.store.read(), expected = structuredClone(read.payload);
    read.payload.session.actions.push({ type: 'move', vertexId: 'tampered' });
    assert.deepEqual(g.store.read().payload, expected);
    const record = JSON.parse(storage.get(prefix + read.records[0].slot));
    record.payload.session.stateHash = 'tampered';
    record.hash = sut.checksum({ sequence: record.sequence, payload: record.payload });
    storage.set(prefix + read.records[0].slot, JSON.stringify(record));
    assert.equal(g.store.read().records.length, 0);
    assert.deepEqual(g.store.read().damaged, [read.records[0].slot]);
  } finally { g.scheduler.cancel(); }
});

test('a clock-only checkpoint writes updated duration once with no rule replay and restores it cold', async () => {
  const storage = memoryStorage(), scheduler = localScheduler();
  let now = 0;
  const session = new sut.GameSession(scheduler, new sut.SaveStore(storage), () => {},
    { clock: { now: () => now, schedule: () => null, cancel() {} } });
  try {
    await session.newTopologyGame({ ...settings(), turnTimerEnabled: true }, 'human', 'simple', { controllers: roles });
    await session.act({ type: 'move', vertexId: firstMove(session) });
    const prototype = Object.getPrototypeOf(sut.restoreGame(session.settings)), play = prototype.playMove, set = storage.set;
    let replayed = 0, writes = 0;
    prototype.playMove = function (...args) { replayed++; return play.apply(this, args); };
    storage.set = (...args) => { writes++; return set(...args); };
    try {
      now += 4500; session.hide();
      assert.equal(replayed, 0);
      assert.equal(writes, 1);
      session.show(); session.pause();
      assert.equal(writes, 1);
    } finally { prototype.playMove = play; storage.set = set; }
    const restored = new sut.GameSession(scheduler, new sut.SaveStore(storage));
    assert.equal(await restored.restore(), true);
    assert.equal(restored.clock.remaining(), 55500);
    assert.equal(restored.stateHash, session.stateHash);
  } finally { session.hide(); scheduler.cancel(); }
});

test('legacy full states migrate once to a compact second slot while keeping their original backup', async () => {
  const g = await game(memoryStorage()), storage = memoryStorage();
  try {
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const payload = g.session.capture(), raw = rawRecord(payload);
    storage.set(prefix + '0', raw);
    const restored = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
    assert.equal(await restored.restore(), true);
    restored.pause();
    assert.equal(storage.get(prefix + '0'), raw);
    assert.equal(JSON.parse(storage.get(prefix + '1')).payload.session.topologyState, undefined);
    const before = new Map(storage.map); restored.pause();
    assert.deepEqual(storage.map, before);
  } finally { g.scheduler.cancel(); }
});

test('legacy full states without an optional stateHash recover; changed complete-state fields and resource limits still fail', async () => {
  const g = await game(memoryStorage());
  try {
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const full = g.session.capture(), legacy = structuredClone(full);
    delete legacy.session.stateHash;
    assert.doesNotThrow(() => sut.validateSave(legacy));
    const storage = memoryStorage(); storage.set(prefix + '0', rawRecord(legacy));
    const restored = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
    assert.equal(await restored.restore(), true);
    assert.equal(restored.stateHash, g.session.stateHash);
    const mutations = [
      p => { p.session.topologyState.ruleState.historyHashes = []; },
      p => { p.session.topologyState.ruleState.startingVertices.BLACK = ['wrong']; },
      p => { p.session.topologyState.schemaVersion = 999; },
      p => { p.session.topologyState.boardHash = 'wrong'; },
      p => { p.session.schemaVersion = 999; },
      p => { p.session.boardHash = 'wrong'; },
      p => { p.session.topologyProtocolVersion = 'wrong'; },
      p => { p.session.actions = Array(3001).fill({ type: 'skip' }); },
    ];
    for (const mutate of mutations) {
      const p = structuredClone(legacy); mutate(p);
      assert.throws(() => sut.validateSave(p));
      const compact = structuredClone(p); delete compact.session.topologyState;
      compact.session.stateHash = 'wrong';
      assert.throws(() => sut.validateSave(compact));
    }
  } finally { g.scheduler.cancel(); }
});

test('compact restart preserves custom multi-roots, shuffled four-player order, all Superko history and the next legal action', async () => {
  let setup = useTopologyPreset(createTopologySetup(), 'torus', { gridSize: 7, playerCount: 4 }).setup;
  const shuffled = changeTopologyStarts(setup, { mode: 'random', playerCount: 4, random: () => .37 });
  assert.equal(shuffled.ok, true); setup = shuffled.setup;
  const occupied = new Set(Object.values(setup.compiled.definition.startingVertices).flat());
  const extra = setup.compiled.canonicalVertices.find(v => !v.sourceVertexIds.some(id => occupied.has(id)));
  const added = setTopologyRootAtVertex(setup, 'BLACK', extra.id);
  assert.equal(added.ok, true); setup = added.setup;
  const storage = memoryStorage(), scheduler = localScheduler();
  const session = new sut.GameSession(scheduler, new sut.SaveStore(storage));
  try {
    const turnOrder = ['PURPLE', 'BLACK', 'GREEN', 'WHITE'];
    const controllers = Object.fromEntries(turnOrder.map(p => [p, 'human']));
    await session.newTopologyGame({ gridSize: 7, playerCount: 4, startPlayer: 'PURPLE', turnOrder,
      rulesVersion: 'surface-v1', boardDefinition: setup.definition }, 'human', 'simple', { controllers });
    assert.ok(session.snapshot, session.error);
    for (let i = 0; i < 4; i++) assert.equal(await session.act({ type: 'move', vertexId: firstMove(session) }), true);
    const restored = new sut.GameSession(scheduler, new sut.SaveStore(storage));
    assert.equal(await restored.restore(), true);
    assert.deepEqual(restored.topologyState, session.topologyState);
    assert.deepEqual(restored.settings.turnOrder, turnOrder);
    assert.equal(restored.topologyState.ruleState.startingVertices.BLACK.length, 2);
    assert.deepEqual(restored.snapshot.legalMoves, session.snapshot.legalMoves);
    restored.resume();
    assert.equal(await restored.act({ type: 'move', vertexId: firstMove(restored) }), true);
  } finally { scheduler.cancel(); }
});

test('completely unreadable storage is not interpreted as an empty first launch', async () => {
  const scheduler = localScheduler(), storage = { get() { throw Error('read unavailable'); }, set() { assert.fail('must not write'); } };
  try {
    const session = new sut.GameSession(scheduler, new sut.SaveStore(storage));
    assert.equal(await session.restore(), false);
    assert.equal(session.error, 'SAVE_READ_FAILED');
    assert.equal(session.snapshot, null);
  } finally { scheduler.cancel(); }
});

test('compact checkpoints fit a simulated per-item quota and restore complete topology state in a new session', async () => {
  const source = await game(memoryStorage());
  try {
    assert.equal(await source.session.act({ type: 'move', vertexId: firstMove(source.session) }), true);
    const payload = source.session.capture(), fullBytes = Buffer.byteLength(JSON.stringify(payload));
    const compact = structuredClone(payload); delete compact.session.topologyState;
    const quota = Math.ceil((Buffer.byteLength(JSON.stringify(compact)) + fullBytes) / 2);
    const storage = memoryStorage(), set = storage.set;
    storage.set = (key, value) => { if (Buffer.byteLength(value) > quota) throw Error('quota exceeded'); set(key, value); };
    const store = new sut.SaveStore(storage); store.save(payload);
    const raw = [...storage.map.values()][0], saved = JSON.parse(raw);
    assert.ok(Buffer.byteLength(raw) < fullBytes);
    assert.equal(saved.payload.session.topologyState, undefined);
    const restored = new sut.GameSession(source.scheduler, new sut.SaveStore(storage));
    assert.equal(await restored.restore(), true);
    assert.equal(restored.stateHash, source.session.stateHash);
    assert.deepEqual(restored.actions, source.session.actions);
    assert.deepEqual(restored.topologyState, source.session.topologyState);
    restored.resume();
    assert.equal(await restored.act({ type: 'move', vertexId: firstMove(restored) }), true);
    const restarted = new sut.GameSession(source.scheduler, new sut.SaveStore(storage));
    assert.equal(await restarted.restore(), true);
    assert.equal(restarted.stateHash, restored.stateHash);
    const corrupt = JSON.parse([...storage.map.values()][0]);
    delete corrupt.payload.session.stateHash;
    assert.throws(() => sut.validateSave(corrupt.payload), /TOPOLOGY_STATE|SAVE_HASH/);
    corrupt.payload.session.stateHash = 'wrong';
    assert.throws(() => sut.validateSave(corrupt.payload), /TOPOLOGY_STATE|SAVE_HASH/);
  } finally { source.scheduler.cancel(); }
});

test('unchanged background checkpoints neither replay the whole game nor rewrite the save', async () => {
  const storage = memoryStorage(), g = await game(storage);
  try {
    for (let step = 0; step < 3; step++) await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const prototype = Object.getPrototypeOf(sut.restoreGame(g.session.settings)), play = prototype.playMove, set = storage.set;
    let replayed = 0, writes = 0;
    prototype.playMove = function (...args) { replayed++; return play.apply(this, args); };
    storage.set = (...args) => { writes++; return set(...args); };
    try {
      g.session.hide(); g.session.show(); g.session.resume(); g.session.pause();
      assert.equal(replayed, 0, 'a confirmed unchanged checkpoint must not replay history');
      assert.equal(writes, 0, 'background must not rewrite an identical checkpoint');
      assert.equal(g.session.saveError, false);
    } finally { prototype.playMove = play; storage.set = set; }
  } finally { g.scheduler.cancel(); }
});

test('half-written save recovers the last complete move, repairs the damaged slot, and survives another restart', async () => {
  const storage = memoryStorage(), g = await game(storage);
  try {
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const savedHash = g.session.stateHash, savedActions = structuredClone(g.session.actions), set = storage.set;
    let fail = true;
    storage.set = (key, value) => {
      if (fail && key.startsWith(prefix)) { set(key, value.slice(0, 30)); throw Error('simulated crash during write'); }
      set(key, value);
    };
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    assert.equal(g.session.saveError, true);
    const recovered = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
    assert.equal(await recovered.restore(), true);
    assert.equal(recovered.stateHash, savedHash);
    assert.deepEqual(recovered.actions, savedActions);
    assert.equal(recovered.error, 'RECOVERED_BACKUP');
    fail = false; recovered.save();
    assert.equal(recovered.saveError, false);
    assert.equal(new sut.SaveStore(storage).read().damaged.length, 0);
    const next = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
    assert.equal(await next.restore(), true);
    assert.equal(next.stateHash, savedHash);
  } finally { g.scheduler.cancel(); }
});

test('checkpoint deduplication cannot revive a newer position after undoing to an older payload', async () => {
  const storage = memoryStorage(), g = await game(storage);
  try {
    const initial = g.session.capture();
    await g.session.act({ type: 'move', vertexId: firstMove(g.session) });
    const seq = g.store.read().records[0].sequence;
    assert.ok(g.store.save(initial, { skipUnchanged: true }) > seq);
    const restored = new sut.GameSession(g.scheduler, new sut.SaveStore(storage));
    assert.equal(await restored.restore(), true);
    assert.equal(restored.actions.length, 0);
  } finally { g.scheduler.cancel(); }
});
