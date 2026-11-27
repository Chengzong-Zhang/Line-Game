# Native legality-probe candidate experiment

Status: **PASS for isolated exact candidate enumeration and bounded Node performance; not integrated or promoted.** Production Engine, Search, Rollout, Runtime and model assets stayed unchanged throughout the measurement. Ultimate remains disabled by its separate strength gate.

The isolated implementation samples the real post-move board while native `_evaluateMove` computes its complete hash, after native `_addNode` has applied attacks and crawling. It uses exactly the same history membership test, emits only after native legality succeeds, and restores the private hash descriptor in `finally`. This removes redundant branch snapshots, full `playMove` bookkeeping and per-candidate source-node/hash-order enumeration. It does not cap candidates, shorten depth, replace rules or skip Superko.

## Correctness

`probe-candidates-equivalence-v1.json`: 23 actual positions, 4,464 bit-identical feature scalars, 15 real attack candidates, seven exact-successor Superko exclusions, 14 complete rollout comparisons and four injected-exception recovery cases. Legal sets, ordering, scores, priors and ties agree. Caller references/cache values and private descriptor restoration agree after both normal and exceptional exits.

Command:

```powershell
node 'web/web前端/tests/verify-multiplayer-probe-candidates.mjs' 'docs/verification/multiplayer-20261022/probe-candidates-equivalence-v1.json'
```

## Performance

`probe-candidates-performance-v1.json` SHA-256: `df5bcd2065352d8282f601b975391d965e358856b8dda7b5cd3bd9b253dc490c`. Run duration 69.7 seconds, Node v22.22.3 on Windows. Four existing size-15 fixtures, 3/4 players at turn 128 and 5/6 players at turn 96. Each case has one warm pair and alternating measured order; source and asset hashes are recorded and checked again at completion.

| Players | Complete large-board Fast, original → probe median | Speedup | Complete small-board Hard, original → probe median | Speedup |
| --- | --- | --- | --- | --- |
| 3 | 25.81 → 23.71 ms | 1.09× | 200.40 → 197.66 ms | 1.01× |
| 4 | 82.34 → 65.93 ms | 1.25× | 1174.71 → 836.25 ms | 1.40× |
| 5 | 230.68 → 138.82 ms | 1.66× | 922.47 → 693.06 ms | 1.33× |
| 6 | 270.52 → 152.29 ms | 1.78× | 711.79 → 544.82 ms | 1.31× |

Fast uses five measured pairs and full enumeration. Complete Hard uses three pairs with unlimited time and unchanged horizons `[12,24]`, on size 6 for three players and size 5 for four–six players. All returned moves/scores and complete Hard work counters are exactly equal. The small three-player difference is within plausible timing noise and is not a meaningful improvement claim.

The second comparison calls isolated copies of the **actual runtime**, retaining trained GNN inference, legal placement argmax fallback, original depths and the 650 ms request target. Three measured pairs per tier/player configuration produce 24 original and 24 probe requests. Original/probe maxima were 655.79/654.46 ms; both finished 15 leaves and three root comparisons, with no complete sweep. Simulated actions increased 273 → 293. Four–six players still could not finish the first 12-ply anchor. Saturated request latency did not improve, and this run does not show stronger decisions.

Command:

```powershell
node 'web/tools/experiments/benchmark-probe-multiplayer.mjs' 'local_artifacts/multiplayer-20261022/latency/fixtures.json' 'docs/verification/multiplayer-20261022/probe-candidates-performance-v1.json'
```

The benchmark generators bind frozen original source hashes and write isolated modules with exclusive creation. Existing generated files and reports must not be silently overwritten for another version. Correctness and performance reports contain exact reproduction source hashes.

## Limits and next decision

This is a useful exact enumeration improvement, particularly for five/six-player full decisions. It does not by itself solve large-board rollout throughput, prove playing strength, establish browser Worker timing, or guarantee one second on every device/position. No formal gate has changed. Independent fault-contract review and parent review must precede any application integration.
