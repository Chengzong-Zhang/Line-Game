# Hard bundle defense-source alignment: static plan

Date: 2026-10-23. Status: **PREPARED ONLY — NOT BUILT OR VERIFIED**.

This plan follows the parent task's agreed scope. The current diagnostic owns the OnlineApp source window; no product source, cache tag, generated bundle or verifier was changed here. No model, game, build, test or browser process was started. The proposed directories below were absent at this audit and have not been created/reserved. Wait for the parent to confirm diagnostic cleanup and authorize the next step.

## Confirmed source difference and actual effect

The saved v5 source map was read as text and its hash matches `4d5c8aea7ba34addd323abbde095c8b2ad145c651060658f49a2726777f9ad45`. Its embedded AIEngine text has no build transform: original and transformed hashes are both the old value below. Comparing the v5 receipt's 20 input modules and 17 evidence files against live files found exactly one mismatch:

| Binding | SHA-256 |
| --- | --- |
| AIEngine embedded in v5 | `fb77385d1676d1e32da704aa1cd81858986d1f34e2d1c74d08d42b32109b7359` |
| Current frozen AIEngine | `e4305b1fa918482863995cd7c235daf610faa25dfc23e073746ffb27fc508380` |
| Current v5 application bundle | `cc9f5b7c7f412c27dcac56ee968219394eed5a85392007b5c749aba020093b38` |
| Current OnlineApp | `783e1c93918b607a9a489d6cf8e6b133eef0e8c17e7780f86a09b99cbd150080` |
| Current LocalAIWorkerFactory | `c0ffe1ad58d6471757bf214d13e3cf46d81b80baffb3aceae5dbc9f18c454661` |

Relative to v5, AIEngine adds `rootRiskAversion: 1.5`, `opponentRiskMaterial`, `immediateRiskPenalty`, and a depth-greater-than-one root score deduction in `MinimaxAI.getTopMoves`. It credits actual captured material before charging the worst immediate cut. Its shared `saveState`, `restoreState`, `fastTerritoryBFS` and legacy Greedy/MCTS evaluator are unchanged in this comparison.

The bundle includes the whole AIEngine because AIWorker imports ordinary Minimax/Greedy/MCTS and the build retains names without tree shaking. The current native Hard route is:

`AIWorker(strategy=multiplayer, modelId=multiplayer-hard-v1)` → bundled runtime adapter → `loadNativeHardRuntime` → Hard fallback/rollout/value.

That route uses AIEngine's unchanged state helpers and the unchanged v4 utility where applicable. It does not instantiate the changed `MinimaxAI` or call its root evaluator. Standard 3–6-player four-tier choices normalize to `strategy: multiplayer`; alternate-shape Hard uses the separate `MultiplayerMinimaxAI`, also unchanged. The generic `strategy: minimax` branch in the shared Worker would execute the new defense behavior, but it is not the standard multiplayer Hard branch selected by this UI.

Therefore this rebuild is **source and artifact alignment**, not evidence of stronger multiplayer Hard. The separate two-player defense regression does not establish multiplayer strength, and no new strength or timing screen is part of this plan.

## Minimal source/cache update after admission

Use the agreed tag `20261023-hardbundle5-defense` in exactly two expressions:

1. `LocalAIWorkerFactory.js:4`: the generated Hard bundle URL.
2. `OnlineApp.js:2`: the LocalAIWorkerFactory import URL.

Change both before building, because the builder binds both files as evidence. Recheck the frozen AIEngine and all unchanged dependencies immediately before/after build. Internal algorithm import query strings, model IDs, weights, rules guards, budgets, search horizons, fallback semantics and qualification remain unchanged.

The bundle URL must change: the inspected backend's no-cache middleware (`server.py:1881`) covers `.js`, `.css` and `.html`, but not `.mjs`. The OnlineApp factory query propagates the new bundle URL instead of retaining an old imported factory. No main/index edit is required for this local compatibility pass; deployment/cache propagation outside the inspected backend remains a separate release concern. An already running old Worker is not replaced merely by changing files on disk.

Use the existing `web/tools/build-multiplayer-hard-worker-v1.mjs`, existing config, and pinned esbuild 0.25.12 under `local_artifacts/multiplayer-20261023/startup-bundle-build-tools`. Supply the exact current old bundle hash above as the replacement guard. The builder must create the fresh v6 directory, retain its source-map identity checks, and leave `verified: false` / `BUILT_NOT_VERIFIED` in the build receipt. Test evidence is separate.

## Fresh paths; preserve v5/r3

| Purpose | New path relative to repository |
| --- | --- |
| Build receipt + emitted copies | `local_artifacts/multiplayer-20261023/hard-application-build-v6-defense/` |
| Node run | `local_artifacts/multiplayer-20261023/hard-rules-compat-r4/` |
| Node bundle contract | `local_artifacts/multiplayer-20261023/hard-rules-compat-r4/bundle-contract.json` |
| Node scoring contract | `local_artifacts/multiplayer-20261023/hard-rules-compat-r4/scoring-contract.json` |
| Node execution/exit/source binding | `local_artifacts/multiplayer-20261023/hard-rules-compat-r4/execution.json` |
| Compact Node evidence | `docs/verification/multiplayer-20261022/hard-dual-rules-node-r4.json` |
| Frozen browser run | `local_artifacts/multiplayer-20261023/hard-rules-browser-v1-r4/` |
| Compact browser saved-evidence audit | `docs/verification/multiplayer-20261022/hard-dual-rules-browser-r4.json` |

Do not alter `hard-application-build-v5-rules`, `hard-rules-compat-r3`, `hard-rules-browser-v1-r3` or either compact r3 receipt. Their original source bindings remain historical evidence. A new source mismatch must stop the new attempt; do not repair it by editing expected hashes or relabeling r3 as current.

## Agreed verification sequence after diagnostic cleanup

1. Update only the two cache queries and produce the v6 build using the exact-replacement-hash builder. Preserve original source/config/compiler/output hashes and command.
2. Run the unchanged `verify-multiplayer-hard-rules-bundle-v1.mjs` against the v6 directory with the new r4 bundle receipt path: 40 V2/V3 contexts; 18 nonzero-topN requests through one actual emitted bundle listener; both early queued rule versions; READY/RESULT identity, native legality, unchanged resource lineages/budgets, mixed Easy/Medium/Hard and Ultimate refusal. This includes three-player v4 and linear resources and 4–6-player hex resources.
3. Run the unchanged `verify-multiplayer-hard-rules-scoring-v1.mjs` with the new r4 scoring receipt path: eight small native V2/V3 terminal area/utility cases with source/cache restoration. Keep one externally bounded Node allocation, commands, exit codes, before/after hashes and logs in r4. Stop on failure/source drift; no automatic retry against modified inputs.
4. Only after the Node pass, prepare the existing frozen host with `hard-rules-browser-host-v1.mjs prepare <new-browser-r4-dir> <v6-build-dir>`. Run its existing 180-second absolute lifetime, exclusive lock and STOP mechanism. In real Chrome, execute the unchanged smoke page once: V3 3/4/5/6 players at size 5, then six-player V2. Exactly five compatibility requests, no broad timing or strength run.
5. Save the browser report and STOP/exit evidence, then use the unchanged `audit-hard-rules-browser-v1.mjs <new-browser-r4-dir> <new-r4-bundle-contract.json> <new-compact-browser-r4.json>`. It audits saved contracts/source bindings; it is not a second independent game replay. Check no owned host remains.

No new test implementation is needed for this approved scope. Do not rerun two-player strength/training, multiplayer qualification, 40 large-board latency cases or closed experiments. The parent currently owns the decision to start these sequential steps; this document starts none of them.

The strongest possible result from this sequence is current-source bundle compatibility, tested action legality and the eight terminal scoring contracts, plus the five-request real-browser loading/dispatch smoke. It cannot establish a mature Ultimate model, improved multiplayer win rate, or a universal one-second response bound.
