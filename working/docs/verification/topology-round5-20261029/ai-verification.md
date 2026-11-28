# Round 5 AI verification — 2026-10-29

Status: **local engineering verification; no general playing-strength, browser/device latency, deployment, or release claim.** The Hard bundle manifest remains `verified: false`.

## Bundle identity and refreshed evidence

- Bundle SHA-256: `a0a4a4bc1963b73988d8a66d330e002f80bb638142926c0e4ff1be10ad57fb7a`.
- Manifest SHA-256: `93f0cffa832fd6e013755e03f9adca36ceaddf542904b7f3257ff9923f7cc741`.
- Current `OnlineApp.js` SHA-256: `527890606a67465e8afce2e79863d478730eb8b4019bbf0c7462249f985aad84`.
- Fresh r4 build receipt SHA-256: `979136e28b92415283f488d81dbfdf527940edb7ec44deff4d156839af34ef3c`.
- Before the r4 refresh, all 33 embedded inputs still matched r3; only the independent `OnlineApp.js` evidence hash changed from `7c334d13e97f2b0a436d4cab00bb9c19de85e45ca262d58d1e4bd58da4867863`. The guarded rebuild retained identical bundle bytes and hash. Every current r4 build input and evidence file matched its receipt after the rebuild. Full input and compiler hashes are in `working/local_artifacts/round5-hard-bundle-20261029-r4/build-receipt.json`.
- The earlier r3 receipt remains in place with SHA-256 `15559f9b56704202f2fc35265c7bce46cba1ea3a0492b4fa3f44433f77a874ae` and its then-current `OnlineApp.js` hash above; its three test receipts record the earlier verification and do not describe the subsequent interface change.
- Build command: `node web/tools/build-multiplayer-hard-worker-v1.mjs working/local_artifacts/multiplayer-20261023/startup-bundle-build-tools working/local_artifacts/round5-hard-bundle-20261029-r4 a0a4a4bc1963b73988d8a66d330e002f80bb638142926c0e4ff1be10ad57fb7a`. Result: `BUILT_NOT_VERIFIED`, 33 input modules.

## Checks executed after the r4 rebuild

All commands below ran locally with Node from the repository root on 2026-10-29 and passed:

| Command | Result and scope |
| --- | --- |
| `node web/web前端/tests/verify-multiplayer-hard-application-bundle.mjs working/local_artifacts/round5-hard-bundle-20261029-r4 working/local_artifacts/round5-hard-bundle-20261029-r4/application-check.json` | Actual emitted bundle contract, 8 checks and 20 contexts; controlled Worker surface, local assets. |
| `node web/web前端/tests/verify-territory-v3-hard-worker.mjs working/local_artifacts/round5-hard-bundle-20261029-r4 working/local_artifacts/round5-hard-bundle-20261029-r4/territory-check.json` | V3 source identity and actual Hard route. |
| `node web/web前端/tests/verify-multiplayer-hard-rules-bundle-v1.mjs working/local_artifacts/round5-hard-bundle-20261029-r4 working/local_artifacts/round5-hard-bundle-20261029-r4/rules-check.json` | Two rules versions, 40 contexts and 18 nonempty requests. |
| `node web/web前端/tests/verify-hard-progress-bundle-r5.mjs` | Actual bundle READY, two PROGRESS messages and RESULT; request identity and legal placements checked. |

The three JSON reports are local execution receipts, not formal strength evidence.

## Earlier bounded checks in this round

These checks passed before the later replay-only `OnlineApp.js` changes and r3/r4 evidence refreshes. They were not repeated as long evaluations:

- `node web/web前端/tests/verify-ai-budget-worker-r5.mjs`: Node Worker, Greedy 5 board returned in 15.65 ms; Minimax depth 4 on size 15 returned an incomplete-search policy candidate in 3000.69 ms. These are individual timings from READY, not cold-load or device guarantees.
- `node web/web前端/tests/verify-local-ai-session.mjs`: legal budget fallback, same-revision history mismatch, reset, undo, replay, leaving solo play and late result; UI harness, not a browser run.
- `node web/web前端/tests/verify-hard-terminal-budget-r5.mjs`: current Hard runtime replayed the 128-action terminal fixture and returned five legal actions in 650.996 ms, with state restored. Separate one-ply exact Minimax PASS matched canonical terminal scores.
- `node web/web前端/tests/verify-multiplayer-deadline-isolation.mjs` and `node web/web前端/tests/verify-multiplayer-independent-audit.mjs`: deterministic terminal deadline interruption and restoration; independent bounded search fixtures. Test injection targets the versioned engine instance actually used by search.
- `node web/web前端/tests/verify-root-tactical-overlay-r5.mjs`: seven opening configurations and six complete-history defense fixtures. Three selected the verified safer candidate and three retained the original candidate; only the next actual actor's direct cuts and PASS were screened.
- `node web/web前端/tests/verify-encirclement-live-r5.mjs`: legal replay `cv:8`, PASS, `cv:14`, PASS, `cv:56`; enclosed enemy component was excluded from official area, and restored state and history matched. The opponent cooperated by passing, so this is not a forced capture.
- `node web/web前端/tests/verify-topology-multiplayer-depth-r5.mjs`: tiny three-player board completed depth 6 in 1303.29 ms in the recorded run. At least one visited path contained two actual actions by each opponent; that does not apply to every branch.
- `node web/web前端/tests/verify-topology-search-budget-r5.mjs`: expired budget, legal fallback, retained complete iteration and restored state.
- `node web/web前端/tests/verify-topology-stability-matched-r5.mjs`: two small complete games at 3000 ms and depth 1, comparing the current search with its stability term disabled. Cone 4–5, sphere 4–4; neither an old-build comparison nor a strength assessment.

The older `verify-multiplayer-terminal-deadline.mjs` was not reported as passing: its old Hard-runtime assumption expects a particular terminal scorer to run, which the current Hard runtime does not guarantee; it also writes an existing historical receipt. The separate current-runtime and exact-Minimax checks above preserve that receipt.

The synchronous rule operations within one Worker action are not preemptible. The UI can terminate the Worker after the READY-based watchdog and use a previously validated candidate, but these bounded samples do not establish a hard time bound on every browser, device or position. The shared ordinary-board correction is a narrow one-reply screen; no new model weights, training or general win-rate evaluation were performed.
