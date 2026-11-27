# Web renderer preparation cache — 2026-10-22

Scope: local Web renderer only. The production rule engine, territory scoring,
Worker scheduling, AI budgets and all drawing commands are unchanged by this
subtask. No deployment, commit or push was performed.

## Change

`Renderer.js` retains one layout, one valid-point list, one exact-board node
grouping and one parsed edge list per player. The cache is bounded to 9 entries;
the existing territory Path2D cache remains bounded to 6 players. Board and edge
content are compared, rather than trusting snapshot identity or revision.

An identical refresh now returns before collecting board data. Complete visual
inputs (including the current partial territories and legal moves) enter the
render fingerprint, so same-revision/in-place display updates still repaint.
Viewport offsets and theme are included in static-layer invalidation. Explicit
invalidation and destruction clear derived data and territory paths.

All native Canvas drawing calls, their order, existing layers, transparency,
and currentPath behavior are preserved. No new bitmap layer, dirty rectangle,
per-cell alpha approximation or rule shortcut is used.

## Completed local checks

- `node --unhandled-rejections=strict web/web前端/tests/verify-web-render-cache.mjs`
  passed: 6 real fixture states, 4 size/DPR combinations, 536 exact Canvas command
  comparisons, 24 identical-refresh skips, in-place/same-revision changes,
  inspection/tutorial/overlapping color scenarios and bounded cache cleanup.
- `node --unhandled-rejections=strict web/web前端/tests/verify-board-input.mjs`
  passed: resize, board bounds, nearest-point input and scaled coordinates.
- `node --unhandled-rejections=strict web/web前端/tests/verify-hex-render-worker.mjs`
  passed: 27 layout cases, six-player exact Worker state and score/input checks.

These Node checks do not establish browser pixels or device behavior.

## CPU preparation benchmark

`node --unhandled-rejections=strict web/web前端/tests/benchmark-web-render-cache.mjs`

The baseline and optimized methods alternate on the same cloned real fixture
snapshot. Each case has 20 warmup and 200 retained samples. The measured section
includes layout, board grouping, edge parsing and display cache keys. It excludes
Canvas raster, territory calculation and user input latency.

| Fixture | Baseline P50 ms | Optimized P50 ms | Ratio |
| --- | ---: | ---: | ---: |
| triangle-15-two | 0.2044 | 0.0376 | 5.44x |
| triangle-15-three | 0.1574 | 0.0359 | 4.38x |
| hexagon-9-four | 0.3921 | 0.0610 | 6.43x |
| hexagon-9-five | 0.3485 | 0.0615 | 5.67x |
| hexagon-9-six | 0.3776 | 0.0628 | 6.01x |
| hexagon-15-six | 0.9524 | 0.1338 | 7.12x |

Raw compact results: `preparation-benchmark.json`.

## Browser acceptance

Prepared test page: `http://127.0.0.1:8765/tests/web-render-cache-browser.html`.
The parent task executed the page in real Chrome 155 on Windows. Both the quick
run (`browser-quick.json`) and full run (`browser-full.json`) passed. The full run
compared 368 scenario frames and 1,860 Canvas-layer pixel buffers byte-for-byte,
including 12 game switches on the same renderer. No pixel differences occurred.
It covers viewport, DPR, theme, inset, padding, new games, hints, overlays, partial
territory removal, cache limits and destruction. Screenshot:
`local_artifacts/parallel-performance-20261022/web-browser-full.png`.

Browser timing uses 8 warmup and 48 retained interleaved samples at 960×720 CSS
pixels and DPR 2. The main Canvas uses `willReadFrequently:true` to keep both
comparison surfaces on the same raster backend, and each forced draw is flushed
with `getImageData`. These are diagnostic draw/readback times, not production
GPU frame times, click-to-paint latency or phone measurements.

| Fixture | Preview draw/readback P50 ms, before → after | Identical refresh P50 ms, before → after |
| --- | ---: | ---: |
| triangle-15-two | 4.2 → 4.1 | 0.13 → 0.02 |
| triangle-15-three | 3.0 → 2.8 | 0.09 → 0.02 |
| hexagon-9-four | 5.5 → 5.1 | 0.14 → 0.02 |
| hexagon-9-five | 7.7 → 7.0 | 0.21 → 0.03 |
| hexagon-9-six | 7.7 → 8.2 | 0.17 → 0.02 |
| hexagon-15-six | 10.2 → 8.7 | 0.55 → 0.06 |

Preparation and unchanged-refresh work decreased across these fixtures, while
full drawing remains dominated by raster work. The six-player size-9 draw was
slower in this run; this evidence does not establish an all-scenario frame-speed
improvement. The quick run independently gave size-15 drawing 8.9 → 8.4 ms and
unchanged refresh 0.59 → 0.07 ms. No averaged value substitutes for either run.

`browser-source-hashes.json` binds both reports to the unchanged renderer,
harness, scenario definitions and prepared frozen baseline/fixture bytes.
Native WeChat and phones were not validated by this Web test.

Reproduction setup: run `tests/prepare-web-render-cache-baseline.mjs` first. It
verifies the frozen 2026-10-22 source hashes, writes ignored local baseline modules
and fixture snapshots, and does not modify user saves. Frozen original files are
under `local_artifacts/parallel-performance-20261022/baseline/web/`.

Baseline Renderer SHA-256:
`4c75fcd31eef9c4190f1b23687f1db6c2c8bef1217dac83c4afdd10a9b6714f4`.

Optimized Renderer SHA-256:
`098137d623c5d3e9140f46ada435e7aa5fe083bbfb38b5c463e0d00fba1912a4`.
