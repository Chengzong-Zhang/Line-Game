# Dense metrics 4–6 player continuation comparison

Status: **PREPARED_NOT_RUN**. No search or performance measurement was launched during this preparation. Application modules were not changed.

The candidate uses dense integer metrics only when `playerCount` is 4, 5 or 6. Removing the one dispatch line and import reproduces the original v6 Search source byte for byte, after relative import rebinding. Three-player metrics retain their original body. Root candidates, policy weights, tie order, rollout schedule, canonical territory scorer and publication mode remain unchanged.

## Frozen identity

- Manifest: `web/tools/experiments/dense46-continuation-v2.manifest.json`
- SHA-256: `03b9e36e87a38f9ae31d0973f5d98eb513f09fcbbda3967802a2836c442b09d7`
- Baseline Search: `90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5`
- Baseline v6 Rollout: `645356436f1900c69837e867e702ee63c5ff04a8494d3069faa9508b4202d805`
- Baseline Runtime: `f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914`
- Conditional candidate Search: `2bb48c0238eb5bc55aff524fc2d15d0122f8d331f08c4c301b650f184e182a93`
- Conditional candidate Rollout: `a812435175937d82677c712ec842119e3c6db5be5150f5719e53652cfdc39562`
- Conditional candidate Runtime: `2da59a5a05afac07c34806bf75dcf0ca0e45c60984840837d0c1dd680fc480a2`

The manifest binds 26 source/asset/fixture files, including the complete runtime dependency closure and the preparation, correctness and benchmark scripts. Every invocation checks these hashes before and after work. The v1 manifest is retained as an unexecuted preparation record; v2 corrects serialization of nonfinite PASS score sentinels before any search was run.

## Protocol

Each invocation handles one size-15 fixture: p3/p4/p5 at turn 128, p6 at turn 96. Modes are `hard` (complete-root publication) and `anytime` (completed-comparison publication). Both sides use the actual Medium linear policy, horizons `[12,24]`, fixed node budget 4096, `topN=5`, and no wall-clock search cutoff. No roots or continuation actions are removed.

Correctness first compares every root point, score, prior and ordering. Isolated trace copies then compare every actual applied continuation action, actor, resulting full-state hash, turn, game-over/skips/history-size fields, every completed canonical area vector, leaf value/margin, all non-time work statistics, final top-five moves and source-state preservation. Published placements are revalidated with the native engine. Each side must complete at least one full continuation and canonical score; a root-only or partial-leaf run cannot pass this gate. Trace events are compared in memory; the compact receipt contains counts and hashes rather than raw trajectories.

Only a matching successful correctness receipt enables timing. Timing uses the uninstrumented Rollout classes, one warm pair and three alternating measured pairs. It verifies the exact final moves and work statistics against that receipt on every decision. Results include total decision, root-preparation, and continuation-plus-scoring medians. A fixed-work result is not evidence that time-budgeted strength is equal, or that all cases finish within one second.

Every invocation has a 55-second external Worker stop. Completed root checks, variants and paired measurements are saved incrementally. The Worker is explicitly terminated and end hashes are checked even after interruption. A watchdog stop is **INCOMPLETE**, never PASS. A repeated attempt must use a fresh output path. No unattended batch is authorized by these scripts; a long batch requires its own tested supervision and recovery. Execution must wait for a coordinator-confirmed exclusive CPU window.

## Commands

Example correctness unit:

```powershell
node web/tools/experiments/verify-dense46-continuation-v1.mjs p4 hard docs/verification/multiplayer-20261022/dense46-p4-hard-correctness-v1.json
```

Example timing unit, only after that exact correctness unit passes:

```powershell
node web/tools/experiments/benchmark-dense46-continuation-v1.mjs p4 hard docs/verification/multiplayer-20261022/dense46-p4-hard-correctness-v1.json docs/verification/multiplayer-20261022/dense46-p4-hard-performance-v1.json
```

Preparation validation completed: eight script/generated-module syntax checks, all 26 manifest hashes, and lossless JSON representation of negative-infinity sentinels. A separate agent reviewed the three scripts without executing searches and identified the sentinel issue corrected in v2. These checks establish preparation integrity only. Real continuation equality, performance, browser gameplay `topN=5`, strength and deployment remain unverified here.
