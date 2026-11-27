# Exact per-call metrics loops: pre-execution decision

This is a new small performance experiment against the current accepted Hard
implementation. It does not reopen the failed DeltaEdge, Restore, crawl or GNN
ordering experiments, change their gates, or qualify the Ultimate candidate.

An older `MultiplayerDenseMetrics.mjs` experiment also fused scans and reused
metric references, but additionally cached geometry keys in a WeakMap, read
`grid` directly and iterated set bits. Its old v6 root-stage results included a
three-player regression and remain unchanged. This candidate deliberately keeps
the original `_getState` access and ordinary per-player loops, removes those
cache/access changes, and uses the current accepted EdgeGeometry baseline.
It is a narrower new implementation, not a rerun or reclassification of Dense.

The current isolated diagnostic `policy-enumeration-current-v1-r1.json` found
after-move metrics to be the largest individual exclusive category across the
three hexagonal turn-128 positions: 18.32% of instrumented enumeration time.
The per-player proportions were 8.72%, 22.78% and 19.64% for 4, 5 and 6 players.
These instrumented measurements identify work to examine; they are not a
speedup or an uninstrumented cost guarantee.

The candidate may only fuse the state/owner scan, reuse player node constants
and result references within one call, and replace per-cell closures with
ordinary loops. It keeps native `_getState` reads, independent per-call scratch,
physical adjacency, all active players including resigned owners, unowned
unknown states, frontier mask deduplication, component reach, object fields and
the exact existing 16 feature formulas. There is no cross-position cache,
candidate pruning, learned evaluation, new horizon, altered fallback or tie.

Before timing, compare metrics and all candidate features against the original,
including unknown/unowned and resigned states, native actions/history/state
restoration, and original Hard under fixed work. Use isolated generated modules
and retain exact source/derivation hashes. Existing production and frozen v2/v3
experiment sources stay unchanged while this experiment runs.

The one planned throughput comparison uses the existing four size-15,
turn-128 positions. Each implementation first performs one unmeasured
enumeration, followed by seven alternating pairs per position. Measure the
whole policy enumeration, including its geometry cache population, with engine
construction excluded equally. Preserve every pair and require identical
complete candidate lists and features throughout.

For this small rewrite the predeclared acceptance rule is:

- The median of all 21 baseline/candidate time ratios for 4–6 players is at
  least 1.05.
- For each of 3, 4, 5 and 6 players, the median of its seven paired ratios is
  at least `1 / 1.05`, limiting median candidate slowdown to 5%.
- Correctness, source/input identity, completion and process cleanup all pass.

No same-code repeat may replace a failed timing result. Microbenchmark speed
alone is insufficient. Passing this check supports only this fixed enumeration
pool; complete request latency and application integration remain separate.
The lower aggregate target than the earlier, more complex cache experiments is
declared before execution for this small loop rewrite; old gates and failures
are unchanged.
