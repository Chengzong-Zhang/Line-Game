# Delta edge cleanup: correctness passed, performance rejected

2026-10-23, local exclusive CPU window after the training loader exited.

The candidate preserves the full native candidate list, 16 features, Superko decisions and state restoration in all 24 correctness checks. The checks exercise changed edges, newly created edges, pre-existing invalid edges and exception restoration. Correctness took 4.564 seconds, exit 0.

The single predeclared throughput run failed. It includes per-enumeration index construction, one warmup per implementation and seven alternating pairs on each existing size-15, ply-128 position.

| Players | Median paired speed ratio (baseline/candidate) | Faster pairs |
| --- | ---: | ---: |
| 3 | 0.761 | 2/7 |
| 4 | 1.046 | 4/7 |
| 5 | 0.993 | 2/7 |
| 6 | 0.960 | 3/7 |

Throughput took 5.244 seconds, exit 1. The 3-player non-regression gate and all 4–6-player improvement gates were not met. Both harnesses confirmed source hashes unchanged. The experimental implementation remains isolated and will not enter the application. No subset selection, repeated measurement or strength claim follows from this failed run.

Commands and immutable results:

```text
node web/tools/experiments/verify-hard-delta-edges-v1.mjs docs/verification/multiplayer-20261022/hard-delta-edges-correctness-r1.json
node web/tools/experiments/benchmark-hard-delta-edges-v1.mjs docs/verification/multiplayer-20261022/hard-delta-edges-correctness-r1.json docs/verification/multiplayer-20261022/hard-delta-edges-throughput-r1.json
```

This is an enumeration experiment on four diagnostic positions, not a Worker, whole-decision or playing-strength result. The benchmark's `cold` field denotes first enumeration in this process, not a new-process cold start.
