import { PRESENTATION_TOKENS } from '../../../web/web前端/PresentationTokens.js';

const { colors, geometry } = PRESENTATION_TOKENS;

// Static presentation geometry never registers input or enters a game snapshot.
export function drawPresentationBackdrop(ctx, width, height, presentation = {}) {
  if (presentation.decorationLevel === 'off') return;
  ctx.save();
  ctx.strokeStyle = colors.grid; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 16.5; x < width; x += geometry.gridStep) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
  for (let y = 16.5; y < height; y += geometry.gridStep) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
  ctx.stroke();
  ctx.strokeStyle = colors.border;
  ctx.beginPath();
  for (const x of [16, width - 16]) for (const y of [16, height - 16]) {
    ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y);
    ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4);
  }
  ctx.stroke(); ctx.restore();
}

export function presentationPanelPath(ctx, x, y, width, height, corner = 6) {
  const cut = Math.min(corner, width / 4, height / 4);
  ctx.beginPath(); ctx.moveTo(x + cut, y); ctx.lineTo(x + width - cut, y);
  ctx.lineTo(x + width, y + cut); ctx.lineTo(x + width, y + height - cut);
  ctx.lineTo(x + width - cut, y + height); ctx.lineTo(x + cut, y + height);
  ctx.lineTo(x, y + height - cut); ctx.lineTo(x, y + cut); ctx.closePath();
}

export function drawPanelCorners(ctx, x, y, width, height, color = colors.borderStrong) {
  const tick = Math.min(9, width / 6, height / 4);
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath();
  ctx.moveTo(x, y + tick); ctx.lineTo(x, y); ctx.lineTo(x + tick, y);
  ctx.moveTo(x + width - tick, y + height); ctx.lineTo(x + width, y + height); ctx.lineTo(x + width, y + height - tick);
  ctx.stroke(); ctx.restore();
}

// Original faceted sphere, projected once per paint without timers or particles.
export function drawSphereGeometry(ctx, cx, cy, radius, presentation = {}) {
  if (presentation.decorationLevel === 'off') return;
  const rings = [], segments = presentation.decorationLevel === 'quiet' ? 8 : 12;
  for (let ring = 0; ring <= 6; ring++) {
    const latitude = -Math.PI / 2 + ring * Math.PI / 6;
    rings.push(Array.from({ length: segments }, (_, index) => {
      const longitude = index * Math.PI * 2 / segments + ring % 2 * Math.PI / segments;
      const x = Math.cos(latitude) * Math.cos(longitude), z = Math.cos(latitude) * Math.sin(longitude);
      return [cx + radius * x, cy + radius * (Math.sin(latitude) * .87 + z * .26), z];
    }));
  }
  ctx.save(); ctx.lineWidth = 1;
  for (let ring = 0; ring < 6; ring++) for (let index = 0; index < segments; index++) {
    const points = [rings[ring][index], rings[ring + 1][index], rings[ring + 1][(index + 1) % segments]];
    ctx.strokeStyle = points.reduce((sum, p) => sum + p[2], 0) > 0 ? colors.accent : colors.border;
    ctx.beginPath(); ctx.moveTo(points[0][0], points[0][1]);
    for (const p of points.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.closePath(); ctx.stroke();
  }
  ctx.strokeStyle = colors.borderStrong; ctx.beginPath(); ctx.arc(cx, cy, radius + 8, 0, Math.PI * 2); ctx.stroke();
  if (presentation.decorationLevel !== 'quiet') {
    ctx.beginPath();
    for (let tick = 0; tick < 24; tick++) {
      const angle = tick * Math.PI / 12, length = tick % 3 === 0 ? 5 : 2;
      ctx.moveTo(cx + Math.cos(angle) * (radius + 10), cy + Math.sin(angle) * (radius + 10));
      ctx.lineTo(cx + Math.cos(angle) * (radius + 10 + length), cy + Math.sin(angle) * (radius + 10 + length));
    }
    ctx.stroke();
  }
  ctx.restore();
}
