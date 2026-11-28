# V3 teacher calibration: first cost-screen decision

Status: **PRE-EXECUTION DECISION; IMPLEMENTATION AND RECOVERY GATES PENDING**.
Date: 2026-10-23. This authorizes preparation of the bounded screen below,
not the draft's 16 continuations, fitting, teacher qualification or promotion.
The original `v3-teacher-calibration-decision-draft-v1.md` remains unchanged.

## Question and scope

Can the new native-V3 adapter generate the fixed three-player size-5 root,
save one completed proposal, and advance one teacher-style continuation with
durable progress inside a small fixed wall budget? This is a cost and recovery
screen. It cannot measure paired preference alignment or establish budgets for
all player counts. There is no alternative root, seed, candidate or repeated
timing attempt after observing its result.

The screen uses only player count 3, the default triangle and default starting
positions. Generate the root with exactly 12 explicit decisions by the current
full product Medium. Successful placements and explicit PASS each count once;
native automatic skips do not count separately. Record each actor and each
seat's realized decision count. This explicitly replaces the draft's ambiguous
"four complete rounds" with `4 * playerCount` decisions. An earlier natural
terminal is a missing root, not an invitation to substitute another position.

Persist the full Medium's root first choice before one call to
`MultiplayerSearch.MultiplayerMinimaxAI.getTopMoves(..., Infinity)` with
`depth=min(playerCount+1,6)`, `timeMs=Infinity`, `nodeBudget=1200`,
`pruning=true`, `allowPass=true`, `exactScores=false`, and no learned prior or
weights. Preserve completed depth, all returned bounds and search statistics.
The first differently keyed action, including PASS, is the contrasting
candidate only if a complete search iteration exists. The node budget counts
recursive visits, not root preparation or native scoring; an interrupted call
has no completed proposal. Do not replace it with a partial ranking or run
another completed search to seek a different ranking. A bounded recovery may
recompute an interrupted, uncommitted step; record that attempt and charge all
its time to the original envelope. A missing completed ranking or distinct
contrast ends the screen with that explicit reason; no prefix is substituted.

Follow the Medium candidate under the old teacher's **medium-linear** response
for at most 24 additional explicit actions. The original root actor and all
opponents therefore use medium-linear in this screen. The general adapter also
names the distinct simple300-linear response, but that response is not another
cost unit. Product Medium for three-player size 5 is the fixed v4 search policy;
the continuation's linear policy is a different, explicitly identified role.
No forced PASS, resignation or heuristic terminal adjudication is permitted.

Capture the old heuristic at response horizons 12 and 24 from this one prefix.
If the game ends first, use and label native terminal identity at those later
horizons. A horizon already observed as nonterminal must never be backfilled
with a later terminal outcome. A nonterminal stop at 24 is a completed cost
prefix, not a completed natural-terminal calibration unit.

## Numerical meaning

Keep the existing nonterminal helper unchanged: weighted node/coverage/reach
strength, softmax scale `N * 0.12`, and strength gap divided by valid board-point
count `N`. It is not native area or a calibrated win probability. At a natural
terminal use exact V3 areas, tied surviving winner shares and the actor-minus-
best-surviving-opponent area gap divided by `N`; cross-check native `getWinner`.

For any later paired diagnostic, preserve the old teacher's primary mean cell
score, secondary mean typed margin, then coordinate/PASS tie order. Compare
finite JavaScript doubles exactly, with raw differences retained and no
post-result tolerance. A coordinate tie break is not an informative preference.
Winner-share and area-gap alignment must be reported separately. Pure
nonterminal forecasts, mixed aggregates and all-terminal identity checks are
different evidence categories. This screen contains no paired alignment result.

## Admission and fixed resource envelope

Before the first real screen, review and bind the new core, model/source
closure, worker, launcher, supervisor and deadline guard. Pass a separately
bounded real-core restore check and a synthetic supervision check. The latter
must exercise committed-step crash recovery without repeating that step,
PAUSE/resume without budget extension, duplicate rejection, corrupt source or
checkpoint rejection, STOP and a blocked synchronous step at the original
deadline. Preserve failed attempts; do not alter a frozen expectation to accept
different bytes. Only the designated agent may compute, with fresh process and
source checks and an explicit handoff.

The real screen has an immutable **60-second total wall envelope**, including
startup, validation, restore, decisions, snapshots and durable writes. The
worker stops admitting new steps by 52 seconds at the latest. With the existing
guard and three-second stop grace, STOP is scheduled at 50 seconds; thus 52 is
an upper admission limit, not 52 seconds of guaranteed computation. Supervisor
retries and pause time consume the original envelope. No refund or deadline
extension is allowed. At most two abnormal restarts are permitted; two
consecutive exits without durable progress exhaust recovery. A separate outer
supervisor starts its clock before launcher preflight, writes STOP at 50
seconds, begins forced cleanup at 57 seconds, and reserves the remainder of its
60 seconds for reaping and evidence. Its synthetic-only six-second exercise
uses STOP at two seconds and forced cleanup at four seconds; that switch is
rejected for real protocols. The old launcher's internal deadline starts later
and is not evidence for the full outer envelope. Actual elapsed time and cleanup
must pass; file-system/OS operations do not establish a universal hard-real-time
guarantee merely from these timer constants.

Every committed root/proposal/continuation step is durable and integrity
checked. A resume consumes validated progress rather than replaying completed
work. Interrupted writes remain isolated. The original cost root and prefix
may later be imported by exact hash under a new, explicitly reviewed protocol;
the completed screen itself is not resumed or relabelled as a full diagnostic.

## Decision after the screen

Report startup, root-generation, baseline/proposal, continuation/checkpoint and
terminal-score costs separately where measured, together with original-deadline
compliance and process cleanup. A slow, missing, censored or otherwise incomplete
screen is useful evidence; it is not grounds to change this screen and retry
for success. Only a separately designed next stage may address a newly observed
failure mechanism. Four-count and natural-terminal coverage remain open until
observed under their own reviewed bounded plan.

No product source, model, search budget, existing result, Ultimate admission or
application bundle changes in this screen. Existing completed V2 training and
matches remain completed and are not rerun.
