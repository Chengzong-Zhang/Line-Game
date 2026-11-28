# Edge geometry: first paired performance result

The isolated geometry cache passed the prespecified fixed-work throughput gate.
This is a private-search optimization; it has not been integrated into the application.
The prior exact-feature, native replay, Superko and fixed-work correctness receipt
remains `hard-edge-geometry-correctness-v1-r2.json`.

After the stopped label job and all of its processes had exited, and after the
Hard browser r1 server had exited, the following two commands ran sequentially
without another team training, browser timing or benchmark job. Both exited 0:

```text
node web/tools/experiments/benchmark-hard-edge-policy-v1.mjs docs/verification/multiplayer-20261022/hard-edge-policy-throughput-v1.json
node web/tools/experiments/benchmark-hard-edge-geometry-v1.mjs large docs/verification/multiplayer-20261022/hard-edge-decision-large-v1.json
```

## Fixed full policy enumeration

Each existing size15/turn128 state received one warmup per implementation and
seven alternating pairs. Every pair checked the complete ordered candidates and
all features against the same reference, with the original state unchanged.

| Players | Reference median ms | Cache median ms | Median paired reference/cache | Faster pairs |
| --- | ---: | ---: | ---: | ---: |
| 3 | 13.694 | 8.159 | 1.678 | 7/7 |
| 4 | 56.311 | 37.231 | 1.400 | 7/7 |
| 5 | 109.283 | 93.352 | 1.199 | 7/7 |
| 6 | 92.188 | 73.238 | 1.229 | 7/7 |

The paired-ratio column is the median of individual ratios, not the ratio of
the two marginal medians. All original gates passed: at least 1.10 and 6/7 wins
for each 4–6-player state, and no median regression above 5% in any state.
These are four diagnostic positions, not a universal performance bound.

## Whole-decision diagnostic

The twelve existing size15 states at turns 32/96/128 were run once per version
with the unchanged 650 ms budget and topN5. The reference was explicitly the
deferred-root candidate, not the adapter's older `baseline-hard` route.

All 24 decisions completed, passed native legality and caller-state checks,
and were below one second. The optimized version's maximum was 656.252 ms
(reference maximum 654.889 ms). A fixed time budget spends saved work on search,
so these measurements do not imply a shorter end-to-end response.

Completed comparisons were 12 versus 8, all in three-player states. Both
versions still made **zero complete comparisons in all nine 4–6-player states**
and returned fallback-only evaluations there. The cache therefore improves
measured enumeration throughput but does not resolve large multiplayer search
depth or establish stronger play. This single whole-decision pass is diagnostic,
not a repeated throughput comparison or a strength/noninferiority test.

The JSON receipts retain the source/input/harness identities, cold observations,
raw paired measurements and decision metadata. Resource loading, browser
scheduling, Worker transfer and UI interaction remain outside these Node timings.
Any application combination with the separately prepared Hard V2 needs its own
integration checks; the cache experiment also includes deferred-root behavior.
