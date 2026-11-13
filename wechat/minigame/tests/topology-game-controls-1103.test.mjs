import test from 'node:test';
import assert from 'node:assert/strict';
import { uiHarness } from './ui-harness.mjs';
import { sut, until, memoryStorage } from './helpers.mjs';
import { createTopologySetup, useTopologyPreset } from '../src/topology-setup.js';
import { toScreen } from '../src/board.js';
import { errorText, TEXT } from '../src/i18n.js';

async function start(h, topology) {
  await until(() => h.app.session.snapshot && !h.app.session.busy);
  if (topology) {
    const result = useTopologyPreset(createTopologySetup(), 'torus', { gridSize: 5, playerCount: 2 });
    assert.equal(result.ok, true);
    await h.app.session.newTopologyGame({ gridSize: 5, playerCount: 2, startPlayer: 'BLACK',
      rulesVersion: 'surface-v1', boardDefinition: result.setup.definition }, 'human', 'simple',
    { controllers: { BLACK: 'human', WHITE: 'human' } });
  } else await h.app.session.newGame(5, 'human', 'simple', 2);
  await h.render();
}

async function select(h, topology, point) {
  const layout = h.app.getLayout();
  const screen = topology ? null : toScreen(point, layout);
  const p = topology ? layout.copiesByCanonicalVertex.get(point)[0] : { x: screen[0], y: screen[1] };
  assert.ok(p, 'point is drawn');
  h.p.callbacks.start({ touches: [{ clientX: p.x, clientY: p.y }] });
  h.p.callbacks.end({ touches: [], changedTouches: [{ clientX: p.x, clientY: p.y }] });
  await h.render();
}

for (const topology of [false, true]) {
  test(`${topology ? 'topology' : 'triangle'} keeps reset and resign visible after an actual save write failure`, async () => {
    const storage = memoryStorage(), originalSet = storage.set;
    let fail = false;
    storage.set = (key, value) => {
      if (fail && key.startsWith('lifeline-wechat-session-v1-')) throw Error('storage full');
      originalSet(key, value);
    };
    const h = uiHarness({ storage, width: 320, height: 568 });
    try {
      await start(h, topology); fail = true;
      const move = h.app.session.snapshot.legalMoves[0];
      await select(h, topology, topology ? move.vertexId ?? move.point ?? move : move.point ?? move);
      await h.tap('confirm'); await until(() => !h.app.session.busy); await h.render();
      assert.equal(h.app.session.actions.length, 1);
      assert.equal(h.app.session.saveError, true);
      const buttons = ['resign', 'new-game', 'save-retry'].map(id => h.app.getButtons().find(b => b.id === id));
      assert.ok(buttons.every(b => b && !b.disabled), 'saving failure must not remove the match controls');
      assert.ok(buttons.every(b => b.y >= 0 && b.y + b.height <= 568));
      assert.ok(buttons[2].y >= buttons[0].y + buttons[0].height, 'save retry has a separate row');
      assert.ok(!h.app.getButtons().some(b => b.id.startsWith('emote-')), 'retry row is not covered by emotes');
      fail = false; await h.tap('save-retry');
      assert.equal(h.app.session.saveError, false);
      await h.tap('resign'); await until(() => h.app.session.snapshot.gameOver && !h.app.session.busy);
      await h.tap('new-game'); await until(() => !h.app.session.snapshot.gameOver && !h.app.session.busy);
    } finally { h.app.dispose(); }
  });
}

test('an occupied topology tap leaves the turn playable for a corrected move', async () => {
  const h = uiHarness();
  try {
    await start(h, true);
    const hash = h.app.session.stateHash, player = h.app.session.snapshot.currentPlayer;
    const root = h.app.session.snapshot.initialPositions[player];
    await select(h, true, root);
    await h.tap('confirm'); await until(() => !h.app.session.busy); await h.render();
    assert.equal(h.app.session.error, 'INVALID_MOVE');
    assert.equal(h.app.session.stateHash, hash);
    assert.equal(h.app.session.actions.length, 0);
    assert.equal(h.app.session.paused, false, 'a rejected user placement is not a suspended computation');
    assert.equal(h.app.session.canPlay(), true);
    assert.ok(h.app.getButtons().find(b => b.id === 'resign' && !b.disabled));
    const move = h.app.session.snapshot.legalMoves[0];
    await select(h, true, move.vertexId ?? move.point ?? move);
    await h.tap('confirm'); await until(() => !h.app.session.busy);
    assert.equal(h.app.session.actions.length, 1);
    assert.equal(h.app.session.error, null);
  } finally { h.app.dispose(); }
});

test('Worker faults and invalid AI output still suspend the match without committing a move', async () => {
  for (const [code, fromAI] of [['WORKER_BROKEN', false], ['INVALID_MOVE', true]]) {
    const h = uiHarness();
    try {
      await start(h, true);
      const session = h.app.session, hash = session.stateHash;
      const original = session.scheduler.request.bind(session.scheduler);
      session.scheduler.request = (kind, ...args) => kind === 'APPLY' ? Promise.reject(Error(code)) : original(kind, ...args);
      assert.equal(await session.act({ type: 'move', vertexId: session.snapshot.legalMoves[0] }, fromAI), false);
      assert.equal(session.paused, true);
      assert.equal(session.busy, false);
      assert.equal(session.stateHash, hash);
      assert.equal(session.actions.length, 0);
    } finally { h.app.dispose(); }
  }
});

test('typed Worker errors retain their stable code and user-facing topology input errors are specific', async () => {
  const prototype = Object.getPrototypeOf(sut.restoreGame(sut.settingsFor(5))), original = prototype.getSnapshot;
  try {
    prototype.getSnapshot = () => { const error = Error('implementation details'); error.code = 'LIMIT_EXCEEDED'; throw error; };
    const result = await sut.handleWorkerMessage({ id: 90001, kind: 'STATE', payload: { settings: sut.settingsFor(5), actions: [] }, context: {} });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'LIMIT_EXCEEDED');
    assert.ok(!JSON.stringify(result).includes('implementation details'));
  } finally { prototype.getSnapshot = original; }
  for (const language of ['zh', 'en']) {
    assert.equal(errorText('INVALID_TOPOLOGY_VERTEX', TEXT[language]), TEXT[language].invalid);
    assert.equal(errorText('LIMIT_EXCEEDED', TEXT[language]), TEXT[language].topologyLimit);
    assert.ok(errorText('UNEXPECTED_COMPUTE', TEXT[language]).includes('UNEXPECTED_COMPUTE'));
  }
});
