# Local AI action commit: static continuation plan

Date: 2026-10-23. Status: **STATIC DESIGN ONLY; IMPLEMENTATION NOT APPROVED**.

This document records a source audit and a conditional implementation plan. No product source, model, bundle, accepted protocol or receipt was changed for this document. No game, test, training, browser, service or benchmark was run. A separate agent is preparing a bounded cost diagnostic; this document is not its result. If the discarded probe contributes little to the fixed-position cost, close this optimization direction before adding implementation complexity.

Related audit: `hard-user-visible-latency-static-audit-v1.md` in this directory. That audit identifies the duplicate work and the wider user-visible latency boundary; this document adds exception, feedback and recovery constraints.

## Source binding

The following live files were read and hashed for this static audit. Line references below refer to these versions, not to future edits. The shared worktree already contains unrelated changes, which were preserved.

| File under `web/web前端/` | SHA-256 |
| --- | --- |
| `OnlineApp.js` | `783e1c93918b607a9a489d6cf8e6b133eef0e8c17e7780f86a09b99cbd150080` |
| `GameController.js` | `914a0898c7f5b590407e09d395f25b1999c36fd6a2c5edbaab879ac6742a22e5` |
| `GameEngine.js` | `3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627` |
| `LocalUndo.js` | `8844fce34d440128e0e57982b0903cfe85ddacce62fd4a353aae3f39be7528c7` |

Branch observed: `codex/ai-improvement-recovery-20261021`. Remote observed: `https://github.com/Chengzong-Zhang/Line-Game.git`. No commit, push or deployment was performed.

## Confirmed duplicate work and current guards

At `OnlineApp.js:3247–3254`, an explicit PASS calls `controller.skipTurn()` without checking its result. A coordinate action checks its integer-pair shape, calls `engine._evaluateMove(point, aiPlayer).legal`, then calls `controller._applyMove(point)`. Non-multiplayer empty results also call `skipTurn()` without checking success; multiplayer empty results already throw.

`GameController._applyMove` at line 673 calls native `engine.playMove` at line 675. `playMove` does **not** call `_evaluateMove` for the selected candidate. It repeats the underlying `_addNode` and complete Superko hash work after the speculative result was discarded. Native auto-skip and snapshot legal-move enumeration can independently call `_evaluateMove`; those calls are not the redundant selected-candidate check.

Keep the existing surrounding gate intact:

- Worker instance and request ID; multiplayer READY handshake.
- Current engine, position revision, rules version and current player through `isWorkerResultForRequest`.
- Current profile signature, selected strategy and model identity.
- `canRunLocalAI`, current UI player and ordinary match/replay/pause guards.
- Integer-pair coordinate validation before calling a controller/native method.

The old selected-candidate probe also rejects a resigned player (`GameEngine.js:2182`). Native `playMove` has no explicit resigned-current-player check. Normal live turn invariants should prevent that state, but a replacement helper must preserve a cheap active/current/not-resigned actor guard. It should also reject terminal state before calling an action; this avoids a rejected terminal action refreshing pending terminal territory through its failure snapshot.

Existing workers can return coordinate actions without `type: "move"`. A refactor must preserve that supported shape unless a separate protocol change is deliberately reviewed. No Worker-supplied board or legality flag should bypass native validation.

## Ordinary native rejection paths

The following conclusions are source-derived, not newly executed test results.

| Native path | Mutation before rejection | Restoration/return contract |
| --- | --- | --- |
| Invalid/out-of-board coordinate | `_addNode` checks position first | Returns false before board mutation. |
| Occupied node/non-occupiable point | State checked before `_setState` | Returns false before mutation. |
| Protection zone | Checked before `_setState` | Returns false before mutation. |
| Non-attack three-point restriction | Checked before `_setState` | Returns false before mutation. |
| No connection | Candidate node is written temporarily | Candidate cell is restored. No line/edge was added because no connection was found. |
| Superko | `_addNode` has changed board/edges | `playMove` restores its copied grid and every active player's edge set before false return. History, turn/revisions, skips and player switching occur only after this check. |
| Terminal `playMove` | No move mutation | Returns `success: false`, `reason: "GAME_OVER"`; constructing its snapshot can still settle terminal territory. |
| Native PASS | Game-over check first | Otherwise increments `consecutiveSkips` and `positionRevision`, then finishes or switches/auto-skips, and returns success. It does not increment `turnCount` in this version. |
| Controller PASS while network multiplayer enabled | Does not call native PASS | Returns `success: false`, `reason: "MULTIPLAYER_SKIP_UNSUPPORTED"`. |

`_addNode` at lines 2298–2370 has no later false branch after a connection succeeds. Blocking attack and reconnection mutate grid and edge sets; they do not commit history or turn bookkeeping. Native `playMove` commits history and turn metadata only at lines 2519 onward.

“Restored” here means game semantics, not identical JavaScript object identity. Superko rollback replaces the grid Map and edge Sets with copies. Failure results also call `getSnapshot()` outside replay batches, which can populate deterministic memo caches and enumerate legal moves. Do not assert byte-for-byte object-graph identity as the correctness requirement.

## Exception risk: a prerequisite to removing the probe

The existing `_evaluateMove` has a `finally` at lines 2222–2233 that restores touched cells, edge sets, current player and the previous probe-undo context even if `_addNode` or hash calculation throws. Native `playMove` currently has no equivalent general exception rollback.

Removing the probe alone can therefore turn an exception previously encountered during isolated speculation into a partially mutated live board. There is no current evidence that this exception occurs in normal play, but exception isolation is an existing behavior that the optimization must not silently remove.

### Preferred narrow native option, conditional on ownership and cost approval

Reuse the grid and all-player edge snapshots that `playMove` already creates. Protect only its precommit mutation/check region: `_addNode`, `_computeStateHash` and the Superko membership check. On an exception, restore those snapshots and rethrow the original error. Keep ordinary false and Superko results unchanged.

For the current native implementation, that region has not yet changed history, current player, turn/revisions, skips, resignations or territory values. The new protection therefore need not copy the complete history or perform another speculative move. This is a proposed source-level change requiring the GameEngine owner's review; it has not been implemented or tested.

This narrow protection deliberately does not claim whole-action exception atomicity. Exceptions after history/turn commit, during automatic skips, scoring or result snapshot creation were already outside the old selected-candidate probe's protection. A native PASS has similar post-mutation exposure and does not gain exception atomicity merely because its returned success is checked. Broadening that contract is separate work, not an implied part of this latency change.

### Controller snapshot option, if native changes are excluded

The engine already has `_captureReplayState` / `_restoreReplayState` at lines 2381–2431. The captured data covers grid, every player's edges, complete history, current player, game-over state, skips, resignations, turn/revisions, both territory revisions and copied territory values/polygons.

An opt-in AI path in the controller could capture that state, invoke only the native `playMove` or `skipTurn` inside a `try`, restore on a native throw and rethrow. That catch must close **before** `_setLastAction`, `_syncSnapshot`, state listeners or action feedback execute. On normal native false returns, the current native rejection semantics still apply and no UI state should be synchronized.

This option adds full grid/edge/history copying before every successful AI action. Its cost is not known and could consume the saving from removing the probe. It is a fallback design, not the recommended unmeasured implementation.

Do not wrap all of `_applyMove` in an engine-only rollback. `_syncSnapshot` renders, updates interactivity, emits a state callback and schedules territory work. By the time a later callback throws, the app may already have recorded/saved an action. Restoring only the engine would leave app history, persistence and rendering inconsistent.

## Existing undo does not provide a lightweight transaction

`LocalUndo.js` maintains a private replay engine and actor timeline. It does not expose a live controller snapshot. `OnlineApp.requestUndo` at lines 4351 onward passes settings and an action prefix to `controller.restoreMatchState`.

`GameController.restoreMatchState` at lines 865–1042 creates a new engine and replays complete actions. On success it cancels territory work, replaces the engine, increments its epoch, updates last action, redraws and emits state. Its failure path reports a network error and can update interaction locks. Its internal `previousControllerState` protects an engine replacement attempt; it stores the old engine reference, not an independent snapshot of a live engine before mutation.

Consequently, invoking ordinary undo from the AI catch would add full replay cost and broader observable behavior. It is not a minimal substitute for an action transaction.

## Cache and territory restoration boundaries

- `_snapshotLegalCache` is omitted from `_captureReplayState`. Its key at lines 568–574 contains the full rule-relevant board, edges, history, actor, settings, revisions and resignation state. After semantic restoration, a cache from another state will miss and be recomputed; an unchanged matching key is reusable. `getSnapshot` returns detached move coordinates. Thus cache object identity need not be restored for semantic correctness. Exact equality and malformed cache corruption are not established by this audit.
- `_stateHashCoordinates` caches coordinate parsing and per-cell JSON bytes by coordinate/state. `_getStateHashOrder` rebuilds ordering from current grid keys; `_computeStateHash` reads current grid state. This memo is omitted from replay snapshots and can grow during a rejected probe. The current design does not require its object identity/content to be rolled back to preserve rule state.
- Territory dirty state is the inequality of `_territoryStateRevision` and `_territoryCacheRevision`. Both values and cached territories are captured/restored by the replay-state pair. The narrow native precommit region does not advance either revision or call territory scoring.
- `getSnapshot` calls `getWinner` before copying scores. A terminal position with pending territory can synchronously refresh its cache. For native rejection fixtures, separately test nonterminal clean and dirty territory states. For the AI path, reject terminal results before entering the native method; do not require a raw terminal native failure snapshot to leave display caches unchanged.
- Controller territory workers/fallback tokens and `_territoryPreview` are not part of an engine snapshot. A synchronous native-only rollback before `_syncSnapshot` creates no new controller request. Once controller synchronization has started, engine-only restoration cannot undo those observer effects. No callback or Worker result can interleave inside the synchronous native call, but already queued work still needs its normal engine/revision guards afterward.
- Cached geometry and other deterministic memo allocation are outside the semantic equality assertion. This audit does not certify arbitrary corruption of internal objects or arbitrary exceptions in recovery code.

## Failure feedback must remain equivalent

`GameController._applyMove` updates last action and synchronizes only on success, but calls `_emitActionFeedback` on both success and failure. `skipTurn` similarly emits feedback after its native call. The app's feedback handler can set visible action feedback and has tutorial side effects.

Today an invalid selected move rejected by `_evaluateMove` never calls `_applyMove`: the app reaches its existing AI error catch, terminates the Worker, pauses, saves and shows the general AI failure notice. Simply removing the probe would additionally emit native failure feedback first.

A minimal default-preserving option would add `{ notifyFailure = true }` as a third `_applyMove` argument, leaving its existing second `actingPlayer` argument intact, and as an optional `skipTurn` argument. Only the new AI helper passes `notifyFailure: false`; successful feedback remains unchanged. Human, tutorial, network and other existing callers retain their current defaults. A native false result then makes the helper throw into the existing AI catch without a new action feedback event.

Do not temporarily replace controller callbacks in product code. Do not silently assign returned failed state to `gameState`.

## Conditional implementation shape

Proposed paths, not created by this audit:

1. `web/web前端/LocalAIAction.js`: a small helper used by the real app and focused tests. Validate the current/active/not-resigned actor and nonterminal engine; dispatch explicit PASS or integer-pair coordinates; call the controller exactly once with failure feedback suppressed; require `result?.success === true`; throw otherwise. It must not invoke `_evaluateMove` or independently implement move legality.
2. `web/web前端/GameController.js`: only the default-preserving feedback option, plus the native-only snapshot option if that alternative is specifically chosen after cost review.
3. `web/web前端/OnlineApp.js`: import/call the helper in the accepted RESULT branch while preserving the surrounding request/profile gate and the multiplayer empty-result rejection. Legacy empty-result PASS must also check native success. Leave search, budgets, models, topN, READY timeouts, persistence and error policy unchanged.
4. `web/web前端/GameEngine.js`: only if the narrow exception rollback is approved by its owner. No product source window has been granted as part of this document.

If source ownership or measured cost does not justify this change, retain the existing probe. A written proposal is not a reason to implement it.

## Proposed correctness and timing checks

These are future checks, not claims of passing results. Use new test files/attempt directories; do not rewrite accepted tests or frozen receipts.

### Native/helper regression

Proposed file: `web/web前端/tests/verify-local-ai-action-v1.mjs`.

- Use real GameEngine and GameController native methods, with renderer/timers controlled only at browser boundaries. Cover V2/V3 and 3–6 players on supported default shapes; include alternate shapes where the chosen fixture is valid.
- Cover one legal move, malformed coordinates, out-of-board coordinates, occupied point, protection/three-point/no-connection cases supported by existing native fixtures, explicit PASS, game-over rejection, actor mismatch and resigned actor.
- Build Superko through a real legal move: record its resulting hash, restore the original native state, insert that hash, and submit the same point. Existing precedent: `verify-hexagon-engine.mjs:207–217` and `verify-frame-latency.mjs`. This is a native fixture, not a mock returning false.
- Compare grid, all-seat edges, history, actor, turn/revisions, skips, gameOver, resignations, cached territory values and dirty status on rejected nonterminal moves. Separately observe controller lastAction, renders, state callbacks and feedback. Expected AI control changes remain the existing pause/failure flow; no game action should be recorded.
- For the narrow native exception option, use test-only wrapping of a real internal operation to throw after actual board/edge mutation, and separately after successful native `_addNode` when hash calculation is entered. Assert restored semantics and original error propagation before observers run. Do not claim exceptions outside the chosen protected region are covered.
- For the controller snapshot option, inject a native throw after it has actually advanced metadata as well; assert restoration before any controller observers. Test PASS too if it uses the snapshot option.
- Confirm default controller callers still receive ordinary failure feedback, while the AI helper suppresses only failed feedback and preserves successful feedback.

### Actual app orchestration

Use a fresh focused derivative of `verify-multiplayer-hard-application-session.generated.mjs`, which imports the real OnlineApp and uses real GameController/GameEngine methods. Keep old accepted files unchanged. Exercise READY, stale request/revision/rules/player, changed profile, wrong strategy/model, invalid move, Superko, PASS and legacy empty-result behavior.

Instrument the selected-candidate entry sequence, not a global zero-probe count. Prepare fixture legality before observation; mark entry into native `playMove`; assert the RESULT handler makes no speculative `_evaluateMove` call before that entry and submits at most one native action. Native auto-skip and snapshot enumeration after entry may legitimately probe moves.

### Cost and user-visible timing

First assess the separately prepared bounded fixed-V3-large-position diagnostic for `_evaluateMove`, full native commit and `_captureReplayState` cost. Preserve source/config/fixture hashes, operation boundaries and untouched raw evidence. A tiny isolated probe saving is grounds to stop this proposal.

If implementation is later justified and correctness passes, use one bounded real application measurement for RESULT callback entry through commit and paint opportunity on fixed fixtures. Keep Worker-ready/result, native commit, UI callbacks/persistence and paint timing separate. This proposal removes one main-thread transaction; it does not bound complete response time.

Hard's current 650 ms budget excludes serialization/startup/resource loading and this post-RESULT segment. Its watchdog is cleared before action application. Terminal scoring, legal-move snapshot enumeration, rendering, local persistence and event-loop delay remain outside that budget. Neither existing Worker-message smoke nor this static document establishes a universal one-second response guarantee, strength improvement or absence of all synchronous stalls.

## Continuation decision

Await the bounded cost result and product-source ownership decision. Do not launch additional compute, expand GameEngine changes or implement the helper until the parent task authorizes that next step. Ultimate qualification, model strength, Hard fallback policy and previously closed experiments are outside this document.
