# Browser v4 candidate observations

These receipts measure the v4 candidate with GNN placement fallback and optional complete-candidate publication. They do not promote Ultimate or establish playing strength. The original Worker harness remained unchanged at SHA-256 `ac6ac727661eefb4786b5ac5b0798b988fea481a6eebe82930bbe42df45f8370`.

| Receipt | Coverage | Result | Largest recorded completed response |
|---|---:|---|---:|
| `browser-runtime-v4-final-r1.json` | 112 / 112 | PASS | 674.5 ms |
| `browser-cold-runtime-v4-fail-r1.json` | 0 / 24 | FAIL: first Hard / 3 players / size 15 exceeded the harness 3000 ms timer | No completed response |
| `browser-cold-runtime-v4-r2.json` | 24 / 24 | PASS after refreshing the same source page | 851.9 ms |

The failure is retained. Its absence of completed rows is not a zero-millisecond result. The passing rerun is a separate observation, not a correction or replacement of the failure. No further repetition was performed to obtain additional passing receipts. The cause of the first cold failure remains unconfirmed.

The source-bound raw receipts are:

- `local_artifacts/multiplayer-20261022/browser/report-1792687732638.json` — normal 112.
- `local_artifacts/multiplayer-20261022/browser/report-1792687756785.json` — failed cold run.
- `local_artifacts/multiplayer-20261022/browser/report-1792687843798.json` — refreshed cold run.

The summarizer independently checks the exact case/tier coverage, model identities, 21 source/asset hashes, READY times, phase metadata and total elapsed time. Total time starts before cold Worker construction and includes module/model loading. READY and after-READY timing are additional diagnostics; they do not remove loading time from the one-second gate. The source hashes in all three compact receipts matched the checked candidate at summarization.

## What the completed decisions actually did

In the 112-request run, Hard completed a whole root phase in 6 of its 28 decisions and selected a different action from Medium in 4. Ultimate completed at least one root comparison in 13 of 28 decisions, with 122 complete comparisons in total. It completed a whole root phase in 5 decisions and retained an improvement from an incomplete phase in 3. Its final action differed from the initial GNN fallback in 3 decisions. Fourteen decisions were GNN-only fallback (`selectedEvaluation=fallback-only`); other retained GNN actions may have been scored. Ultimate differed from Medium in 24 of 28 decisions. Action differences and rollout objectives do not measure win rate.

In the successful cold run, Hard completed no whole phase and retained its base-policy fallback in all 12 decisions. Ultimate completed 8 root comparisons across 3 of 12 decisions, completed no whole phase, and retained the original GNN action in all 12. Nine were GNN-only fallback decisions. Hard's READY times ranged from 113.8 to 139.8 ms; Ultimate's ranged from 132.9 to 196.9 ms. These timings show substantial fresh-Worker startup work even in the successful run.

## Read-only cold-failure diagnosis

No definite request/READY listener race was found. The harness installs message handlers before sending COMPUTE. The Worker sends READY only after receiving COMPUTE, constructing/restoring the engine and loading the requested model. READY and RESULT carry the request/model/player/revision identity, and the harness ignores unrelated request IDs. A fresh Worker owns its own runtime promise caches.

The failed request's timer rejects with a fixed error string. Its local `readyElapsedMs` value is not persisted on the rejection path. The receipt therefore does not reveal whether READY was received, how long the timer actually took to fire, or whether the page was visible/focused. It cannot distinguish module/model loading, post-READY computation, or delayed main-thread message handling. CPU contention, background-tab scheduling, cache behavior, and Worker lifecycle are hypotheses rather than diagnosed causes.

Several code paths could contribute to cold-start overhead, but none explains the isolated 3-second failure by itself:

- The harness creates a Worker at run entry, then terminates and replaces it on the first cold request. This first unused Worker is redundant.
- The Worker statically imports two-player, three-player, hex and multiplayer modules. Versioned query URLs in `AIWorker.js` coexist with unversioned imports in their dependencies, creating distinct module identities for some identical sources.
- The local server serves every GET with `Cache-Control: no-store`. Source-hash requests do not preinitialize a new Worker's JavaScript/module/runtime state. Refreshing the page is not a controlled cache-clearing experiment.
- The harness replaces a `<pre>` with JSON after each result and displays the whole final receipt. Rendering and page scheduling are not measured separately. The code does not establish that DOM work caused the failure.

A future separate diagnostic harness could record Worker-construction start/end, COMPUTE send, validated READY, RESULT arrival, timeout's actual elapsed time, visibility/focus transitions and the last observed stage. Failed attempts should persist these fields before throwing. It should render only a compact progress line during measurement. That would be a new diagnostic instrument with its own identity, not a silent replacement of the frozen v1 harness. No such diagnostic run was launched here.

The observed passing maxima are useful fixed-desktop measurements. The retained cold failure and uninterruptible operations prevent a universal one-second claim.
