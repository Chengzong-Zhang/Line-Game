# Teacher v2 wiring contract

Initial status: `STATIC_DRAFT_NOT_TESTED_NO_REAL_V2_JOB_PREPARED`.
Subsequent execution receipts are listed at the end; this draft is not itself
a real label, qualification, or fitting receipt.

The v1 native-leaf experiment and its five timed-out cells remain unchanged.
V2 is a separate teacher algorithm: nonterminal leaves use the explicitly named
node/coverage/reach heuristic; natural terminal leaves retain exact native
`territory-v2` areas and winner shares. A native terminal timeout remains an
incomplete cell, and cannot become a heuristic terminal or fallback label.

## Identity and labels

- `multiplayer-fixed-teacher-v2.mjs` exports the unchanged factory and budget
  error API plus `LEAF_EVALUATION_CONTRACT` and `leafContractIdentity`.
- The pure evaluator is `multiplayer-heuristic-value-v2.mjs`. Both files must
  appear in the job's frozen implementation hashes. Job preparation reads the
  exported contract rather than copying a hand-written equivalent.
- Configuration schema: `lifeline-fixed-teacher-job-v2`; protocol schema:
  `lifeline-fixed-teacher-protocol-v2`. `leafSettings` explicitly supplies
  `nodeWeight`, `coverageWeight`, `reachWeight`, and `valueTemperature`.
  The real proposal minimax budget remains 1200 nodes.
- Proposal, checkpoint, cell and label records have explicit v2 wrapper schemas,
  the protocol identity, and `leafContractIdentity`. Inner schemas are
  `lifeline-fixed-candidate-proposals-v2`,
  `lifeline-fixed-teacher-cell-progress-v2`,
  `lifeline-fixed-teacher-cell-v2`, and
  `lifeline-fixed-candidate-label-v2`.
- Nonterminal cells use `scoreKind=heuristic-nonterminal` and
  `marginKind=heuristic-strength-gap`; `areas`, `terminalShares`, and
  `nativeAreaMargin` are null. Terminal cells use
  `scoreKind=native-terminal-share` and `marginKind=native-area-gap`;
  heuristic value, margin, and strengths are null.
- `legal` remains the full legal-placement set. `comparisonIndices`,
  `comparisonMask`, and `conditionalTarget` refer only to the compared subset.
  Uncompared legal moves are never negative labels. PASS selection and fewer
  than two compared placements remain ineligible for placement fitting.
- JavaScript sealed records still use insertion-order
  `SHA256(JSON.stringify(body))`. A sorted-key Python seal is incompatible.

## Fixed sample boundaries

Real configuration binds `selectionPath`, `expectedSelectionSha256`,
`exclusionsPath`, and `expectedExclusionsSha256`. These reference the unchanged
v1 fixed sixteen/eight selection and four permanent cost exclusions. Paths
are checked against that fixed train list before episode contents are read.

Cost calibration uses exactly the four permanently excluded states. Trial
label jobs require `mode=labels`, `labelScope=trial`, and exactly the fixed
sixteen states; ID or observation-hash matches with a cost state are refused.
No v2 real cost configuration, horizon, budget, or job has yet been frozen.
The cost run is needed before choosing the final trial horizon and cell budget.

Full-label preparation is currently rejected. After qualification passes, a
separate complete-label protocol must cover the required earlier and later
train states and independent validation states, preserve the accepted teacher
semantics, and keep heldout episodes closed. The sixteen late trial labels
alone cannot authorize fitting or be presented as the complete dataset.

## Qualification and recovery

`multiplayer-teacher-qualification-v2.mjs` consumes only the v2 real trial
verification with schema `lifeline-fixed-teacher-verification-v2`, status
`COMPLETE_FIXED_TEACHER_V2_JOB`, and evidence tier `TRAIN-TRIAL-LABELS`.
It binds `teacherLeafContractIdentity`, `teacherLeafEvaluationContract`, and
`teacherLeafSettings` into its own v2 protocol and verification.

The selection algorithm and qualification computation remain in the unchanged,
previously frozen `multiplayer-teacher-qualification-lib.mjs`. The gate remains
at least twelve eligible trial labels, at least two per player count, all eight
preselected qualification states usable, then all 48 forced-first-choice
continuations naturally terminal and natively replayed. Under each response
policy, teacher paired mean terminal share must strictly exceed both medium
and GNN. Truncation has null outcome. No sample replacement is allowed.

The v2 launch wrappers keep six-port preflight, detached supervision, the
original immutable deadline, actual-new-process acknowledgement, PAUSE/STOP,
and bounded retries. The teacher worker reconstructs durable counters before
publishing recovery progress, validates the frozen runtime index before import,
and self-stops at its original deadline. Completed cells are immutable.

Two separate bounded recovery fixtures were prepared in the initial draft:
`verify-multiplayer-fixed-teacher-recovery-v2.mjs` and
`verify-multiplayer-teacher-qualification-recovery-v2.mjs`.
Fixture verification statuses and evidence tiers cannot be used as real label
or qualification receipts. No strength or runtime-performance claim follows
from this static wiring contract.

## Subsequent receipts

The teacher job recovery revision 2 passed 20 checks in
`fixed-teacher-v2-recovery-v2.json`. The earlier revision 1 remains available.
Revision 2 binds an immutable first-attempt absolute deadline for every cell;
checkpoint I/O, pause, crash and replay consume the same budget. A resumed
kernel receives `timeMs = elapsedPrior + remainingWallMs`, so its existing
subtraction of `elapsedPrior` leaves exactly the wall time remaining. The
counter restoration finishes before initial RUNNING identity publication, and
publication precedes runtime loading and the first potentially slow proposal.

Qualification recovery passed its unchanged 19 gates in
`teacher-qualification-v2-recovery-v1.json`. It remains a synthetic size5
reliability fixture; no real qualification is implied.

The independent four-state v2 cost run completed all 16 cells in
`fixed-teacher-cost-v2-summary.json`. All were explicitly nonterminal heuristic
cells; no natural-terminal score was used and no full comparison label was
produced. `fixed-teacher-v2-trial-budget-v1.json` freezes both horizons,
responses, and the 30-second cell / 1800-second job budgets after that cost
measurement. The fixed sixteen-state trial is separately identified by
`fixed-teacher-trial-v2-preflight.json`. Its execution does not authorize full
label assembly or model fitting before the real qualification gate passes.
