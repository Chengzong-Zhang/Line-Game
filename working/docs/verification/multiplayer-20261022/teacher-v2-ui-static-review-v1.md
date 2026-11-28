# Teacher v2 independent static review

Status: `STATIC_REVIEW_WITH_TWO_ACTIONABLE_FINDINGS`. No experiments or CPU tests were run by this reviewer. Findings were sent to the root and data agents before fixes; a later receipt must identify and verify the corrected source separately.

## Findings

### 1. Cell recovery can refund time after the last action checkpoint

Source: `multiplayer-fixed-teacher-v2.mjs:154–161` and `multiplayer-fixed-teacher-job-v2.mjs:228–247` in the hashes below.

The saved `checkpoint.elapsedMs` is captured before the async onStep write/progress callback. If that callback consumes time and the next beforeStep throws PAUSE/YIELDED, the job rethrows ControlStop without updating cell elapsed time. A hard worker exit after the checkpoint has the same accounting gap. Resumption subtracts only the stale checkpoint elapsed value from `timeMs`, refunding all post-checkpoint time. The global immutable absolute deadline remains intact; this finding concerns the individual cell budget and reported cell cost.

Minimal deterministic reproducer using the exposed `now`, `onStep`, `beforeStep` hooks:

1. Use a cheap nonterminal native or fixture state, horizon 0, cell timeMs 10, and an injected clock initially 0.
2. In onStep, save the supplied checkpoint (elapsed 0), then set the clock to 20.
3. At the next beforeStep, throw a pause sentinel. Preserve the saved checkpoint.
4. Resume the cell from that checkpoint with a new clock fixed at 100. The current implementation uses deadline 110, performs the leaf evaluation and can return COMPLETE.
5. The identical uninterrupted call, without the pause sentinel, reaches timed() at clock 20 and throws FixedTeacherBudgetError. Thus interruption changes whether the 10 ms cell budget is exhausted.

Recommended correction: persist an immutable per-cell absolute deadline before the first attempt and validate it on all retries; or use durable active-attempt time accounting that also closes unexpected exits. Merely updating elapsed on orderly yield does not cover hard kills. The data agent reports root approval for a persistent per-cell deadline and new pause/kill fixtures; this review has not tested that correction.

### 2. The teacher startup handshake depends on finishing its first expensive proposal

Source: `multiplayer-fixed-teacher-job-v2.mjs:128–253` and the shared `multiplayer-fixed-teacher-launch-v1.mjs:70–76`.

The job reconstructs durable counters but publishes its first RUNNING progress only after a continuation action or completed/exhausted cell. The launcher waits only 100 × 100 ms for `supervisor-state.worker_identity`. A valid first proposal/model load/checkpoint replay longer than that threshold therefore produces no identity acknowledgement; the launcher writes STOP even though the frozen worker segment can legally last 30–300 seconds.

Deterministic fixture reproducer: insert a bounded 11-second delay immediately before the first proposal, with workerWallSeconds 30 and a larger total budget. The current launcher reaches “Supervisor did not establish teacher identity” at roughly 10 seconds and stops the job. No training computation is required for the reproducer; it was not executed here.

Recommended correction: after all durable counters have been rebuilt and verified, publish `await progress('RUNNING')` before the selection/proposal loop. Do not publish zero counters before recovery. The qualification-v2 worker already follows this ordering. This fixes proposal latency being mistaken for failure; if source/model loading before counter reconstruction itself can exceed the fixed startup bound, the handshake must distinguish process-start identity from readiness or use an explicitly configured bound.

## Other reviewed paths

No further concrete runtime defect was identified in the inspected scoring and comparison paths:

- The helper computes a labelled nonterminal graph heuristic and does not call territory scoring or mutate an engine.
- Nonterminal assembly recomputes values/margins from saved grid graph counts. Natural terminal generation invokes the native territory scorer and uses tied surviving-winner shares; assembly checks typed terminal fields and their arithmetic consistency.
- Assembly requires one cell for every deduplicated proposed candidate × response × horizon. A timed-out cell suppresses the entire comparison label, and unexamined legal placements do not become negative targets.
- Qualification keeps the fixed sixteen-trial/eight-qualification selections; it requires the fixed eight states to have eligible placement labels and never substitutes a PASS/incomplete state.
- Qualification continuation uses source-bound policies, preserves forced first choices, checks before/after state hashes on recovery, and separately replays committed trajectories with the canonical engine before comparing exact terminal shares.
- Launch/resume continues to bind the unchanged global original deadline. The cell accounting defect above must not be misreported as an extension of the whole-job budget.

This is static inspection, not a new correctness, recovery, strength or teacher-qualification PASS. Terminal area arithmetic validation at label assembly is not independent replay of every teacher cell; the report does not claim that it is.

## Reviewed identities

| File | SHA-256 |
| --- | --- |
| multiplayer-fixed-teacher-v2.mjs | 4a951ec0ab3125f392e5fe0445a38af49ed89f0da405528ae1251d259555ed44 |
| multiplayer-heuristic-value-v2.mjs | 53f1f6f6d515538d73e31393e814b7b2e02c0fde8093d30142c1aaa1222247fb |
| multiplayer-fixed-teacher-job-v2.mjs | 946fde67ab9a8534702ae7fe34fe4c252b4aba1aec5104fb6638a9774771cd81 |
| multiplayer-teacher-qualification-v2.mjs | ac070bc87f2e1a5a61cbd46f484a7198d4f1a587686d4732671f66e3955b4475 |

Production files were not modified.
