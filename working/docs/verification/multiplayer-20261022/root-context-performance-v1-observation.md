# RootContext partial timing observation

Status: **incomplete measurement; not a performance acceptance result**.

Command:

```powershell
node web/tools/experiments/benchmark-root-context-v1.mjs local_artifacts/multiplayer-20261022/latency/fixtures.json docs/verification/multiplayer-20261022/root-context-performance-v1.json
```

The measuring worker was forcibly stopped at the existing 44-second limit. The
parent recorded 44,155.0874 ms including termination and exit handling, exit code
1, and `FAIL_ROOT_CONTEXT_44_SECOND_BUDGET`. No exception was reported. The JSON
receipt was written at 2026-10-22 17:58:17.637 UTC and has SHA-256
`b09adae45641a94a9737beb7250b3fca2e400ce49fd18e6dc8ea75945e9a2628`.

The data-generation coordinator resumed its worker during this measurement
window after its pause had lasted too long. The exact overlap was not recorded by
the benchmark. Treat **the entire run as potentially concurrent**; no row is
certified as exclusive. No additional measurement window was started afterward.
The data deadline was not extended.

Completed-case observations (milliseconds; ratios are descriptive only):

| Case | Metric | Original median | RootContext median | Original / RootContext |
| --- | --- | ---: | ---: | ---: |
| 3 players, size 15, turn 128 | complete root preparation | 29.0484 | 27.5369 | 1.0549 |
| 4 players, size 15, turn 128 | complete root preparation | 248.3181 | 243.5745 | 1.0195 |
| 5 players, size 15, turn 128 plus 4 native PASS actions | complete root preparation | 684.4525 | 599.4744 | 1.1418 |
| 6 players, size 15, turn 96 | complete root preparation | 551.1643 | 444.3769 | 1.2403 |
| 3 players, size 6, initial | complete Hard decision, horizons 12 and 24 | 219.7423 | 227.4165 | 0.9663 |
| 4 players, size 5, initial | complete Hard decision, horizons 12 and 24 | 1384.8704 | 1206.3755 | 1.1480 |
| 5 players, size 5, initial | complete Hard decision, horizons 12 and 24 | 1031.9844 | 979.0356 | 1.0541 |

Each root-preparation case contains one unrecorded warm pair and five recorded
alternating pairs. Each completed full-Hard case contains one unrecorded warm
pair and three recorded alternating pairs. The receipt contains 62 raw samples.
The 6-player full-Hard case has only two of the required three measured pairs;
it has no completed-case summary and is excluded from this table.

For each completed case the script reached its exact output and work-counter
assertions. The worker did **not** reach its final source-hash comparison or
complete-report emission. Its startup assertions required the v5 Engine,
Search, Rollout, and generated RootContext hashes. A separate post-run read
confirmed the following identities, but it does not replace a start/end check
for every benchmark dependency:

| File | Post-run SHA-256 |
| --- | --- |
| GameEngine.js | `469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238` |
| AIEngine.js | `6738fe3a98a616dfd6c060636f5d2684fd49ebc561c95a96247db28c7170ccc3` |
| MultiplayerSearch.js | `90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5` |
| MultiplayerRollout.js | `7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd` |
| MultiplayerRuntime.js | `f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914` |
| MultiplayerModel.js | `7813e04ee2d580cd13513288fcdc30ac06bd73794ad106d1b631422ab6ffd79f` |
| MultiplayerRootContextRollout.generated.mjs | `cf103b30628d15022b7189be8c25e00b7005ddfaa78f75521835f1d683856cc4` |
| benchmark-root-context-v1.mjs | `b720d1ab84ef9958ae9a1833f2795badb1a6e0e429ac6e5b763bc19ce5a1e2fd` |

This observation is not a browser, cold-worker, universal one-second latency,
playing-strength, or production-integration claim. The original failed receipt
is preserved unchanged. RootContext remains an isolated candidate pending the
coordinator's review. Any later integration comparison must use the separately
frozen v5 oracle under
`local_artifacts/multiplayer-20261023/teacher-runtime-v5/frozen`, whose 28-file
index SHA-256 is
`2594770e7d2b1feb5f090bf5a5a0953677c41900f4256a653cca9baf1be95510`.
