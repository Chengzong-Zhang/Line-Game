# Hard defense-source bundle alignment result

Date: 2026-10-23. Status: **SOURCE ALIGNMENT AND BOUNDED COMPATIBILITY PASSED**.

This is a current-source rebuild, not a Hard strength promotion. The two-player Minimax defense change is present in the generated bundle, but standard multiplayer Hard does not call that changed root evaluator. No training, strength screen, 40-large-board timing run or discarded UI-probe optimization was performed here. Ultimate remains unqualified.

## Changes and source identity

Only two authored application expressions changed in this operation: the generated Worker URL in `LocalAIWorkerFactory.js` and that factory's import URL in `OnlineApp.js`, both to `20261023-hardbundle5-defense`. Comparing each file against its saved r3 version finds only that line replacement. GameEngine, GameController, AIEngine, search sources, models and test sources were not edited by this operation.

The existing pinned builder generated `hard-application-build-v6-defense`. Of the 20 bundle inputs, only AIEngine differs from v5. Of the 17 evidence entries, only the two cache-query files differ. Old v5/r3 artifacts remain separate and were not rewritten.

| Artifact/source | SHA-256 |
| --- | --- |
| New application bundle, 238050 bytes | `bf008c72281a9689c3e30b89920338e13686c558103d78e106cb25d46d71b315` |
| Frozen AIEngine used by new bundle | `e4305b1fa918482863995cd7c235daf610faa25dfc23e073746ffb27fc508380` |
| New OnlineApp | `340f7733f59506bfc2d253109e66c444239ca4a4f6a4c0d866cc0bfa7b7da9fb` |
| New LocalAIWorkerFactory | `9e46206040763fe4b03ae756282223e8bf88c29b5b0689b18f44f296e9e10e34` |
| v6 build receipt | `064fc13d5067c46d83f79636a9ac5ed0a4b612594db735d997f947140860e050` |

The build exited 0 inside its 30-second external allocation and left no owned process. The build manifest intentionally remains `verified: false`; the builder reports `BUILT_NOT_VERIFIED`, and the compatibility evidence below supplies the separate validation layer.

## Node r4

The unchanged verifiers ran sequentially with a 60-second total external allocation:

- Bundle contract: `PASS_DUAL_RULES_BUNDLE_CONTRACT`, 40 contexts and 18 nonzero-topN requests, process duration 5893.5835 ms, exit 0.
- Scoring contract: `PASS_DUAL_RULES_SCORING_CONTRACT`, eight V2/V3 terminal area/utility cases, process duration 420.3301 ms, exit 0.
- All 42 unique files recorded by the execution wrapper matched before/after and when the compact receipt was assembled. Both child processes were absent after completion. There was no timeout or test retry.

Compact evidence: `hard-dual-rules-node-r4.json`, SHA-256 `f38eae7de6c4e68b77ad9098138a301f0d8b39cf1e0e0a8715555f11cacc2721`.

Raw evidence: `local_artifacts/multiplayer-20261023/hard-rules-compat-r4/`, including both contracts, commands, stdout/stderr and `execution.json`. One compact-summary formatting error was corrected before finalization: PowerShell initially serialized `sourceCount` as an array of per-property counts. Its original draft is retained locally and hash-bound in the final summary; unchanged raw execution evidence gives the correct count of 42. No test was rerun for that correction.

## Real Chrome r4

The original smoke page ran once in Chrome 155 on Windows. Exactly five size-5 requests passed: V3 with 3, 4, 5 and 6 players, followed by six-player V2. The page reports `PASS_HARD_DUAL_RULES_BROWSER_SMOKE`; every row has native move legality, one READY followed by RESULT, exact request/rules/model identity and one formal dispatch.

The host retained its original 180-second absolute deadline, received STOP after completion, and exited 0. The external 180-second supervisor recorded PID 46316, 78.893933 seconds total lifetime, `timedOut: false` and zero remaining owned processes. These lifecycle facts are recorded in `host-execution.json`, SHA-256 `8509ebd51c6109816270141a9de91026ece8b7de2882aa15cf9cbac84f657ede`.

The unchanged saved-evidence audit passed: five rows, all 68 frozen source files matching saved/current bytes, and the same v6 bundle/Node identity. Compact evidence: `hard-dual-rules-browser-r4.json`, SHA-256 `1bf2a46b2e3e7d50342a5f92590c206a72fc9baed9670acec7a337c09253ddd5`.

Raw report, preparation, lock/ready/STOP records, supervisor/audit receipts and screenshot are under `local_artifacts/multiplayer-20261023/hard-rules-browser-v1-r4/`. The screenshot `browser-pass.jpg` has SHA-256 `1097c2431d5f7f90010ca892e575fabf345df8dcdea28783bc23187e6c707a92`.

Browser observed request times were 189.7 / 690.4 / 651.5 / 569.8 / 560.2 ms. They are retained as diagnostics with `timingClaim: false`, not a new performance acceptance result. Native legality was checked by the original browser harness; the subsequent saved-evidence audit binds its sources/results and is not a second independent replay.

## Claim boundary

This result establishes the tested current-source bundle loading, dispatch/identity, action legality and small terminal scoring contracts. It does not establish stronger multiplayer Hard, monotone four-tier win rates, mature Ultimate, large-board latency, all-device behavior or a universal one-second response bound. Existing V2-trained models retain their original training provenance when used with V3.

No push or deployment was performed. The earlier v5/r3 evidence remains historical evidence for its original bytes. The separate UI-probe cost diagnostic failed its benefit gate; this operation did not remove the probe or add exception/feedback changes.
