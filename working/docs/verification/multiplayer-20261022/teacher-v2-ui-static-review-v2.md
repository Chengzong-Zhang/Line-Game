# Teacher v2 fix verification — independent static review v2

Status: `PASS_STATIC_FIX_AND_RECOVERY_ARTIFACT_REVIEW`. The two findings in `teacher-v2-ui-static-review-v1.md` are closed for the inspected job version. The v1 record is retained unchanged. No new blocking defect was identified in this follow-up review.

## Source and receipt binding

- Current job SHA-256: `e5d5b9f62d462b3822b581b960079639a68f2be63372e9c82dadf96f3badae9b`.
- Recovery verifier SHA-256: `8bc295edeef757369bc2e0fa41c0e4863c32795089d96f29598f2019c63d8c86`.
- `fixed-teacher-v2-recovery-v2.json` SHA-256: `e9268373b1c84b91ec10ce27ce3b1887bce325b64cc57ab2160d0fab05081e18`.
- All 10 source hashes in the recovery receipt matched the current files. The existing receipt reports 20 recovery checks, completed in 68,904 ms under its 180,000 ms outer limit.

The reviewer independently read and validated the seals, hashes, cell identities and referenced artifacts of both targeted budget fixtures, and inspected the slow-proposal supervisor/progress records. This was file/hash verification only: no game modules were imported and no search, training, arena or recovery suite was rerun.

## Finding 1 closed: no cell-time refund

Each cell now receives a sealed `*.budget.json` before its first computation, binding the run identity, exact teacher/source/point/response/horizon cell identity, configured time budget, creation time and original absolute deadline. Reuse checks the schema and equality `deadline = created + timeMs`; a saved action checkpoint cannot invent a replacement missing budget.

The driver computes remaining time from the persisted deadline. It passes `elapsedPrior + remainingWallMs` to the unchanged kernel, whose resume subtraction leaves only the current wall-time remainder. The driver's beforeStep also checks the absolute cell deadline. Pause, process death, replay and checkpoint I/O therefore consume the same cell wall budget. Old checkpoint elapsed time is diagnostic rather than the budget authority.

Completed or exhausted results bind the budget file hash; final artifact references include every cell budget. Existing results are reused only if the budget hash still matches. Exhaustion is a durable terminal result for that cell and prevents comparison-label assembly.

Independent artifact observations:

| Interruption | Fixed cell budget | Observed wall elapsed | Preserved actions | Final status | Labels |
| --- | ---: | ---: | ---: | --- | ---: |
| PAUSE after checkpoint I/O | 500 ms | 2,200 ms | 1 | BUDGET_EXHAUSTED | 0 |
| SIGKILL after checkpoint | 500 ms | 1,238 ms | 1 | BUDGET_EXHAUSTED | 0 |

Both original budget hashes and deadlines match their receipt entries and final results. Saved checkpoint cell identities also match. The elapsed wall values include time away from execution; their being above 500 ms is the expected exhausted result, not permission to compute another continuation.

## Finding 2 closed: startup acknowledgement precedes the first proposal

The driver rebuilds and validates durable counters, then publishes RUNNING progress at line 183 before `loadLateRuntime` and the selection/proposal loop. Recovery does not publish a zero counter first. The 11-second delayed-first-proposal fixture asserts that launch acknowledges the worker while final verification is still absent, then reaches COMPLETE. The reviewer independently checked its final supervisor/progress identity and COMPLETE state.

The earlier shared launcher source remains unchanged. This fix removes model/proposal work from the readiness wait after counters are reconstructed. Source hashing and counter reconstruction still precede readiness by design.

## Limits

This is an independent static review of the fixes plus consistency checks on another agent's executed recovery evidence. It is not a second execution of that suite. The fixture uses size 5 and a 20-node minimax proposal; it does not establish late-board cost, 1,200-node throughput, teacher quality, qualification success or trained-model strength. The global original-deadline mechanism remains separate and unchanged.

No production files were modified by this review.
