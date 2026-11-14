import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDisplay, readDisplay, saveDisplay, PLAYER_COLORS } from '../src/display.js';
import { drawPresentationBackdrop, drawSphereGeometry } from '../src/presentation-ui.js';
import { MINI_THEME } from '../../../web/web前端/PresentationTokens.js';
import { memoryStorage, until } from './helpers.mjs';
import { uiHarness } from './ui-harness.mjs';

test('old and malformed display preferences gain isolated, validated presentation defaults', () => {
  const old = normalizeDisplay({ territories: false, highContrast: true });
  assert.equal(old.territories, false); assert.equal(old.highContrast, true);
  assert.deepEqual(old.presentation, { decorationLevel: 'full', motion: 'full' });
  const invalid = normalizeDisplay({ presentation: { decorationLevel: 'dense', motion: null } });
  assert.deepEqual(invalid.presentation, old.presentation);
  old.presentation.motion = 'reduced';
  assert.equal(normalizeDisplay().presentation.motion, 'full');
  const storage = memoryStorage();
  storage.set('lifeline-wx-display-v1', 'broken');
  assert.deepEqual(readDisplay(storage).presentation, { decorationLevel: 'full', motion: 'full' });
  const saved = saveDisplay(storage, { ...invalid, presentation: { decorationLevel: 'quiet', motion: 'reduced' } });
  assert.deepEqual(readDisplay(storage), saved);
});

test('decorative geometry is static, drawing-only and completely absent with decorations off', () => {
  const commands = [];
  const ctx = new Proxy({}, { get: (_, key) => (...args) => commands.push([key, ...args]), set: () => true });
  drawPresentationBackdrop(ctx, 320, 568, { decorationLevel: 'off' });
  drawSphereGeometry(ctx, 100, 100, 32, { decorationLevel: 'off' });
  assert.equal(commands.length, 0);
  drawPresentationBackdrop(ctx, 320, 568, { decorationLevel: 'quiet' });
  drawSphereGeometry(ctx, 100, 100, 32, { decorationLevel: 'quiet' });
  assert.ok(commands.some(([name]) => name === 'stroke'));
  assert.ok(commands.every(([, ...args]) => args.every(value => typeof value !== 'number' || Number.isFinite(value))));
  assert.equal(MINI_THEME.background, '#070d18');
  assert.equal(Object.keys(PLAYER_COLORS).length, 15);
});

test('native display controls persist each decoration and motion choice without changing the match', async () => {
  for (const language of ['zh', 'en']) for (const [width, height, top] of [[320, 568, 64], [390, 844, 88]]) {
    const storage = memoryStorage(), h = uiHarness({ storage, language, width, height, top });
    try {
      await until(() => h.app.session.snapshot && !h.app.session.busy);
      const hash = h.app.session.stateHash;
      await h.tap('display-open');
      const controls = h.app.getButtons();
      for (const control of controls.filter(item => item.id.startsWith('display-'))) {
        assert.ok(control.height >= 44, control.id);
        assert.ok(control.x >= 0 && control.x + control.width <= width, control.id);
        assert.ok(control.y >= top && control.y + control.height <= height - 24, control.id);
      }
      for (const [i, a] of controls.entries()) for (const b of controls.slice(i + 1)) {
        assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
          `${a.id} overlaps ${b.id}`);
      }
      for (const level of ['quiet', 'off', 'full']) {
        await h.tap('display-decoration');
        assert.equal(readDisplay(storage).presentation.decorationLevel, level);
      }
      await h.tap('display-motion');
      assert.equal(readDisplay(storage).presentation.motion, 'reduced');
      await h.tap('display-legalMoves');
      assert.equal(readDisplay(storage).legalMoves, false);
      assert.equal(readDisplay(storage).presentation.motion, 'reduced');
      assert.equal(h.app.session.stateHash, hash);
      await h.tap('display-back'); await h.tap('cabin-close');
      assert.equal(h.app.getScene(), 'game'); assert.ok(h.app.getLayout());
      assert.equal(h.app.session.stateHash, hash);
    } finally { h.app.dispose(); }
  }
});
