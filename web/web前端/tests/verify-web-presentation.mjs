import { PLAYER_PALETTE } from '../PlayerPalette.js';
import { formatPlayerName } from '../OnlineAppI18n.js';
import { GEOMETRIC_SURFACE_PALETTE } from '../PresentationTokens.js';
import assert from 'node:assert/strict';
import {
  PRESENTATION_STORAGE_KEY, applyPresentationTokens, loadPresentationPreferences,
  normalizePresentationPreferences, resolvePresentation, savePresentationPreferences,
} from '../WebPresentation.js';

assert.deepEqual(normalizePresentationPreferences(null), { decorationLevel: 'auto', motion: 'auto' });
assert.deepEqual(normalizePresentationPreferences({ decorationLevel: 'legacy', motion: false }), { decorationLevel: 'auto', motion: 'auto' });
assert.deepEqual(resolvePresentation({}, { reducedMotion: true, lowCost: true }), { decorationLevel: 'quiet', motion: 'reduced' });
assert.deepEqual(resolvePresentation({ decorationLevel: 'off', motion: 'reduced' }), { decorationLevel: 'off', motion: 'reduced' });
assert.deepEqual(resolvePresentation({ decorationLevel: 'full', motion: 'full' }, { reducedMotion: true, lowCost: true }), { decorationLevel: 'full', motion: 'full' });

const stored = new Map();
const storage = { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value) };
assert.equal(savePresentationPreferences({ decorationLevel: 'quiet', motion: 'reduced' }, storage), true);
assert.deepEqual(loadPresentationPreferences(storage), { decorationLevel: 'quiet', motion: 'reduced' });
stored.set(PRESENTATION_STORAGE_KEY, '{invalid');
assert.deepEqual(loadPresentationPreferences(storage), { decorationLevel: 'auto', motion: 'auto' });

const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
try {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Storage unavailable'); } });
  assert.deepEqual(loadPresentationPreferences(), { decorationLevel: 'auto', motion: 'auto' });
  assert.equal(savePresentationPreferences({}), false);
} finally {
  if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
  else delete globalThis.localStorage;
}

const variables = new Map();
applyPresentationTokens({ style: { setProperty: (key, value) => variables.set(key, value) } });
assert.equal(variables.get('--bg'), '#070d18');
assert.equal(variables.get('--panel'), '#0e1929');
assert.equal(variables.get('--accent-blue'), '#4aa8ff');
for (const player of ['blue', 'red', 'purple', 'green', 'orange', 'cyan', 'pink', 'brown', 'lime', 'navy', 'gold', 'teal', 'magenta', 'slate', 'coral']) {
  assert.match(variables.get(`--${player}`), /^#[0-9a-f]{6}$/i);
  assert.match(variables.get(`--${player}-deep`), /^#[0-9a-f]{6}$/i);
}
assert.equal(new Set([...variables.entries()].filter(([key]) => /^--(blue|red|purple|green|orange|cyan|pink|brown|lime|navy|gold|teal|magenta|slate|coral)$/.test(key)).map(([, value]) => value)).size, 15);
for (const [player, entry] of Object.entries(PLAYER_PALETTE)) {
  assert.equal(entry.color, GEOMETRIC_SURFACE_PALETTE[player].node);
  for (const language of ['zh', 'en']) for (const style of ['casual', 'academic']) {
    assert.notEqual(formatPlayerName(player, language, style), language === 'en' ? 'Unassigned' : '未分配');
  }
}
assert.equal(Object.keys(PLAYER_PALETTE).length, 15);
applyPresentationTokens(null);
console.log('verify-web-presentation: PASS (preferences, corrupt/blocked storage, system/low-cost resolution, shared CSS token mapping)');
