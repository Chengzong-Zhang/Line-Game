# Next exact Search/Rollout experiments after v5

Status: **ROOTCONTEXT CORRECTNESS PASS; SINGLE DIAGNOSTIC PROFILE COMPLETE.** Controlled speed comparisons and the broader Dense/Combined correctness matrix are not yet run; nothing is integrated or promoted. Production and frozen files are unchanged by this work. The current candidate identities are Search `90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5`, Rollout `7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd`, Engine `469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238` and Runtime `f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914`.

## Evidence motivating the experiment

The v5 isolated 650 ms experiment increased simulated actions 273 → 293 but finished the same 15 leaves and three root comparisons. Four–six-player size-15 cases did not finish the first 12-ply anchor. Full large-board linear decisions still took about 66/139/152 ms for four/five/six players on those measured fixtures. This suggests that optimizing a few milliseconds in the root alone cannot establish a complete large-board 12-ply comparison. Per-continuation enumeration also needs a measured reduction; its exact current breakdown is unknown.

One authorized profiler pass completed in a 1.48-second process after the parent's diagnostic window and before the data agent's next calibration. Receipt: `next-speed-profile-v1.json`, with unchanged source hashes. This single pass has instrumentation/cold-start effects; percentages select experiments, not precise speed estimates.

| Players | Legal candidates | Instrumented enumeration | Native `_addNode` inclusive | Metrics | Full hash | `_getPlayerNodes` calls (inside transition included) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 11 | 41.2 ms | 27.3 ms | 2.4 ms | 1.1 ms | 13 |
| 4 | 29 | 171.3 ms | 107.4 ms | 15.5 ms | 14.5 ms | 40 |
| 5 | 168 | 176.1 ms | 96.6 ms | 44.0 ms | 20.9 ms | 121 |
| 6 | 178 | 203.4 ms | 116.2 ms | 48.8 ms | 21.5 ms | 126 |

On these five/six-player states, transition/attack/crawl accounts for about 55–57%, metrics 24–25%, and full hash 11–12%. Even deleting the entire metric cost would cap the local enumeration gain near 1.3×. Dense metrics remains useful but cannot independently promise a full 12-ply anchor in 650 ms. RootContext is the first validation priority because a separate cold diagnostic exposed a concrete root-validation budget overrun.

The source shows two independent repeated operations worth testing first:

| Variant | Exact work to remove | Kept unchanged | Expected scope |
| --- | --- | --- | --- |
| Root context | The fallback ranking validation loop calls `_evaluateMove(point, player)` separately for every legal root; each call rescans source nodes and sorts full hash order. Compute these two position-invariant lists once for that loop. | Every root still undergoes native `_evaluateMove`, attack/crawl, full hash and Superko validation; same order and invalid-fallback rejection. | Hard root preparation; no benefit expected for Ultimate's single supplied GNN fallback. |
| Dense metrics | Every legal candidate rebuilds coordinate strings, looks up player state objects per occupied point, and scans all players for every empty cell/component. Cache geometry-only string keys, retain integer-index flood fill, and visit only set player bits. | Exactly the same integer nodes/coverage/reach/frontier; fresh board reads and BFS on every call; original 16-feature formulas and floating score accumulation untouched. | Every linear candidate and rollout continuation, plus canonical leaf heuristic metrics. |
| Combined | Both isolated changes. | Same legal candidates, depth, scoring, budgets, fallback and publication rules. | Must equal composition of individually verified variants. |

`MultiplayerDenseMetrics.mjs` caches keys for the lifetime of one fixed-geometry private GameEngine. Real Engine operations never change `validPositions`; replacing that array invalidates the cache. No occupancy, history, legality or score cache crosses positions. This is narrower than proposing a general mutable-geometry API. It deliberately retains fresh owner/seen/queue arrays, the state-owner Map and original output object shape until profiling establishes any need for further changes.

`prepare-next-speed-experiments.mjs` guards the exact v5 hashes and prepares separate Search/Rollout/Runtime copies for Dense, RootContext and Combined. Its generated Runtime retains real trained GNN inference and model loading. It writes only new experiment modules with exclusive creation. Production Engine is not patched or copied into a competing rule implementation.

## Verification before any timing claim

1. Run the private instrumented profiler on four fixed size-15 fixtures. Record inclusive native move, `_addNode`, full hash, feature-metric and feature-assembly time. Instrumentation is diagnostic only; it is not a speed benchmark.
2. Compare dense and original metrics on native 3–6-player and custom-board positions, including each actual legal post-move board, attacks, sparse/dense regions, resignations, terminal states and no-legal placements. Require strict equality of every integer metric and all 16 feature values. A source with the same board and different Superko history must preserve legal exclusions.
3. Compare complete Fast rankings and fixed-depth rollout outputs with frozen v5 code. Cover all-zero scores, ties, original policies, both fallback forms, default/anytime modes, fixed node-budget interruptions, exceptions, terminal scoring and cache/reference restoration. Never use the same generated metric implementation to produce both expected and actual values.
4. Test RootContext rejection of malformed or illegal injected fallback results, stale-history moves, duplicate roots and nonfinite scores. Shared node/hash arrays must remain untouched by each native probe; wrapper descriptors and caller references must restore on injected failures.
5. Only after correctness passes, measure complete Fast decisions and complete same-depth Hard work with alternating order and warmup. Then compare the actual 650 ms Runtime on the same large fixtures, reporting completed leaves/comparisons, preparation and actions. Do not interpret a saturated latency or a different selected move as playing strength.

Timing requires a parent-assigned exclusive CPU window after browser/data/recovery checks. Keep the measurement bounded to at most three minutes, preserve raw repetitions and every failure, and hash sources/assets before and after. No tests or profiling were launched while another agent held that window.

## RootContext correctness completed

The parent separately authorized correctness-only checks alongside data generation. No timing claim uses these concurrent runs. The complete RootContext matrix passed:

- `root-context-correctness-v1.json`: 42 exact original-v5 versus RootContext comparisons across native 3–6-player size-5 states, default/anytime publication and node budgets 1, 30 and unlimited. Sixteen invalid/duplicate/nonfinite/Superko fallback cases and four exception-isolation checks also pass. The broader Dense metrics sweep is explicitly skipped; zero metric/scalar counters in this receipt are not a Dense validation result.
- `root-context-large-correctness-v1.json`: eight size-15 configurations (3–6 players × both publication modes), fully validating all 11/29/168/178 placement roots plus PASS before fixed node budget 1 interrupts the first continuation. Every returned top-five row and work counter matches v5. Four additional second-root native-validation exceptions match the original failure and preserve caller state/references.

Both checks hash original and generated sources before and after. `MultiplayerRootContextRollout.generated.mjs` identity is `cf103b30628d15022b7189be8c25e00b7005ddfaa78f75521835f1d683856cc4`. Performance remains unmeasured and production remains unchanged.

Commands:

```powershell
node 'web/tools/experiments/verify-next-speed-experiments.mjs' 'local_artifacts/multiplayer-20261022/latency/fixtures.json' 'docs/verification/multiplayer-20261022/root-context-correctness-v1.json' 'root-context'
node 'web/tools/experiments/verify-root-context-large.mjs' 'local_artifacts/multiplayer-20261022/latency/fixtures.json' 'docs/verification/multiplayer-20261022/root-context-large-correctness-v1.json'
```

Candidate profile command (executed once):

```powershell
node 'web/tools/experiments/profile-next-speed-candidates.mjs' 'local_artifacts/multiplayer-20261022/latency/fixtures.json' 'docs/verification/multiplayer-20261022/next-speed-profile-v1.json'
```

## Cold-Worker evidence is a separate issue

The v5 cold receipt `browser-cold-runtime-v5-r1.json` failed with two requests over one second. Its raw report is `local_artifacts/multiplayer-20261022/browser/report-1792690251461.json`.

| Case | Total | READY | After READY | AI-reported search | After-READY residual |
| --- | ---: | ---: | ---: | ---: | ---: |
| initial-3-15 Hard | 1072.8 ms | 201.3 ms | 871.5 ms | 650.2 ms | 221.3 ms |
| initial-3-15 Ultimate | 1281.9 ms | 629.7 ms | 652.2 ms | 651.9 ms | 0.3 ms |

The Hard record does not show an 871.5 ms search; the unassigned residual lies outside its reported search interval. The old harness cannot distinguish time between READY posting/search entry, Worker scheduling, result serialization/posting and main-thread message handling. Ultimate's excess was predominantly before READY. The parent agent owns Worker startup/import-graph diagnosis; this experiment does not change Worker or rerun cold tests to erase the failure. Candidate throughput and cold startup are different optimization targets.

The subsequent separate `browser-timing-v2-observation-r1.json` provides Worker-side timestamps and also observes genuine internal overruns. `terminal-threat-5-15/hard` reports 1195.1 ms search with 656.9 ms fallback, no completed root preparation and zero simulated actions: after fallback already exceeded the budget, the unchecked full ranking validation consumed about another 538 ms before the next check. RootContext addresses its repeated source-node/hash-order work while retaining every native validation. Two Ultimate requests reported 711.1/782.9 ms GNN inference before any simulated action; RootContext does not address that separate non-preemptible computation. These newer observations do not retrospectively explain the earlier Hard residual.

An additional **validation-scheduling** variant is only a design, not implemented: check all ranking metadata cheaply, natively validate all returned fallback entries, then check the deadline before validating other roots one by one. If time expires, return only validated fallback entries; otherwise every root still receives its native check. This can avoid work whose result is discarded after an already-expired budget. Its exception contract differs: an invalid unused root beyond a deadline may no longer be inspected. Therefore it must be reviewed/tested separately from the strictly equivalent RootContext experiment and must not be silently bundled as a pure speed change.

## Deferred until evidence warrants it

Caching complete positions without history, trimming root candidates, shortening the 12-ply anchor, or replacing canonical area with reach are excluded. Reusing attack/crawl results or skipping full native root validation would require a separate rule-state proof and is not part of these variants. Metric bounds for exact argmax pruning could be explored later, but require rigorous outward floating-point bounds and continuation-only contracts; no such pruning is implemented here.
