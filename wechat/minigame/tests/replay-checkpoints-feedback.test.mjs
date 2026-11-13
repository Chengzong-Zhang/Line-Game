import test from 'node:test';
import assert from 'node:assert/strict';
import { sut, plain } from './helpers.mjs';
Error.stackTraceLimit = 0;
const message = (settings, actions, cursor) => ({ kind: 'REPLAY_STEP', payload: { settings, actions, cursor }, context: {} });
function actionsFor(settings, count) {
  const engine = sut.restoreGame(settings), actions = [];
  for (let turn = 0; turn < count && !engine.gameOver; turn++) {
    const moves = engine.getLegalMoves();
    if (!moves.length) break;
    const move = moves[(turn * 7 + 3) % moves.length];
    const action = engine.isTopologyBoard ? { type: 'move', vertexId: move.vertexId }
      : { type: 'move', point: [...move.point] };
    assert.equal(sut.applyAction(engine, action).success, true);
    actions.push(action);
  }
  return actions;
}

test('native random replay seeks reuse complete checkpoints and reproduce fresh results', async () => {
  const settings = sut.settingsFor(9, 2), actions = actionsFor(settings, 32);
  assert.ok(actions.length >= 24);
  const run = sut.createTaskRuntime();
  await run(message(settings, actions, 24));
  const original = sut.GameEngine.prototype.playMove;
  let played = 0;
  sut.GameEngine.prototype.playMove = function (...args) { played++; return original.apply(this, args); };
  try {
    const rewind = await run(message(settings, actions, 23));
    assert.ok(played <= 16, `rewind must resume a nearby checkpoint, played ${played} actions`);
    const expected = await sut.createTaskRuntime()(message(settings, actions, 23));
    assert.deepEqual(rewind, expected);
    played = 0;
    await run(message(settings, actions, 24));
    assert.equal(played, 1, 'next replay step applies exactly one new action');
  } finally { sut.GameEngine.prototype.playMove = original; }
  for (const cursor of [0, actions.length, 10, 1, 18, actions.length - 1]) {
    assert.deepEqual(await run(message(settings, actions, cursor)), await sut.createTaskRuntime()(message(settings, actions, cursor)));
  }
});

test('native checkpoint branches, rejected actions and settings changes stay isolated', async () => {
  const settings = sut.settingsFor(9, 3), actions = actionsFor(settings, 30), run = sut.createTaskRuntime();
  await run(message(settings, actions, actions.length));
  const branch = [...plain(actions.slice(0, 19)), { type: 'skip' }];
  const inputs = [message(settings, actions, 19), message(settings, branch, branch.length),
    { kind: 'STATE', payload: { settings, actions } },
    message(settings, actions, 5), message({ ...settings, rulesVersion: 'territory-v2' }, actions, 10)];
  for (const input of inputs) assert.deepEqual(await run(input), await sut.createTaskRuntime()(plain(input)));
  await assert.rejects(async () => run(message(settings, [{ type: 'move', point: [99, 99] }], 1)), /INVALID_POINT/);
  assert.deepEqual(await run(message(settings, actions, 20)), await sut.createTaskRuntime()(message(settings, actions, 20)));
});

test('native complete topology checkpoints preserve paths, history, score and effects', async () => {
  for (const preset of ['sphere', 'torus', 'klein-bottle', 'cylinder']) {
    const settings = sut.topologySettingsFor(sut.createSurfacePreset(preset, { gridSize: 7 }));
    const actions = actionsFor(settings, 10), run = sut.createTaskRuntime();
    assert.ok(actions.length > 2);
    for (const cursor of [actions.length, 0, 2, 1, actions.length - 1, actions.length]) {
      const input = message(settings, actions, cursor);
      assert.deepEqual(await run(input), await sut.createTaskRuntime()(plain(input)));
    }
  }
});

test('native sparse replay prefixes cannot inherit a same-length valid checkpoint', async () => {
  const settings = sut.settingsFor(7, 2), actions = actionsFor(settings, 2), run = sut.createTaskRuntime();
  await run({ kind: 'STATE', payload: { settings, actions }, context: {} });
  await assert.rejects(async () => run({ kind: 'STATE', payload: { settings, actions: Array(2) }, context: {} }), /INVALID_ACTION/);
  assert.deepEqual(await run(message(settings, actions, 1)), await sut.createTaskRuntime()(message(settings, actions, 1)));
});

test('native oversized histories obey a small cache budget and preserve fresh replay', async () => {
  const settings = sut.settingsFor(9, 2), actions = actionsFor(settings, 32);
  const expected = sut.ruleView(sut.restoreGame(settings, actions));
  const bytes = JSON.stringify(sut.restoreGame(settings, actions)._captureReplayState(), (_key, value) => value instanceof Map ? [...value] : value instanceof Set ? [...value] : value).length * 2;
  const budget = 8 * 1024;
  assert.ok(bytes > budget, 'fixture history must exceed the explicit test budget');
  const run = sut.createTaskRuntime({ checkpointBudgetBytes: budget });
  const input = { kind: 'STATE', payload: { settings, actions }, context: {} };
  assert.deepEqual(await run(input), expected);
  const original = sut.GameEngine.prototype.playMove;
  let played = 0;
  sut.GameEngine.prototype.playMove = function (...args) { played++; return original.apply(this, args); };
  try {
    assert.deepEqual(await run(input), expected);
    assert.equal(played, actions.length, 'an oversized live engine must not remain in the reusable cache');
  } finally { sut.GameEngine.prototype.playMove = original; }
  for (const cursor of [0, 16, actions.length, 2]) {
    assert.deepEqual(await run(message(settings, actions, cursor)), await sut.createTaskRuntime()(message(settings, actions, cursor)));
  }
});
