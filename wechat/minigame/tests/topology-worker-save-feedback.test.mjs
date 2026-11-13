import test from 'node:test';
import assert from 'node:assert/strict';
import { sut, plain, wireClone, memoryStorage, fakeWorker } from './helpers.mjs';
Error.stackTraceLimit = 0;

function topologyPayload() {
  const settings = sut.topologySettingsFor(sut.createTorusBoardDefinition({ width: 4, height: 4 }));
  return { session: sut.createTopologyLocalGameSession(settings, []), mode: 'human', difficulty: 'normal' };
}

function scheduler() {
  const run = sut.createTaskRuntime();
  return new sut.ComputeScheduler(() => {
    const worker = fakeWorker();
    worker.postMessage = async message => {
      try {
        const result = await run(plain(message), progress => worker.receive({
          type: 'PROGRESS', id: message.id, context: message.context, progress,
        }));
        worker.receive({ id: message.id, context: message.context, ok: true, result: plain(result) });
      } catch (error) { worker.receive({ id: message.id, context: message.context, ok: false, error: error.message }); }
    };
    return worker;
  });
}

test('only a matching actual Worker response authorizes complete topology persistence', async () => {
  const payload = topologyPayload(), compute = scheduler();
  try {
    const result = await compute.request('VALIDATE_SAVE', { payload }, { epoch: 1 });
    assert.throws(() => sut.trustComputedSave(payload, plain(result)), /UNVERIFIED_COMPUTE_RESULT/);
    sut.trustComputedSave(payload, result);
    assert.equal(sut.validateSave(payload), payload);
    for (const field of ['boardHash', 'topologyProtocolVersion', 'schemaVersion']) {
      const changed = plain(payload);
      changed.session[field] = 'forged';
      assert.throws(() => sut.trustComputedSave(changed, result), /UNVERIFIED_COMPUTE_RESULT/);
    }
    const changed = plain(payload);
    changed.session.actions.push({ type: 'skip', player: 'BLACK' });
    assert.throws(() => sut.trustComputedSave(changed, result), /UNVERIFIED_COMPUTE_RESULT/);
    const corrupted = plain(payload);
    corrupted.session.stateHash = 'sha256:' + '0'.repeat(64);
    await assert.rejects(compute.request('VALIDATE_SAVE', { payload: corrupted }, { epoch: 2 }), /TOPOLOGY_STATE_MISMATCH/);
    delete corrupted.session.topologyState;
    await assert.rejects(compute.request('VALIDATE_SAVE', { payload: corrupted }, { epoch: 3 }), /TOPOLOGY_STATE_MISMATCH/);
    const oldHeader = plain(payload);
    delete oldHeader.session.stateHash;
    delete oldHeader.session.topologyProtocolVersion;
    const oldResult = await compute.request('VALIDATE_SAVE', { payload: oldHeader }, { epoch: 4 });
    sut.trustComputedSave(oldHeader, oldResult);
    assert.equal(sut.validateSave(oldHeader), oldHeader);
  } finally { compute.cancel(); }
});

test('legacy topology libraries validate asynchronously and preserve lazy migration without a second replay', async () => {
  const payload = topologyPayload(), storage = memoryStorage(), compute = scheduler();
  const entry = { payload, savedAt: 1, id: sut.checksum({ settings: payload.session.settings,
    actions: payload.session.actions, mode: payload.mode, difficulty: payload.difficulty }) };
  const record = { version: 1, sequence: 1, entries: [entry] };
  record.hash = sut.checksum({ sequence: record.sequence, entries: record.entries });
  storage.set('lifeline-wechat-library-v1-0', JSON.stringify(record));
  const library = new sut.ReplayLibrary(storage);
  try {
    let calls = 0;
    const validate = value => { calls++; return compute.request('VALIDATE_SAVE', { payload: value }, { epoch: calls }); };
    assert.equal((await library.readAsync(validate)).entries.length, 1);
    await library.readAsync(validate);
    assert.equal(calls, 1);
    const result = await validate(payload);
    sut.trustComputedSave(payload, result);
    library.save(payload);
    assert.equal(library.read().entries.length, 1);
    assert.ok(storage.get('lifeline-wechat-library-v1-0'), 'first migration retains the old backup');
  } finally { compute.cancel(); }
});

test('cold topology slots and libraries use async validation, detect changed bytes and retry temporary failures', async () => {
  const payload = topologyPayload(), storage = memoryStorage(), compute = scheduler();
  try {
    const store = new sut.SaveStore(storage);
    store.save(payload);
    const cold = new sut.SaveStore(storage);
    let calls = 0;
    const validate = value => { calls++; return compute.request('VALIDATE_SAVE', { payload: value }, { epoch: calls }); };
    assert.equal((await cold.readAsync(validate)).payload.session.stateHash, payload.session.stateHash);
    await cold.readAsync(validate);
    assert.equal(calls, 1);
    const failed = new sut.SaveStore(storage);
    await assert.rejects(failed.readAsync(() => Promise.reject(new Error('WORKER_ERROR'))), /SAVE_READ_FAILED/);
    assert.ok((await failed.readAsync(validate)).payload);
    const changing = new sut.SaveStore(storage);
    await assert.rejects(changing.readAsync(async value => {
      const result = await validate(value);
      storage.set('lifeline-wechat-session-v1-0', 'changed');
      return result;
    }), /SAVE_READ_FAILED/);

    const libraryStorage = memoryStorage();
    new sut.ReplayLibrary(libraryStorage).save(payload);
    const library = new sut.ReplayLibrary(libraryStorage);
    assert.equal((await library.readAsync(validate)).entries.length, 1);
    const before = calls;
    await library.readAsync(validate);
    assert.equal(calls, before);
    const broken = new sut.ReplayLibrary(libraryStorage);
    await assert.rejects(broken.readAsync(() => Promise.reject(new Error('WORKER_ERROR'))), /WORKER_ERROR/);
    assert.equal((await broken.readAsync(validate)).entries.length, 1);
  } finally { compute.cancel(); }
});

test('native imports seed exact state and export the verified source without duplicate rule replay', async () => {
  const settings = topologyPayload().session.settings;
  const document = sut.createTopologyReplayDocument(settings, []), text = JSON.stringify(document);
  const run = sut.createTaskRuntime();
  const imported = await run({ kind: 'IMPORT_REPLAY', payload: { text }, context: {} });
  assert.equal(imported.session.stateHash, document.finalState.stateHash);
  const exported = await run({ kind: 'EXPORT_REPLAY', payload: {
    settings: imported.settings, actions: imported.actions, sourceReplay: text,
  }, context: {} });
  assert.deepEqual(exported, document);
  const altered = plain(document);
  altered.finalState.stateHash = 'sha256:' + '0'.repeat(64);
  await assert.rejects(async () => run({ kind: 'IMPORT_REPLAY', payload: { text: JSON.stringify(altered) }, context: {} }), /TOPOLOGY_STATE_MISMATCH/);
  delete altered.finalState.topologyState;
  await assert.rejects(async () => run({ kind: 'IMPORT_REPLAY', payload: { text: JSON.stringify(altered) }, context: {} }), /TOPOLOGY_STATE_MISMATCH/);
  delete altered.finalState.stateHash;
  await assert.rejects(async () => run({ kind: 'IMPORT_REPLAY', payload: { text: JSON.stringify(altered) }, context: {} }), /REPLAY_INVALID/);
});

test('opening an already verified topology save reuses only its exact complete action prefix', async () => {
  const settings = topologyPayload().session.settings, engine = sut.restoreGame(settings), actions = [];
  for (let index = 0; index < 4 && !engine.gameOver; index++) {
    const action = { type: 'move', player: engine.currentPlayer, vertexId: engine.getLegalMoves()[0].vertexId };
    assert.equal(sut.applyAction(engine, action).success, true);
    actions.push(action);
  }
  const document = sut.createTopologyReplayDocument(settings, actions), run = sut.createTaskRuntime();
  const imported = await run({ kind: 'IMPORT_REPLAY', payload: { text: JSON.stringify(document) }, context: {} });
  const payload = { session: imported.session, mode: 'human', difficulty: 'normal' };
  const prototype = Object.getPrototypeOf(engine), play = prototype.playMove;
  let played = 0;
  prototype.playMove = function (...args) { played++; return play.apply(this, args); };
  try {
    const checked = await run({ kind: 'VALIDATE_SAVE', payload: { payload }, context: {} });
    assert.equal(played, 0, 'the exact previously rules-checked complete prefix is reused');
    assert.equal(checked.stateHash, imported.stateHash);
    const exported = await run(wireClone({ kind: 'EXPORT_REPLAY', payload: {
      settings, actions, sourceReplay: JSON.stringify(document),
    }, context: {} }));
    assert.deepEqual(exported, document);
    assert.equal(played, 0, 'native IPC object-key ordering preserves exact prefix reuse');
    const changed = plain(payload);
    changed.session.actions[0].vertexId = 'unknown-vertex';
    await assert.rejects(async () => run({ kind: 'VALIDATE_SAVE', payload: { payload: changed }, context: {} }), /INVALID_TOPOLOGY_VERTEX/);
    const again = await run({ kind: 'VALIDATE_SAVE', payload: { payload }, context: {} });
    assert.equal(again.stateHash, imported.stateHash);
  } finally { prototype.playMove = play; }
});

test('file progress keeps an idle watchdog alive while retaining the absolute limit', async () => {
  const workers = [];
  const compute = new sut.ComputeScheduler(() => { const worker = fakeWorker(); workers.push(worker); return worker; },
    { timeoutMs: 80, fileTimeoutMs: 180 });
  const pending = compute.request('IMPORT_REPLAY', { text: '{}' }, { epoch: 1 });
  const rejection = assert.rejects(pending, /COMPUTE_TIMEOUT/);
  const timer = setInterval(() => {
    const worker = workers[0], message = worker.sent[0];
    worker.receive({ type: 'PROGRESS', id: message.id, context: message.context, progress: { completed: 0, total: 1 } });
  }, 20);
  try { await rejection; assert.equal(workers[0].terminated, true); }
  finally { clearInterval(timer); compute.cancel(); }
});
