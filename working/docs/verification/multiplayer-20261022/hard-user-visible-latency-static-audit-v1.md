# Hard user-visible latency: static audit

Status: read-only source audit. No game, service, browser, model evaluation or timing run was executed. No product source was changed. This audit does not reopen the metrics, DeltaEdge, Restore or crawl experiments.

## One concrete new issue: discarded native probe on the UI thread

`OnlineApp.js:3247` checks `engine._evaluateMove(move.point, aiPlayer).legal` and immediately calls `controller._applyMove(move.point)`. The controller calls `engine.playMove` at `GameController.js:675`.

These are two executions of the same candidate's expensive native move mechanics:

- `_evaluateMove`, `GameEngine.js:2181`, snapshots the edge sets, applies `_addNode`, computes the complete Superko state hash, then restores the state in `finally`.
- `playMove`, `GameEngine.js:2489`, snapshots state, applies `_addNode`, computes the Superko state hash again, and commits the move.

This is not a claim that `playMove` calls `_evaluateMove` a second time; it repeats the underlying application and hash work after the speculative result was discarded. The first probe is on the main thread after RESULT delivery. Its cost grows with move/edge complexity, but its measured contribution is unknown.

The UI clears its watchdog at `OnlineApp.js:3203` before either operation, and clears `aiThinking` only at `3263`. A completed 650 ms Worker search can therefore be followed by this unbounded synchronous segment before the user sees an applied move or a paint. The prior Worker-message browser smoke stops its observation at RESULT arrival and does not cover this real application commit/paint path.

### Minimal proposed correction, not implemented

Keep request identity, engine identity, turn, rules, model and integer-coordinate validation. Call `_applyMove` once and check its returned `success`; handle `false` through the existing failed-action path. The native `playMove` still validates the placement and Superko and rolls back a forbidden repetition. Do not trust a Worker-provided board or bypass native legality. Check the PASS operation's returned success too rather than silently assuming it succeeded.

This removes one unused speculative transaction without changing search, pruning, models, time budgets or accepted rule outcomes. The integration check should cover a legal move, illegal/occupied point, Superko rejection, stale request, wrong model and PASS. It should prove that a rejected result does not advance the turn, and that the handler no longer invokes its own speculative probe before the one native commit. Only a later bounded real-application measurement could quantify the benefit.

## What 650 ms currently covers

| Stage | Current boundary |
| --- | --- |
| Scheduling | Multiplayer intentionally uses a zero-delay timer (`OnlineApp.js:3354`), not the two-player 400 ms animation delay. Event-loop availability remains external. |
| Serialization and startup | Main-thread `serializeEngineState` copies grid, edges and complete Superko history; message cloning, Worker module startup, engine reconstruction and resource loading occur before `HardRuntime.getTopMoves` starts its 650 ms clock. |
| Resource warming | Warmup runs only during an idle human turn. An AI-first match has no such prior window. The existing loading watchdog allows 15 seconds, then READY arms a separate 2-second watchdog; neither is an end-to-end one-second deadline. |
| Search | Hard starts one absolute deadline shared with fallback and rollout. Initialization and native atomic work can overrun between cooperative checks. Fallback's final `validateMoves` runs without deadline polls. These costs are inside the surrounding Hard call, but are not a hard 650 ms upper bound. This limitation was already documented and is not a new experiment proposal. |
| Result packaging | Hard's final statistics include a structured clone after its `elapsedMs` expression. Worker message serialization and delivery are later overhead. No hard response bound follows from `searchStats.elapsedMs`. |
| Application commit and paint | RESULT clears the watchdog before the duplicated probe and native commit. `playMove` also performs automatic-pass checks; terminal moves synchronously refresh canonical territories. Snapshot generation, render scheduling and synchronous local-history persistence occur outside the Worker deadline. |

`AIStateProtocol.js` also serializes legacy BLACK/WHITE/PURPLE edge arrays alongside the all-seat edge map. That is visible extra payload, but it is a compatibility contract and not the primary change proposed here. Likewise, requesting topN5 while the local move handler applies only entry zero should not be silently changed as part of the speculative-probe correction.

## How a large-board fallback-only result currently appears

`AIWorker.js:124` sends `searchStats`, including `selectedEvaluation`, `completedRootComparisons`, `baselineComplete`, `partial`, and `fallbackChanged`. The local `OnlineApp.js` result handler does not read these fields. A valid fallback-only result is applied normally and the selected difficulty remains Hard. The user sees the normal loading/thinking indicator end, with no per-turn indication that further Hard comparisons did not finish.

The message near `OnlineApp.js:5953` about a temporarily unavailable model belongs to server `aiFallback` events; it does not describe a local Hard deadline fallback.

If a later product change exposes this distinction, use the exact completed-work information. `usedFallback` alone is insufficient: after full comparisons, the original incumbent may remain best. A zero-comparison `selectedEvaluation === "fallback-only"` is the relevant case, and `baselineComplete` distinguishes the original baseline from a partial linear/deadline-PASS result. Such a disclosure should not reject a legal action, relabel the model, or turn a completed search that kept its incumbent into a warning.

## Source identity at inspection

- OnlineApp.js: `783e1c93918b607a9a489d6cf8e6b133eef0e8c17e7780f86a09b99cbd150080`
- GameController.js: `914a0898c7f5b590407e09d395f25b1999c36fd6a2c5edbaab879ac6742a22e5`
- GameEngine.js: `3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627`
- AIWorker.js: `b6e8aea8a805fa01d793f545cccb62c6e4ccdb52982fa60702f0c5dc5e267f26`
- MultiplayerHardFallback.js: `0df510a7455f94c64d1d77db61b0acc31e14fefea661e83b2eb1c3e47e46a753`
- MultiplayerHardRuntime.js: `252452374945f9dcbb963a8201b83b163dbb8f8218542704aa20541c93f03c43`

The duplicated work and missing fallback disclosure are source-confirmed. Their timing impact and the effect of the proposed fix have not been measured or verified.
