import { PRESENTATION_TOKENS, GEOMETRIC_SURFACE_PALETTE } from './PresentationTokens.js?v=20261114-geometric-space-r1';

export const PRESENTATION_STORAGE_KEY = 'lifeline-presentation-v1';

export function normalizePresentationPreferences(value = {}) {
  return {
    decorationLevel: ['auto', 'full', 'quiet', 'off'].includes(value?.decorationLevel) ? value.decorationLevel : 'auto',
    motion: ['auto', 'full', 'reduced'].includes(value?.motion) ? value.motion : 'auto',
  };
}

export function loadPresentationPreferences(storage) {
  try {
    return normalizePresentationPreferences(JSON.parse((storage ?? globalThis.localStorage)?.getItem(PRESENTATION_STORAGE_KEY) || '{}'));
  } catch {
    return normalizePresentationPreferences();
  }
}

export function savePresentationPreferences(preferences, storage) {
  try {
    const destination = storage ?? globalThis.localStorage;
    if (typeof destination?.setItem !== 'function') return false;
    destination.setItem(PRESENTATION_STORAGE_KEY, JSON.stringify(normalizePresentationPreferences(preferences)));
    return true;
  } catch {
    return false;
  }
}

export function resolvePresentation(preferences, { reducedMotion = false, lowCost = false } = {}) {
  const normalized = normalizePresentationPreferences(preferences);
  return {
    decorationLevel: normalized.decorationLevel === 'auto' ? (lowCost ? 'quiet' : 'full') : normalized.decorationLevel,
    motion: normalized.motion === 'auto' ? (reducedMotion ? 'reduced' : 'full') : normalized.motion,
  };
}

export function applyPresentationTokens(root = globalThis.document?.documentElement) {
  if (!root?.style) return;
  const { colors, fonts } = PRESENTATION_TOKENS;
  const variables = {
    bg: colors.background, 'bg-deep': colors.backgroundDeep,
    panel: colors.panel, 'panel-strong': colors.panelRaised,
    ink: colors.ink, 'ink-soft': colors.muted, line: colors.border,
    'accent-blue': colors.accent, 'accent-ink': colors.accentInk,
    'focus-ring': colors.focus, 'font-body': fonts.body,
    'font-heading': fonts.heading, 'font-mono': fonts.mono,
  };
  for (const player of Object.keys(GEOMETRIC_SURFACE_PALETTE)) {
    const name = player === 'BLACK' ? 'blue' : player === 'WHITE' ? 'red' : player.toLowerCase();
    variables[name] = GEOMETRIC_SURFACE_PALETTE[player].node;
    variables[`${name}-deep`] = GEOMETRIC_SURFACE_PALETTE[player].surface;
  }
  for (const [name, value] of Object.entries(variables)) root.style.setProperty(`--${name}`, value);
}

// Original latitude/longitude triangulation, isolated from the playable board.
// This static brand drawing has no input handlers or rule-state references.
export function drawBrandShell(canvas, presentation = {}, tokens = PRESENTATION_TOKENS) {
  const bounds = canvas.getBoundingClientRect();
  const width = Math.max(1, bounds.width);
  const height = Math.max(1, bounds.height);
  const scale = Math.min(2, globalThis.devicePixelRatio || 1);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(scale, scale);
  context.clearRect(0, 0, width, height);
  if (presentation.decorationLevel === 'off') return;
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width * 0.32, height * 0.38);
  const project = (latitude, longitude) => {
    const x = Math.cos(latitude) * Math.cos(longitude);
    const y = Math.sin(latitude);
    const z = Math.cos(latitude) * Math.sin(longitude);
    return { x: cx + radius * (x * 0.94 + z * 0.3), y: cy + radius * (y * 0.92 - z * 0.32), z };
  };
  context.strokeStyle = tokens.colors.border;
  context.lineWidth = 1;
  context.beginPath();
  context.ellipse(cx, cy, radius * 1.32, radius * 0.42, -0.35, 0, Math.PI * 2);
  context.stroke();
  context.beginPath();
  context.arc(cx, cy, radius * 1.18, -0.85, 1.8);
  context.stroke();
  for (let ring = 1; ring < 8; ring += 1) {
    const latitude = -Math.PI / 2 + ring * Math.PI / 8;
    for (let segment = 0; segment < 16; segment += 1) {
      const longitude = segment * Math.PI / 8;
      const a = project(latitude, longitude);
      const b = project(latitude, longitude + Math.PI / 8);
      const c = project(latitude + Math.PI / 8, longitude + Math.PI / 8);
      const front = (a.z + b.z + c.z) / 3 > -0.15;
      context.strokeStyle = front ? '#365f86' : '#1a3047';
      context.fillStyle = front && (ring + segment) % 4 === 0 ? '#142c43' : 'transparent';
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.lineTo(c.x, c.y);
      context.closePath();
      if (front) context.fill();
      context.stroke();
    }
  }
  const path = [project(-0.7, 0.8), project(-0.3, 1.2), project(0.1, 1.6), project(0.5, 1.2)];
  context.strokeStyle = tokens.colors.accent;
  context.lineWidth = 2;
  context.beginPath();
  path.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
  context.stroke();
  for (const point of path) {
    context.beginPath();
    context.arc(point.x, point.y, 3, 0, Math.PI * 2);
    context.fillStyle = tokens.colors.focus;
    context.fill();
  }
  if (presentation.decorationLevel === 'quiet') return;
  context.strokeStyle = tokens.colors.borderStrong;
  for (let tick = 0; tick < 40; tick += 1) {
    const angle = tick * Math.PI / 20;
    const outer = radius * 1.35;
    const inner = outer - (tick % 5 === 0 ? 7 : 3);
    context.beginPath();
    context.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    context.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
    context.stroke();
  }
}
