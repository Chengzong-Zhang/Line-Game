import test from 'node:test';
import assert from 'node:assert/strict';
import { sut, until, localScheduler, memoryStorage } from './helpers.mjs';
import { uiHarness } from './ui-harness.mjs';

test('the actual Mini library imports a verified topology replay without replacing the live game', async () => {
  const settings = sut.topologySettingsFor(sut.createTorusBoardDefinition({ width: 4, height: 4 }));
  const document = sut.createTopologyReplayDocument(settings, []);
  const h = uiHarness();
  try {
    await h.render();
    await h.app.session.newGame(5, 'human');
    const originalHash = h.app.session.stateHash;
    const source = `\n${JSON.stringify(document, null, 2)}\n`;
    h.clipboard = source;
    await h.tap('library');
    await h.tap('import-replay');
    await until(() => h.p.calls.read === 1
      && h.app.getButtons().some(button => button.id === 'import-replay' && !button.disabled));
    const entries = new sut.ReplayLibrary(h.p.storage).read().entries;
    assert.equal(entries.length, 1, `verified topology replay must reach the library, messages=${h.p.messages.join('|')}`);
    assert.equal(entries[0].payload.session.boardHash, settings.boardHash);
    assert.equal(entries[0].payload.sourceReplay, source);
    assert.equal(h.app.session.stateHash, originalHash, 'import preserves the complete live game');
    const verifiedWorker = h.workers.at(-1);
    h.p.choose = async () => 2;
    await h.tap(`saved-${entries[0].id}`);
    await until(() => h.p.calls.write === 1);
    assert.equal(h.clipboard, source, 'verified export preserves the original replay text byte for byte');
    assert.equal(h.workers.at(-1), verifiedWorker, 'a completed import keeps its verified Worker cache for the next file task');
    assert.equal(verifiedWorker.terminated, false);
    h.p.callbacks.hide();
    assert.equal(verifiedWorker.terminated, true, 'backgrounding still releases the idle Worker');
  } finally {
    h.app.dispose();
  }
});

test('a topology session reuses its scheduler-verified state when loading a validated save', async () => {
  const scheduler = localScheduler(), requests = [];
  const request = scheduler.request.bind(scheduler);
  scheduler.request = (...args) => { requests.push(args[0]); return request(...args); };
  const session = new sut.GameSession(scheduler, new sut.SaveStore(memoryStorage()));
  try {
    const settings = sut.topologySettingsFor(sut.createTorusBoardDefinition({ width: 4, height: 4 }));
    const result = await scheduler.request('STATE', { settings, actions: [] }, { epoch: 0 });
    assert.equal(await session.load(settings, [], { computedResult: result, expectedHash: result.stateHash,
      mode: 'human', paused: true, autoplay: false }), true);
    assert.deepEqual(requests, ['STATE'], 'loading a trusted complete result must not replay the same log twice');
    assert.equal(session.stateHash, result.stateHash);
    assert.equal(session.saveError, false);
  } finally { scheduler.cancel(); }
});

test('cancelling a pending Mini import preserves the live game and the replay library', async () => {
  const settings = sut.topologySettingsFor(sut.createTorusBoardDefinition({ width: 4, height: 4 }));
  const h = uiHarness();
  try {
    await h.render();
    await h.app.session.newGame(5, 'human');
    const originalHash = h.app.session.stateHash;
    await h.tap('library');
    await until(() => h.app.getButtons().some(button => button.id === 'import-replay' && !button.disabled));
    h.p.workerDelay = 100;
    h.clipboard = JSON.stringify(sut.createTopologyReplayDocument(settings, []));
    await h.tap('import-replay');
    await h.tap('cancel-file-task');
    await new Promise(resolve => setTimeout(resolve, 150));
    assert.equal(new sut.ReplayLibrary(h.p.storage).read().entries.length, 0);
    assert.equal(h.app.session.stateHash, originalHash);
    assert.equal(h.p.messages.some(message => /已导入|imported/i.test(message)), false);
  } finally { h.app.dispose(); }
});

test('a cold-library save accepts one request and cancellation rejects its late validation without locking the session', async () => {
  const h = uiHarness();
  let release;
  try {
    await h.render(); await h.app.session.newGame(5, 'human');
    await h.app.session.act({ type: 'move', point: [1, 0] });
    await h.tap('library');
    await until(() => h.app.getButtons().some(button => button.id === 'save-replay' && !button.disabled));
    const settings = sut.topologySettingsFor(sut.createTorusBoardDefinition({ width: 4, height: 4 }));
    new sut.ReplayLibrary(h.p.storage).save({ session: sut.createTopologyLocalGameSession(settings, []), mode: 'human', difficulty: 'normal' });
    const libraryBytes = () => new Map([...h.p.storage.map].filter(([key]) => key.startsWith('lifeline-wechat-library')));
    const before = libraryBytes(), originalHash = h.app.session.stateHash, scheduler = h.app.session.scheduler;
    const request = scheduler.request.bind(scheduler);
    let validations = 0;
    scheduler.request = async (...args) => {
      const result = await request(...args);
      if (args[0] === 'VALIDATE_SAVE') {
        validations++;
        await new Promise(resolve => { release = resolve; });
      }
      return result;
    };
    const button = h.app.getButtons().find(button => button.id === 'save-replay');
    h.app.tap(button.x + button.width / 2, button.y + button.height / 2);
    h.app.tap(button.x + button.width / 2, button.y + button.height / 2);
    await until(() => release);
    assert.equal(validations, 1, 'rapid repeated save taps share the visible in-flight task');
    assert.equal(h.app.session.busy, true);
    await h.tap('cancel-file-task'); release();
    await until(() => !h.app.session.busy);
    assert.deepEqual(libraryBytes(), before);
    assert.equal(h.app.session.stateHash, originalHash);
    assert.equal(h.p.messages.some(message => /已保存到我的棋谱/.test(message)), false);
    scheduler.request = request;
    await h.render(); await h.tap('save-replay');
    await until(() => h.p.messages.some(message => /已保存到我的棋谱/.test(message)));
    assert.equal(h.app.session.busy, false);
    assert.equal(new sut.ReplayLibrary(h.p.storage).read().entries.length, 2);
  } finally { release?.(); h.app.dispose(); }
});
