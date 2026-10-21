# Hex search v5: fast response evaluation

Preregistered 2026-10-21 before v5 complete-game development evaluation.
Only local Web delivery is in scope; no paid compute, server or mini-program.

## Why another candidate

The frozen v4 candidate's development run exposed a 7,578 ms decision. A separate
single-decision replay reproduced the chosen move in 7,137 ms: 6,885 ms (96.5%)
was nonterminal area evaluation, with no change from v1's preferred action. The
original v4 sources and evidence are preserved. This protocol changes both the
leaf heuristic and implementation performance and makes no v4-to-v5 strength
claim from that timing probe.

The v5 candidate inherits exactly the v1 weights/features/temperature and adds
selective search. There are zero gradient updates. Its nonterminal preference is
`softmax((0.7 * reachable_points + 0.3 * occupied_points) / board_points / 0.15)`.
Reachable points include the player's occupied nodes/lines and empty points
reachable without passing through another player's nodes/lines. Occupied points
count mutually exclusive node/line states once. This is a positional heuristic,
not true area or a calibrated win probability. Only actual terminal leaves call
the canonical area updater and compute shared-first-place reward.

Other search parameters retain v4's values: top two v1 candidates within 0.4
score, tactical/low-legal-move trigger, at most one real round of v1 responses,
minimum preference improvement 0.03, and terminal-outcome tiers. Full histories,
Superko, resignations and actual auto-skip order remain part of the rule state.
The candidate supports search only on sizes 5 and 7 with 4, 5 or 6 players.
The frozen candidate/config/source manifests are recorded before the first game.

## Development and FINAL

Development uses the same six size-by-count prefix clusters as v4 development
for a useful matched diagnostic, with 12 prefix actions and BLACK starting.
Each cluster has control (all v1), single (candidate starter) and multi (all
other seats candidate), totaling 18 games. This is a new candidate experiment,
not resuming or overwriting the v4 run. One cluster per cell is insufficient for
a bootstrap uncertainty estimate: report development point effects only, never
the degenerate interval returned by the shared aggregate helper as significance.

The independent FINAL uses a new, disjoint namespace, all starters, the same
two sizes and three player counts: 30 prefix clusters, 90 games. The evaluation
tool schema remains arena v4; candidate and execution versions are v5. This
reuses the audited fixed statistical design without changing its gates.

For each candidate game, measure its candidate seats' average shared-win reward
minus the same seats in its paired control. Average single/multi equally within
cluster, then average the six size-by-count cells equally. Bootstrap 10,000
times within cells, keeping both layouts in each sampled cluster. Four to six
clusters per cell support an application comparison only.

Promotion requires all of: 90 natural terminal games; mean delta >= 0.04;
cluster-bootstrap 95% lower endpoint > 0; each size and each player-count mean
>= -0.05; each lineup mean >= 0; independent replay of all actions and all policy
decisions, simulation counts, terminal areas and aggregate fields. Every game
has a 3,000-action/900-second computation limit; truncation fails acceptance.
FINAL results cannot be used to tune this candidate or to request new seeds.

Also inspect all FINAL candidate-policy calls' recorded decision latency:
nearest-rank p99 (sorted index `ceil(0.99 * N) - 1`) <= 2,000 ms and max <= 8,000 ms
are required before local promotion, followed by real browser/Worker checks
under the existing request timeout. Node results alone do not prove UI timing.

The comparison does not establish strength for human opponents, exactly two
candidate seats, custom initial points, other board sizes or other opponents.
Browser tests for mixed seats are functionality evidence only.

## Durable execution with less redundant writing

Each action still commits one fsynced atomic active-game or active-proof record.
Completed games/proofs remain separately committed. The aggregate checkpoint
and progress are written at safe boundaries rather than redundantly on every
action. Runner active records also carry cumulative run elapsed time, restored
by a validated maximum with completed records/checkpoint, so crashes do not
reset the charged budget. Resuming replays rule actions to rebuild the state;
completed games and already verified policy decisions are not recomputed.

Run the v5 fault-injection tests before any long job, including actual kill,
duplicate/junction exclusion, corrupt inputs, PAUSE/STOP, proof preservation,
source identity and budget non-regression. Reuse the separately tested hidden
supervisor/login helper without changing their original deadlines. Worker
slices are 120 seconds, hard worker limit 150 seconds, abnormal restarts at most
3 and consecutive no-progress exits at most 3. Development arena and verifier
each have a 1,800-second wall ceiling; FINAL arena and verifier each have a
5,400-second ceiling, with feasibility checked against completed development.
Automatic recovery never uses `--resume`. Stop/pause markers are retained.

All stages use one campaign source snapshot. It takes the same three base rule
and v1 policy files as v4 and the new `HexFastSearchAI.js` under the arena's
`HexSearchAI.js` module alias. Manifests identify this mapping and bind exact
bytes. Unrelated checkout work does not alter frozen experiment sources.

Only after evaluation, independent verification and latency gates pass may the
local default change. Keep raw games, logs and checkpoints local; commit compact
configs, hashes, receipts and results. Failed candidates remain recorded, not
silently promoted or relabeled as trained models.
