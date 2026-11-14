import { PRESENTATION_TOKENS } from './PresentationTokens.js?v=20261114-geometric-space-r1';

// Presentation options never enter an engine, board projection or hit table.
export function normalizeBoardPresentation(value = {}) {
  value = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const decorationLevel = ['full', 'quiet', 'off'].includes(value.decorationLevel)
    ? value.decorationLevel : PRESENTATION_TOKENS.defaults.decorationLevel;
  return {
    decorationLevel,
    motion: value.motion === 'reduced' || value.reducedMotion === true ? 'reduced' : 'full',
  };
}

export function drawBoardDrafting(ctx, rect, presentation = {}, { orbital = false } = {}) {
  const { decorationLevel } = normalizeBoardPresentation(presentation);
  if (decorationLevel === 'off') return;
  const { x = 0, y = 0, width, height } = rect;
  const inset = Math.min(18, width * 0.04, height * 0.04);
  const left = x + inset, right = x + width - inset;
  const top = y + inset, bottom = y + height - inset;
  ctx.save();
  ctx.strokeStyle = PRESENTATION_TOKENS.board.decoration;
  ctx.lineWidth = 1;
  ctx.globalAlpha = decorationLevel === 'full' ? 0.5 : 0.28;
  ctx.beginPath();
  // The perimeter is deliberately open. Corner registration marks keep this
  // separate from the actual board boundary and are never registered as hits.
  for (const [cx, cy, sx, sy] of [[left, top, 1, 1], [right, top, -1, 1], [left, bottom, 1, -1], [right, bottom, -1, -1]]) {
    ctx.moveTo(cx, cy + sy * 14); ctx.lineTo(cx, cy); ctx.lineTo(cx + sx * 14, cy);
  }
  if (decorationLevel === 'full') {
    for (let px = left + 40; px < right; px += 40) {
      ctx.moveTo(px, top); ctx.lineTo(px, top + 3);
      ctx.moveTo(px, bottom); ctx.lineTo(px, bottom - 3);
    }
    for (let py = top + 40; py < bottom; py += 40) {
      ctx.moveTo(left, py); ctx.lineTo(left + 3, py);
      ctx.moveTo(right, py); ctx.lineTo(right - 3, py);
    }
    if (orbital) {
      const cx = x + width / 2, cy = y + height / 2;
      const radius = Math.min(width, height) * 0.43;
      ctx.moveTo(cx + radius, cy);
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      for (let tick = 0; tick < 48; tick++) {
        const angle = tick * Math.PI / 24;
        const length = tick % 4 === 0 ? 6 : 3;
        ctx.moveTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
        ctx.lineTo(cx + Math.cos(angle) * (radius + length), cy + Math.sin(angle) * (radius + length));
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

// A broken neutral ring, dark separator and four short marks distinguish an
// operation from every filled player node, including the blue and cyan seats.
export function drawBoardSelection(ctx, point, radius, { pending = false } = {}) {
  const [x, y] = point;
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = PRESENTATION_TOKENS.interaction.separator;
  ctx.lineWidth = 5; ctx.stroke();
  ctx.strokeStyle = pending ? PRESENTATION_TOKENS.board.preview : PRESENTATION_TOKENS.board.selected;
  ctx.lineWidth = 2;
  ctx.setLineDash?.(pending ? PRESENTATION_TOKENS.board.previewDash : [7, 3]);
  ctx.stroke(); ctx.setLineDash?.([]);
  ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.moveTo(x + dx * (radius + 3), y + dy * (radius + 3));
    ctx.lineTo(x + dx * (radius + 7), y + dy * (radius + 7));
  }
  ctx.strokeStyle = PRESENTATION_TOKENS.interaction.accent;
  ctx.stroke(); ctx.restore();
}
