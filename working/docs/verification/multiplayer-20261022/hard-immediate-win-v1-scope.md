# Hard immediate terminal win correction — bounded regression scope

2026-10-23. This is a small correctness change, not a training, strength, speed,
or recovery qualification experiment. Closed experiments remain closed.

The current ranking can keep an incumbent when its score differs from the best
by less than `minimumImprovement`. That rule also applies when an already
evaluated root action has ended the game with a native, unique victory. The
code-level default-threshold example is heuristic 0.99 versus exact victory 1;
it is not a reproduced natural game loss.

Only `MultiplayerHardRollout.js` changes decision logic. After the existing root
action, continuation and completed native scoring, preserve proof that the root
itself immediately won under V3 with at least two remaining players. Require
every response in the complete published prefix to carry that proof. Rank such
proof ahead of unproven estimates and bypass incumbent stickiness only for it.
No extra root probe, scoring call, early exit, candidate limit or budget change.
Corrected selections may change the incumbent evaluated first in later phases;
non-triggering paths must retain output and work parity.

Verification is a finite local regression, externally limited to 55 seconds of
child execution plus 5 seconds for cleanup, with a retained process identity,
incremental case records and no automatic retry. It does not admit long jobs.
Use native size-5 V3 winning-PASS fixtures for 3–6 players, both publication
modes and thresholds 0.02/1. Threshold 1 deliberately exposes stickiness and is
not claimed as a default-setting natural-loss reproduction. Include V2 ties,
nonterminal and losing cases, future-rollout wins, interrupted scoring,
exceptions and source/cache isolation. Any injected scenario is labelled.

The baseline is the original bytes at
`local_artifacts/multiplayer-20261023/hard-immediate-win-v1/MultiplayerHardRollout.baseline.js`,
SHA256 `3cdeeb39220041125038fcfe7c279740d14f84e1b563dd42416d3df121692c31`.
The same baseline bytes are committed as `web/web前端/tests/fixtures/MultiplayerHardRollout.before-immediate-win-v1.txt`. Tests bind the changed source and baseline independently. Only after regressions
pass, build a fresh v7 local bundle and use the existing parameterized bundle
compatibility check with new receipt paths. Preserve all old builds and reports.
Application wiring and generated bundle must agree before reporting delivery.

Acceptance is correctness within these cases. No new training, V3 strength,
universal subsecond response, Ultimate qualification, deployment or push is
authorized by a passing regression. The large-board first-comparison problem
remains a separate unresolved task.
