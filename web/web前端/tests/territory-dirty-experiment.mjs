// Rejected rendering experiment, deliberately outside the product import tree.
// Replay all primitives through a clip around changed territory bounds. Chromium
// does not rasterize every clipped antialiased boundary identically to a full
// repaint. Keep this variant reproducible instead of weakening pixel assertions.
import Renderer from "../Renderer.js?v=20261021-territory-latency1";
import { PLAYER_ORDER } from "../GameEngine.js?v=20261021-boardshapes1";

export default class DirtyTerritoryRenderer extends Renderer {
  _doRender(snapshot, options = {}) {
    if (!snapshot?.boardMatrix) return;
    if (!options.skipResize) this.resize();
    const layout = this._computeLayout(snapshot);
    this._ensureStaticLayer(snapshot, this._collectBoardData(snapshot), layout);
    const visible = snapshot.territoryPending ? snapshot.renderTerritories : snapshot.territories;
    const current = {
      base: `${this._getBoardFingerprint({ ...snapshot, territoryPending: false })}:${this._staticLayerKey}:${JSON.stringify(this.theme)}`,
      polygons: PLAYER_ORDER.map(p => visible?.[p]?.polygon ?? null),
      keys: PLAYER_ORDER.map(p => JSON.stringify(visible?.[p]?.polygon ?? null)),
    };
    const previous = this._paintedFrame, points = [];
    if (previous?.base === current.base) current.keys.forEach((key, i) => {
      if (key !== previous.keys[i]) points.push(...(previous.polygons[i] ?? []), ...(current.polygons[i] ?? []));
    });
    if (points.length) {
      const pixels = points.map(([x, y]) => this._gridToPixel(x, y, layout));
      const margin = layout.territoryLineWidth * 10 + 2, dpr = this._lastMeasuredDpr || 1;
      const left = Math.floor((Math.min(...pixels.map(p => p[0])) - margin) * dpr) / dpr;
      const top = Math.floor((Math.min(...pixels.map(p => p[1])) - margin) * dpr) / dpr;
      const right = Math.ceil((Math.max(...pixels.map(p => p[0])) + margin) * dpr) / dpr;
      const bottom = Math.ceil((Math.max(...pixels.map(p => p[1])) + margin) * dpr) / dpr;
      this.ctx.save(); this.ctx.beginPath(); this.ctx.rect(left, top, right - left, bottom - top); this.ctx.clip();
    }
    try { super._doRender(snapshot, { ...options, skipResize: true }); }
    finally { if (points.length) this.ctx.restore(); }
    this._paintedFrame = current;
  }
}
