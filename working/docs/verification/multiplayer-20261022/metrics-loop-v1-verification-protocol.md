# Metrics loop V1: fixed correctness and paired-enumeration protocol

This new narrow loop rewrite preserves native `_getState` reads, all metric
definitions, and the current accepted EdgeGeometry search baseline. It is
distinct from the older DenseMetrics experiment with WeakMap geometry lookup,
direct grid reads and set-bit iteration. Earlier failed experiments and their
gates remain unchanged.

Correctness runs once with an internal 110-second and external 120-second
limit. The fixed cases are the original 12 size-15, 3–6-player states at turns
32/96/128; small hand-computable unknown-cell, resigned-player and frontier
graphs; full-history Superko rejection; exceptions in feature reading, candidate
callbacks and candidate entry; and four size-5 Hard searches with the unchanged
12/24-ply horizons and a fixed 2,000-unit work budget. The complete ordered
candidate lists and all 16 features, state restoration, full Hard comparison
traces and returned rankings must match. The generator must reproduce every
derived source exactly, including unchanged feature-function bytes.

Only after correctness passes with unchanged source identities, run one
paired complete-policy-enumeration comparison. Its internal limit is 50 seconds
and its external limit 60 seconds. For each original 3/4/5/6-player size-15,
turn-128 state, construct one isolated engine for each implementation outside
timing. Run one initial enumeration per implementation, retaining its timing,
then seven alternating ordered pairs. Geometry-cache work occurring during
enumeration is included; no prewarming is done outside those declared passes.
Every measured enumeration compares the complete candidate list and 16 features
and checks restored state outside the timed interval. Raw pair timings remain
in the compact report.

The fixed new gate is:

- The median of all 21 `baselineMs / candidateMs` ratios for 4–6 players is
  at least **1.05**.
- For each of 3, 4, 5 and 6 players, the median of its seven ratios is at least
  **1 / 1.05**. This permits no more than 5% candidate-time regression in the
  paired-ratio sense. It is not a ratio of separate marginal medians.
- Correctness, source identities, all four completed states and all 28 pairs
  must remain valid. There is no selection of favorable player counts or rerun
  to replace the first outcome.

The 5% aggregate gate is appropriate to this small rewrite of a component that
accounted for 18.32% of the current instrumented hex enumeration. That observed
share is not a speedup prediction. The gate does not alter previous 10%
per-player gates for other implementations.

Commands, in order:

```text
node web/tools/experiments/verify-metrics-loop-v1.mjs docs/verification/multiplayer-20261022/metrics-loop-correctness-v1-r1.json local_artifacts/multiplayer-20261023/metrics-loop-correctness-v1-r1
node web/tools/experiments/benchmark-metrics-loop-v1.mjs docs/verification/multiplayer-20261022/metrics-loop-correctness-v1-r1.json docs/verification/multiplayer-20261022/metrics-loop-throughput-v1-r1.json local_artifacts/multiplayer-20261023/metrics-loop-throughput-v1-r1
```

This protocol does not run old numerical validation, retrain a model, replay
the 32-game arena, enable a product model, or establish universal one-second
latency. All failures and first-attempt evidence are retained.
