# Conditional v4 size-15 full-game development check

Prepared before execution; not launched. This replaces the immediate plan for
size-7/9 expansion with a test aimed at the user's large-board concern. All
earlier size-7/9 plans and v3 failed gates remain historical evidence.

The planned coverage is sixteen games: Ultimate against a field of Medium and
against a field of Hard, each with player counts 3/4/5/6 and the challenger in
first/last seat. Before this starts, size-5 `runtime-pilot-v4.json` must satisfy
every unchanged `four-tier-development-screen-v2` condition, and independent
source/asset/publication checks must have passed. A failed gate does not permit
launching this as though the candidate were accepted.

## First stage: eight Ultimate/Medium games

Use `multiplayer-data-runtime-large15-medium-v4.json`: size 15, four player
counts, two challenger seats, 600 actions per game and 60 minutes total wall
budget. Run player counts in order 6, 5, 4, 3 so the first two games exercise the
large hex board rather than extrapolating from the smaller three-player triangle.
Every other seat uses Medium. Only this eight-game stage is currently
configured. Record all completed actions and games incrementally and stop on
the existing PAUSE/STOP markers. Ten-minute supervisor worker segments, bounded
automatic recovery and validated state identity remain required.

The 600-action cap is a resource bound, not a definition of a finished game.
Natural terminal games use canonical territory-v2 scores, tied winners split one
point, and nonterminal capped games receive no assigned win/loss share. Report
terminal coverage explicitly; if games truncate, this stage has not completed
eight full-game outcomes. Do not fill missing outcomes with heuristic scores or
claim the large-board strength goal was met.

A conservative planning estimate with 650 ms Ultimate and 300--600 ms Medium
decisions gives roughly 31--49 minutes for all 4,800 actions at the cap, before
I/O and nonsearch rule costs. This is an estimate from the decision budget and
observed latency range, not a measured throughput promise. After the first two
games, report actual actions/second, rule/I/O overhead where measurable,
terminal counts and remaining wall budget. Keep that calibration descriptive;
do not silently change caps or budgets mid-run. Preserve the measured result
even if it invalidates the estimate.

## Conditional second stage: eight Ultimate/Hard games

These games remain planned, not configured or launched. With eight games of
600 actions and approximately 650 ms for every action, just the decisions could
take 52 minutes before I/O/rules. Therefore do not promise all sixteen games
fit into the first stage's 60-minute budget. Use the first stage's measured
throughput and termination data to freeze a separate, explicitly bounded
second-stage protocol before launch. Do not reduce action caps merely to call
the result complete, rerun finished games, or mutate the first-stage protocol.

## Candidate binding and reports

Use exactly the candidate that passed the v4 size-5 gate, including the frozen
engine, Runtime, search, model implementation and learned assets. Verify this
against `runtime-pilot-v4/frozen` and its `frozen-files.json` before preparing any
large-board directory. The current live tree is not automatically equivalent.
If live files drift, copy and validate the accepted frozen snapshot through a
reviewed preparation path; do not let the normal live-freeze launcher silently
substitute a new candidate. A new algorithm, model or unvalidated engine needs a
new version and gate.

For each stage report outcomes by player count and seat, terminal/truncation
rate, share and reference 1/playerCount, complete pairwise comparisons versus
complete all-root phases, GNN-fallback usage, and latency including all decisions
over one second. Stage-level incomplete games are not evidence that the AI lost
or won. No automatic mature-model promotion follows a small descriptive sample.
Size 15 appears in training, so this is not unseen-size or zero-shot evaluation.

After a completed first-stage manifest, run:

```powershell
node web/tools/multiplayer-data-evaluate-audit.mjs local_artifacts/multiplayer-20261022/runtime-large15-medium-v4 docs/verification/multiplayer-20261022/runtime-large15-medium-v4.json
node web/tools/multiplayer-data-anytime-audit.mjs local_artifacts/multiplayer-20261022/runtime-large15-medium-v4 docs/verification/multiplayer-20261022/runtime-large15-medium-v4-anytime.json
```

The prerequisite, exact-snapshot preparation and launch are intentionally
separate from these post-run commands. Raw trajectories, checkpoints and logs
remain local; compact outcomes, hashes, recovery receipts and independent
audits belong in version control.

## Pre-launch recovery-budget clarification

During the size-5 run's deliberate browser-isolation pause, the generic
supervisor's explicit `--resume` path was found to reset its deadline. Preserve
that evidence and its source; do not edit a supervisor already bound to a run.
The first-stage large-board run must therefore start the independent
`multiplayer-data-deadline-guard.mjs` with the original supervisor
`deadline_epoch_ms` as an immutable absolute deadline. The guard writes STOP ten
seconds early, allowing the existing three-second checkpoint grace and polling
overhead. Record its receipt beside the job. Pause/resume does not refresh this
guard's original deadline; if the guard itself is restarted, reuse the deadline
from its recorded receipt, never the reset supervisor deadline.

`original-deadline-guard-v1.json` verifies early completion, deadline STOP,
corrupt-state failure closure and duplicate exclusion. This supplemental process
does not replace the existing supervisor's checkpointing and worker recovery.
On resume, verify the guard is active or restart it with that same recorded
absolute deadline before resuming the worker. A STOP or corruption from the
guard is a termination signal, not authorization to extend or reset the budget.
