# Hard anchor with GNN ordering: real runtime composition

Status: `PASS_HARD_ANCHOR_GNN_ORDER_RUNTIME_V1`, 127 checks, exit 0. This verifies the isolated implementation with the existing trained update-325 package; it does not establish playing strength or promote an Ultimate model.

The prior proposal remains a historical static document. The failed heuristic-candidate-v2 screen and its source/receipts remain unchanged. This experiment is a new algorithm relative to current Hard, not a single-factor explanation of that failure.

## Execution

```powershell
node web/tools/experiments/verify-hard-anchor-gnn-order-runtime-v1.mjs --candidate-output local_artifacts/multiplayer-20261023/heuristic-numerics-scope300-v2-r1 --output docs/verification/multiplayer-20261022/hard-anchor-gnn-order-runtime-v1-real-r1.json --max-ms 110000
```

- Five new implementation/generator/verifier modules each passed one syntax check, followed by one real composition attempt. No retry was used.
- One authorized 120-second window: 2026-10-23 03:23:20.1828781 UTC to 03:23:38.2994993 UTC; total 18,100 ms. Verifier elapsed: 15,707.5937 ms.
- Receipt: `hard-anchor-gnn-order-runtime-v1-real-r1.json`; SHA-256 `f211d0df436c5ef8a8b678342844dbfc37c5053502f703701337ed482f1fb20a`.
- Verifier exit code 0. Its Worker terminated; immediate process inventory found no corresponding residual Node process.
- `fixture: false`, `sourceHashesUnchanged: true`, `inputHashesUnchanged: true`.
- Candidate asset SHA-256 `03ce98c82fdd79d1fe9521d0231ed3c77c6e0dd9841d4a9d7e8e025fbf7906f0`; selected update 325. The prior numerical package was reused without training or numerical export reruns.
- Experiment identity: `f0fe36d3e35db39424b0051c925a76ba8316039407d2df3236478fd96dc784ed`.

## What passed

The generated rollout and search adapter exactly match their pinned Hard originals plus the declared minimal transformations. With the order hook disabled, the new adapter matches original Hard moves and non-timing search statistics for all 3–6 player opening cases.

With the real GNN logits and both complete 12/24 phases, final ranking, every compared root value, and total work remain equal to Hard. The model affects visitation order only. The original fallback, minimum-improvement anchor and threshold, response policy, native terminal/heuristic leaf evaluation, and final tie-breaking remain intact. Finite node-budget prefixes only publish completed comparisons.

The 96 existing probes cover the real model's unmasked point scores across 3–6 players and board sizes 5–15. They match the original evaluator exactly. This is compatibility verification of the new ordering path, not a repeated training/numerics qualification.

Injected inference expiry preserves the identical original Hard fallback and publishes zero root comparisons. Partial root collection never requests GNN inference. Native terminal/PASS and equal-logit tie cases, complete order-map validation, source-state restoration, and model/context/flag rejection also pass.

The new outer entry starts the shared 650 ms budget before per-call context/model checks and passes its absolute deadline into the derived Hard adapter. Omitting that optional deadline preserves original Hard behavior. An independent static review found no blocking issue in this narrow timer change.

## Diagnostic timing and limits

These are four size-5 opening calls in Node, not a latency acceptance benchmark:

| Players | Total call ms | GNN inference ms | Completed comparisons |
| --- | ---: | ---: | ---: |
| 3 | 96.2333 | 2.9996 | 8 |
| 4 | 650.3752 | 8.6565 | 21 |
| 5 | 600.6403 | 4.6199 | 24 |
| 6 | 476.7481 | 6.1861 | 20 |

Synchronous model inference is checked before and after execution; it is not preemptible. The shared deadline therefore does not prove an absolute 650 ms return bound or a one-second browser response bound. Model loading, browser Worker transport, rendering, large complex positions and device behavior are not covered by these timings.

Inference consumes budget and reordered partial prefixes can differ from the original full 650 ms Hard call. Complete-work equivalence does not guarantee equal or greater strength under a wall-clock limit. The unchanged 32-game development gate is the next separate evaluation. Browser and large-board runs remain unexecuted.

`teacherQualified: false`, `strengthVerified: false`, `productionPromoted: false`, `candidateOnly: true` remain unchanged. No production choice was enabled or registered by this experiment.
