# Per-enumeration crawl reuse: rejected performance experiment

The isolated optimization reuses a baseline ray's first own node/enemy stop only
when the native move-probe undo map contains no changed cell in that ray's read
dependencies. Attack removal, reconnection and new nodes invalidate or bypass
the cache. The patch is removed in `finally`; it is scoped to one candidate
enumeration, never persistent play.

`hard-probe-crawl-correctness-v1.json` passed 17 checks in 8.858 seconds,
including 512 native replay actions, 1,029 complete candidate feature vectors,
Superko, exception restoration and 42 fixed-work rollout comparisons. The
helper was also statically reviewed by the training agent. Its callback must
remain the single enumeration wrapper; arbitrary persistent moves inside that
callback are outside the cache contract. The untested generated whole-runtime
adapter is incompatible with HardFallback's `_evaluateMove` wrapper, which the
strict native-method guard correctly rejects. The correctness receipt does not
claim that adapter works.

The first and only prescribed paired throughput run failed. Relative to the
already faster EdgeGeometry baseline, the four 15-road turn-128 diagnostic
positions produced:

| Players | Baseline median ms | Candidate median ms | Median paired baseline/candidate | Faster pairs |
| --- | ---: | ---: | ---: | ---: |
| 3 | 8.671 | 12.666 | 0.767 | 0/7 |
| 4 | 32.985 | 33.618 | 1.038 | 4/7 |
| 5 | 77.425 | 73.236 | 1.057 | 4/7 |
| 6 | 78.933 | 74.298 | 1.023 | 5/7 |

All full candidate lists/features and source states remained equal. None of the
4–6 player rows reached the preset ratio of 1.10 with at least 6/7 faster pairs;
the three-player row also regressed. Paired median ratios are not ratios of
the two marginal medians. See `hard-probe-crawl-throughput-v1.json` for raw
pairs, source hashes, command and exit-1 failure.

Do not integrate or run further full-decision/browser tests for this attempt.
Keep the isolated code and failed receipt as the record of an abandoned
optimization; do not rerun unchanged code hoping for a faster sample. No live
rule or runtime code was changed, and no speed/strength improvement is claimed.
