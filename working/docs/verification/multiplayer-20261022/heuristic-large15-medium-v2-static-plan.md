# Conditional heuristic-v2 size-15 plan

Status: static plan only. No large-board runner, configuration or game has been
created or launched for this plan. Wait for the unchanged 32-game
`four-tier-development-screen-v2` result and observed throughput before deciding
whether to implement and start this stage. This plan adds no qualification gate.

Reuse the schedule from `runtime-large15-v4-protocol.md`: eight Ultimate/Medium
game attempts, size 15, player counts in order 6, 5, 4, 3, challenger in the first
and last seat, Medium in every other seat, and a maximum of 600 actions per game.
The former 60-minute budget is a planning reference; freeze the actual budget
only after the size-5 result and throughput review. Do not automatically launch
the separate Ultimate/Hard stage.

If this route proceeds, use a new sibling of the heuristic-v2 durable arena,
with separate protocol and output identities. Change only the board, schedule,
action cap and corresponding descriptive report fields. Preserve per-action
durability, native replay on recovery, supervised bounded retries, PAUSE/STOP,
and the original absolute deadline. Do not use the old `evaluate-v2` runner's
public Ultimate route or mutate its frozen evidence.

Copy and verify the exact runtime and candidate package bytes from the accepted
32-game run's frozen snapshot. Keep its candidate identity and
`heuristic-v2-lazy-gnn-anytime-v1` algorithm; do not silently substitute live
files. The existing snapshot includes the necessary size-15 policy assets.
Under its current routing, three-player size 15 uses
`three-player-policy-v1`, while four through six players use
`hex-player-policy-v1`. The three-player v4 search applies only to sizes 5, 7
and 9, so the large-board lineage assertion must reflect that existing route.

Report native natural-terminal territory areas, tied-winner point shares,
truncations with null outcomes, and results by player count and seat. Include
all decision latencies and complete-comparison telemetry. The 600-action cap
does not make an unfinished game a terminal result. These eight descriptive
games do not replace or modify the 32-game gate, establish a universal
one-second bound, or authorize production promotion. Size 15 occurs in
training, so this is not an unseen-size test.

All four candidate flags remain unchanged: `teacherQualified=false`,
`strengthVerified=false`, `productionPromoted=false`, `candidateOnly=true`.
