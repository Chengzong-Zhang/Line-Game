# Static hypothesis: reuse completed rollout action prefixes across horizons

Status: **STATIC REVIEW ONLY / NOT RUN**. This note does not authorize game,
timing or training execution. No application source or frozen experiment was
edited. The current computation window belongs to the separate weight task.

## Finding and priority

There is real duplicate policy enumeration between the 12- and 24-ply stages.
The narrow hypothesis is to retain the chosen native action prefix of a
completed `(root, response-policy)` rollout and replay that prefix natively
in its 24-ply evaluation, without selecting those same moves again. Keep the
original root/response/horizon/publication order, scoring and complete history.
This can help calls reaching the 24-ply stage; it cannot improve a call that
times out while evaluating its first 12-ply root. It is therefore a conditional
deep-search optimization, **not the proposed fix for the observed large-board
zero-comparison problem**. Do not prioritize its implementation over that
problem solely because an apparent one-third saving is available.

## Exact source evidence

Current source snapshot, read without importing game modules:

- `MultiplayerHardRollout.js`, SHA `3cdeeb39220041125038fcfe7c279740d14f84e1b563dd42416d3df121692c31`:
  lines 203–216 restore the same root, apply the root action, then call the full
  `policyActions` enumeration for every continuation action. Lines 237 and
  257 create a new per-response `results` cache inside each horizon. Thus a
  completed 12-ply action prefix is selected from scratch at horizon 24.
- Lines 280–289 evaluate the complete entry root before the first challenger.
  The first `completedRootComparisons` increment occurs only after both
  complete root evaluations. With no early terminal, that is 26 native actions
  and 24 complete continuation-policy enumerations, plus root preparation.
- Lines 83–97 show those continuation choices enumerate and sort the complete
  legal-policy candidate set. `MultiplayerSearch.js:157–213` probes each native
  candidate and computes all features. An unfinished candidate/rollout is not
  a completed comparison.
- `MultiplayerHardRuntime.js:37–40` supplies the same immutable JSON policy as
  self and response policy and fixes horizons `[12,24]`. Its current SHA is
  `252452374945f9dcbb963a8201b83b163dbb8f8218542704aa20541c93f03c43`.

For a root/response pair surviving at least 24 continuation actions, old work
contains 12 + 24 = 36 complete policy enumerations; retaining the prefix needs
24. This is a one-third **enumeration-count** reduction for that pair, not a
one-third time reduction for a call. For terminal paths of length at most 12,
both horizons repeat the same shorter path, so up to half of those repeated
enumerations can be removed. Native action replay, root preparation, scoring,
state restoration and bookkeeping still cost time. Different action states
have different enumeration costs; no wall-time estimate follows from counts.

## Existing evidence explains the zero-comparison boundary

The prior `hard-deferred-root-large-latency-v1.json` has 18 recorded 4–6-player
size-15 calls across reference/candidate. Static reading of the original JSON
shows every one has first-phase `evaluatedRoots=0`, `entryIncumbentScore=null`
and `completedRootComparisons=0`; only 1–6 native simulated actions completed.
Those calls did not reach even the first complete 13-action entry rollout.
None entered the 24-ply stage, so the proposed prefix reuse has exactly no
opportunity on those historical failure paths. These are old V2 diagnostic
observations, not a fresh V3 timing claim.

The current dual-rule `metrics-loop-correctness-v2-r1.json` and its raw fixed
2,000-unit-work records provide a different, small-board applicability check:

- Both three-player lineages finish both horizons, five roots per phase.
- Four-player cases stop inside the 12-ply phase.
- Five-player cases enter horizon 24 but finish no root there.
- Six-player cases finish two roots in horizon 24.

This is enough to locate a potential diagnostic case without starting a new
game. It is not evidence that the proposed prefix implementation is correct
or faster.

## Why this is distinct from previous work

`hard-deferred-root-v1-design.md` and its independently audited 12-case
correctness/24-decision receipts already cover avoiding repeated validation
of unreturned roots from the same complete linear ranking. They retain
fallback validation and validate evaluated roots through native `playMove`.
Root preparation fell from 66.86–169.65 ms to 19.60–47.81 ms in that old pool,
but all nine 4–6-player positions still had zero comparisons. Re-proposing
that mechanism as a new direction would duplicate prior work.

The current prefix hypothesis instead removes repeated *move selection*
across two horizons. It does not change metrics, edge cleanup, crawl, BFS,
feature ordering, pruning or restoration. Current code explicitly scopes its
result cache within one horizon. A focused review of the prior deferred-root,
root-ranking, performance and result notes found no cross-horizon action-prefix
reuse implementation or result. This is a bounded repository-review statement,
not a claim that every historical file was exhaustively searched.

## Required equivalence boundaries before any implementation

Retain only completed prefixes inside a single search invocation. Key by
root, response index, immutable policy identity, rules version and the same
complete initial state/history. Record actual actor, chosen point/PASS and
termination for each native step. Horizon 24 must restore the original root
and replay every prefix action with native `playMove`/`skipTurn`; it must not
inject a board snapshot or reuse a result solely because occupancy matches.
Native failure, actor/history mismatch or an incomplete prefix aborts reuse.

The generic scorer also accepts arbitrary `policy.score()` functions. Those
can be stateful, so skipping calls is not generally equivalent. Restrict any
future implementation to the factory's immutable finite-weight JSON policy
contract; leave arbitrary scorer functions on the original path.

Preserve semantic budget behavior in fixed-work comparisons. Removing actual
enumerations otherwise changes `policyCandidates + simulatedActions` and
advances the cutoff. Record the eliminated per-step candidate charges and
reproduce the original virtual charges/check boundaries for a same-budget
comparison, including an interruption inside a replayed prefix. Report actual
and semantic work separately. Never present added completed work at the same
wall deadline as identical fixed-work behavior or a strength guarantee.

## One minimal future diagnostic, only after a separate resource handoff

No candidate implementation, arena or new fixture pool is initially needed.
Use one source-hash-bound observer on the original Hard code, one worker,
internal 35 seconds/external 40 seconds, no retry. Select the existing native
V3 size-5 two-move setups for three-player linear and six-player linear, with
the existing 2,000-unit work limit and horizons 12/24. Both already entered
horizon 24 in the retained correctness evidence.

At each `evaluateResponse`, record root/response/horizon and continuation
actor/action sequence. Record exact per-step policy-enumeration candidate
charges and inclusive policy-selection time, with state/history observation
outside that timed scope. Compare the first 12-step sequences where both
horizons complete them; preserve the complete engine state before/after.
Require action, actor, full-history and termination equality. Retain the full
measured denominator and distinguish replayable selection cost from native
action cost; do not subtract overlapping inclusive timers.

The output answers only whether repeated prefixes occur under the supported
policy contract and how much *observed duplicate selection work* they contain.
If either prefix comparison fails or the run is incomplete, stop and preserve
the evidence. If it passes, any implementation still needs a separate
same-work trace/budget/exception/terminal verifier before a performance test.
Since this does not touch the observed large-board first-root failure, there
is no reason to run that diagnostic during the current contested CPU window.
