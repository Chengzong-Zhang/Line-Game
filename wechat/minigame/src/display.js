import { PRESENTATION_TOKENS, GEOMETRIC_SURFACE_PALETTE } from '../../../web/web前端/PresentationTokens.js';
const KEY = 'lifeline-wx-display-v1';
export const PLAYER_COLORS = Object.freeze(Object.fromEntries(
  Object.entries(GEOMETRIC_SURFACE_PALETTE).map(([player, color]) => [player, color.node])));
export const PLAYER_CONTRAST_COLORS = Object.freeze({
  BLACK: '#a9c8ff', WHITE: '#ffb8b1', PURPLE: '#d9c0ff', GREEN: '#9ce9bd', ORANGE: '#ffdaa7',
  CYAN: '#a0edf5', PINK: '#ffd0eb', BROWN: '#e8c8b2', LIME: '#d6ef9a', NAVY: '#c2ceff',
  GOLD: '#f7e3a0', TEAL: '#a4ead9', MAGENTA: '#efc2f4', SLATE: '#d8e3f4', CORAL: '#ffd0bf',
});
export const PLAYER_LABEL_KEYS = Object.freeze({ BLACK: 'black', WHITE: 'white', PURPLE: 'purple', GREEN: 'green', ORANGE: 'orange', CYAN: 'cyan', PINK: 'pink', BROWN: 'brown', LIME: 'lime', NAVY: 'navy', GOLD: 'gold', TEAL: 'teal', MAGENTA: 'magenta', SLATE: 'slate', CORAL: 'coral' });
export const DEFAULT_DISPLAY = Object.freeze({ territories: true, legalMoves: true, lastMove: true, coordinates: false, highContrast: false,
  presentation: Object.freeze({ ...PRESENTATION_TOKENS.defaults }) });

export function normalizeDisplay(value) {
  const flags = Object.fromEntries(Object.entries(DEFAULT_DISPLAY).filter(([key]) => key !== 'presentation')
    .map(([key, fallback]) => [key, typeof value?.[key] === 'boolean' ? value[key] : fallback]));
  const presentation = value?.presentation;
  return { ...flags, presentation: {
    decorationLevel: ['full', 'quiet', 'off'].includes(presentation?.decorationLevel) ? presentation.decorationLevel : 'full',
    motion: ['full', 'reduced'].includes(presentation?.motion) ? presentation.motion : 'full',
  } };
}
export function readDisplay(storage) {
  try { return normalizeDisplay(JSON.parse(storage.get(KEY) || '{}')); }
  catch (_) { return normalizeDisplay(); }
}
export function saveDisplay(storage, value) {
  const normalized = normalizeDisplay(value), raw = JSON.stringify(normalized);
  storage.set(KEY, raw);
  if (storage.get(KEY) !== raw) throw new Error('SAVE_WRITE_FAILED');
  return normalized;
}
