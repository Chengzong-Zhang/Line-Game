# Web render round 2 — 2026-10-22

This is a local increment after `parallel-performance-20261022/web`. Earlier
reports and their measurements are preserved. No deployment, commit or push.

## Implementation

`Renderer.js` now reuses native Path2D geometry for line groups, legal markers
and earlier node groups when only territory previews change. Each player's
fill/stroke calls, grouping, order and alpha composition remain the same.
The final nonempty node group always traces the original context path, because
Canvas save/restore does not restore currentPath and the existing last-action
overlay can inherit it. If no node group exists, all earlier path acceleration
is disabled. Minimal/missing Path2D environments use the old drawing calls.

There are at most 13 new path entries (6 edge groups, 6 node groups, 1 legal
group), replaced on exact geometry/layout input changes and cleared by
invalidate/destroy. Current tests observe 12. No bitmap layer, dirty rectangle,
per-cell approximation, new transparency grouping, lower AI budget or territory
rule change is introduced.

## Completed checks

- `node --unhandled-rejections=strict web/web前端/tests/verify-web-render-r2.mjs`
  passed 820 comparisons across six real midgame fixtures and five size/DPR
  combinations. It resolves both context and Path2D drawing into exact paths,
  paint state, drawing order and final currentPath. Cases remove starting rings,
  remove each player node group, leave no nodes/legal moves, change the board and
  switch the cache on/off. The result is in `command-check.json`.
- Existing `verify-web-render-cache.mjs` passed 536 comparisons through the
  original-command fallback for minimal Path2D shims.

Node resolved-draw comparison is separate from actual browser pixel acceptance.

## Browser verification and timing

`http://127.0.0.1:8765/tests/web-render-r2-browser.html`

The parent task completed the full Chrome 155 check while other optimization
agents paused CPU tests. `browser-full.json` records 584 scenario frames, 2,508
exact layer pixel comparisons, and 12 game switches, all passing with zero
differences. Six frozen midgames cover 2/3-player triangular and 4/5/6-player
hexagonal boards at four CSS size/DPR combinations. Mutation checks cover
same-object input changes, partial territory previews, insets, theme, resize,
DPR and hints. The baseline is the completed first-round renderer, so these
measurements describe the incremental second-round change.

Pixel comparisons use a stable readback-oriented backend for both renderers.
Timing uses main canvases explicitly created with `willReadFrequently:false`,
960 x 720 CSS pixels and DPR 2. Each case alternates baseline/candidate order,
discards eight warm-up iterations and retains 48 samples per implementation.
The three reported P50 values measure separate stages:

- Command submission: JavaScript render work through the return of `_doRender`.
- Submission plus raster/readback: the same work followed by `getImageData`
  forcing a readback. This includes synchronization/readback overhead.
- Identical refresh: repeated calls for an unchanged snapshot that can skip
  painting, averaged over ten calls per sample.

| Frozen fixture | Command submission, ms | Submission + readback, ms | Identical refresh, ms |
| --- | ---: | ---: | ---: |
| Triangle 15, 2 players | 0.3 -> 0.3 | 2.9 -> 2.9 | 0.02 -> 0.02 |
| Triangle 15, 3 players | 0.2 -> 0.2 | 1.9 -> 2.0 | 0.02 -> 0.02 |
| Hexagon 9, 4 players | 0.3 -> 0.2 | 2.6 -> 2.5 | 0.03 -> 0.03 |
| Hexagon 9, 5 players | 0.2 -> 0.2 | 2.3 -> 2.3 | 0.03 -> 0.03 |
| Hexagon 9, 6 players | 0.3 -> 0.2 | 2.7 -> 2.7 | 0.02 -> 0.02 |
| Hexagon 15, 6 players | 0.5 -> 0.3 | 2.9 -> 2.5 | 0.05 -> 0.06 |

The largest fixture reduces measured command submission by 40% and diagnostic
submission/readback by about 14%. Several cases are unchanged; triangle-15
three-player readback increases by 0.1 ms, and hexagon-15 identical refresh by
0.01 ms. These are one controlled local browser run with coarse timer resolution,
not an all-scenario speedup claim or an input-to-display, GPU-only, phone FPS,
territory calculation, or Worker roundtrip measurement. Controller/Worker
integration evidence is maintained separately by the parent task.

`browser-quick.json` also passes 26 frames, 114 layer comparisons and two switches.
Its timings are excluded from performance acceptance because other agents were
running CPU tasks. `browser-source-hashes.json` binds the reports to the source,
harness and prepared baseline/fixtures. The full-run screenshot is kept local at
`local_artifacts/parallel-performance-20261022-r2/web-browser-full.png`.

Prepare ignored local baselines with `tests/prepare-web-render-r2-baseline.mjs`.
It validates the round-1 Renderer hash and the frozen fixture snapshot hash;
it does not run games again or touch saved user games.

Baseline Renderer SHA-256:
`098137d623c5d3e9140f46ada435e7aa5fe083bbfb38b5c463e0d00fba1912a4`.

Candidate Renderer SHA-256:
`c318d960b5562840c16da0bdcadbd854a5f8b80860c93e2f2e89ca313f176048`.
