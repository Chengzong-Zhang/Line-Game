# Hard v2 correctness execution, verifier r3

Status: `PASS_ISOLATED_HARD_V2_CORRECTNESS`, 22 / 22 checks. Executed 2026-10-22 20:42:50–20:42:51 UTC. The worker completed in 1.097 seconds within the 45-second outer bound and was terminated afterwards. This is correctness evidence only, not latency, playing strength, training, integration or release evidence.

The frozen algorithm, adapter and original manifest were unchanged. The manifest SHA-256 is `8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc`; all 30 source/model hashes were checked before and after the successful run. Verifier r3 separately binds its own SHA-256 before and after execution: `b73d47b05be795de0c2bdab2b00283533e18dbd8ee6f456d47c68f70c118e198`.

Command:

```powershell
node web/tools/experiments/verify-hard-heuristic-anytime-v2-r3.mjs docs/verification/multiplayer-20261022/hard-heuristic-anytime-v2-correctness-r3.json
```

Receipt SHA-256: `2bed58d74ccda18ff7d29338f378ae6851ac5078ea352bb500448df390b39b87`. Exit code: 0.

Both the empty and reachable nonempty real v4 cases completed all three original roots and both original responses (six simulations), matching every returned field. The partial-linear fixture uses a real state with at least three legal placements, publishes exactly one fully evaluated candidate, expires before the second native candidate, and independently validates the published candidate with the native rule. No scan over arbitrary cutoff values is used.

The remaining checks cover complete linear ranking for 3–6 players, immediate deadline PASS, canonical interruption after zero/one/two complete original v4 roots, probe removal, adapter errors and timeout after a real private board mutation, source-state isolation, the shared absolute deadline without a fresh rollout budget, bounded top-five results, and native terminal winner shares. Timeout fallback remains an explicit algorithm behavior change. No equivalent-pruning or strength-preservation claim follows.

## Preserved fixture failures

The initial verifier and its receipt remain unchanged. It failed after seven passing cases because its six-move size-5 state has only one legal action, so the intended partial-linear branch was not exercised. Its nonempty v4 parity check had zero simulations and therefore covered only the forced-move path. Receipt: `hard-heuristic-anytime-v2-correctness-v1.json`, SHA-256 `f79af9af6aaa2e5c6d5346bf960360b696e1057dbc8c5fbfd7198cffea37fd8a`.

Verifier r2 corrected the branch target but read the source's native legal moves after taking the isolation snapshot. That setup read added native caches, causing the unchanged-state assertion to fail before any case was reported. The r2 verifier and failed receipt remain unchanged: `hard-heuristic-anytime-v2-correctness-r2.json`, SHA-256 `f203732e01f63feded88c44a18d47ca7ef3bce76fd7f9ce4e44d7ba52ba4df2e`.

R3 performs native fixture assertions on an independent copy before capturing the source. It preserves all state invariants and uses the original frozen V2 runtime. These two failures were test-fixture defects; the runtime was not modified in response.
