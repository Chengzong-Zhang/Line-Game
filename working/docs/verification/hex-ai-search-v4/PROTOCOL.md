# Hex 4–6 player search v4 — local application evaluation

Preregistered 2026-10-21, before any new complete-game development results.

## Candidate and comparison

The candidate inherits the exact `hex-player-policy-v1` features, weights and
temperature. It adds selective two-action search with up to one round of v1
responses and canonical territory-v2 area at the leaves. There are **zero new
gradient updates**. This is a search improvement experiment, not new training.

Candidate bytes: `web/tools/configs/hex-search-v4-candidate.json`, SHA256
`12009835cfc4a125dc804bf5e361e8c2a053e1b2e4a89f5def3c71f32386f93b`.
Parent bytes: `hex-player-policy-v1.json`, SHA256
`74aa7f945c3ea7ff5ca3edc9e7bdc431dc0ec5ad56d2563ce6d6d24c0494162b`.

The search applies only to sizes 5 and 7, with 4, 5 or 6 players. Other sizes
retain the parent policy. The first returned move is the selected action;
v1 scores and priors must not be used to re-sort the selected result.
Terminal winning shares are not compared as calibrated probabilities with
nonterminal heuristic preferences.

## Development and independent FINAL

Development has six size-by-count cells, BLACK starts, and one random 12-action
prefix per cell. Each cluster contains control (all v1), single (starter is
candidate), and multi (all other seats are candidate): **18 complete games**.
It measures feasibility, runtime and candidate selection; it cannot promote.
Only this frozen candidate is enrolled in this protocol. A different candidate
requires a separately dated development protocol and new run directories.

FINAL uses a disjoint seed namespace and all possible starters: 4 + 5 + 6 per
size, two sizes, **30 prefix clusters and 90 games**. Prefix length 12 ensures
at least two nominal rounds before policy play. Prefixes follow real legal
actions and preserve Superko history. No voluntary passes or resignations are
generated. Each game must reach a natural terminal state, with at most 3,000
actions and 900 seconds of measured game computation. Truncations fail the gate.

The outcome is the candidate seats' mean shared-first-place reward minus those
same seats' rewards in their paired all-v1 control. Single and multi layouts
receive equal weight within a prefix. Six size-by-count cells receive equal
weight. The independent sample unit is the prefix cluster, not the game, seat
or action. Bootstrap resamples clusters within each cell, keeping both layouts
paired, for 10,000 replicates. Four to six clusters per cell support only this
bounded application comparison, not a universal win-rate theorem.

All FINAL gates must pass: mean delta at least 0.04; lower endpoint of the
cluster-bootstrap 95% interval above zero; each size and each player count at
least -0.05; each layout nonnegative; 90 natural terminal games; and independent
verification of **every action and policy decision**, all terminal areas,
simulation counts and all aggregate fields. No FINAL-based tuning or resampling.

There is no formal strength claim for exactly two candidate seats (except when
that is the specified layout, which does not occur here), humans, custom initial
points, other sizes or other opponents. Exactly two AI seats may separately
receive browser functionality testing.

## Reliability and budget

Before a long job, run the algorithm rule/state tests, the new arena and verifier
interruption tests, and the existing supervisor recovery tests. Preserve failed
test attempts and subsequent successful receipts separately.

Use incremental atomic action checkpoints and per-game/proof commits. Resuming
replays already validated rule actions but does not recompute completed policy
checks or completed games. Reject changed sources/config/model/evidence. Freeze
rule sources into each arena and bind them by hash; unrelated checkout changes
must not mutate a running experiment's rule sources.

Launch hidden under `supervise-three-player-job.mjs`, with at most 3 abnormal
restarts and 3 consecutive exits without progress. Workers yield after 120
seconds, with a 150-second supervisor worker cap. Development arena and its
independent verification each have a **1,800-second** wall cap. FINAL arena and
verification each have a **7,200-second** cap, subject to development feasibility.
These are ceilings, not targets. Stages stop as soon as complete or rejected.
No paid compute, server deployment or mini-program changes are authorized here.

The supervisor persists an absolute deadline across ordinary restarts. Automatic
recovery must invoke it without `--resume`; that flag would explicitly renew its
budget and is not part of this protocol. `PAUSE` or `STOP` in the applicable
arena/verification directory requests a safe stop. Resume is an explicit user
operation, not permission to extend a finished budget. Preserve completed game
and proof bytes across recovery. A login recovery entry may restart only an
unfinished, unpaused job whose original deadline has not expired.

## Delivery

Promote only after FINAL and all-policy verification pass; then verify native
Worker integration and actual local browser flows. Keep raw trajectories,
checkpoints, logs and execution trees local. Commit source, tests, this protocol,
frozen configs, compact summaries, hashes and verification receipts. Training,
evaluation, verification, promotion and local UI acceptance remain separate
statuses. Existing v2/v3 results and their expired budgets remain untouched.
