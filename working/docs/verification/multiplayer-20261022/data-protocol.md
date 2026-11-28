# Multiplayer placement-policy data and parent selection

This is a bounded development run, **PILOT-ONLY**. It does not establish a global
model champion, mature playing strength, production acceptance, or deployment.

## Transfer parent

All eight exported GNNs (legacy Grid/Topology and three transfer seeds for each)
played the same depth-2 minimax opponent at 1,500 nodes on sizes 5 and 7 in both
seats. Neural models used four PUCT simulations. All 32 games finished. Three
models tied at four wins; a 12-game round robin on those same sizes and both
seats selected `topology-gnn-transfer-v1-seed2026092202` with 5/8 match points.
Legacy Topology scored 4/8 and legacy Grid 3/8. This is a development tie-break,
not statistical proof of a universal best model. CNN and model-free models were
not screened. All 44 terminal games and their 757 actions were independently
replayed through the frozen canonical rule engine; see `parent-selection.json`.

## Dataset contract

The plan contains 110 trajectory units: player counts 2–6, every integer board
size 5–15, and one training plus one validation trajectory for each cell. Each
trajectory stops at the natural terminal state or 32 actions. A truncated unit
provides policy targets only; it receives no invented terminal reward. A whole
trajectory belongs to one split. The split is fixed before generation.

Two and three players use triangular boards; four to six use hexagons. Every
sample stores the complete pre-action serialized rule state (including Superko
history), chosen action, all legal placements, all 16-feature candidate rows,
and a target of length equal to the board's point count. The target is one-hot
on the minimax search's preferred placement, with depth 2 and a deterministic
1,200-node budget. Alpha-beta pruning removes bounded search branches, not a
top-k candidate subset. The last completed depth is recorded for every sample.
Upper-bound root scores are never interpreted as exact scores or probabilities.
The frozen teacher searches placements only; later runtime changes that also
search voluntary PASS do not retroactively alter these data.

Behavior chooses uniform exploration with probability 0.15; the remaining
probability is divided equally between minimax and the previous lightweight
16-feature policy. Their mixture generates the trajectory; labels come solely
from minimax. Every recorded sample has a target, not a terminal return.

An episode file has `id`, `split`, `gridSize`, `playerCount`, `boardShape`,
`actions`, `samples`, `terminal`, `truncated`, `outcome`, and an integrity seal.
A sample has `features`, `relations`, `legal`, `target`, `basicTarget`,
`candidateFeatures`, `player`, `state`, `actionIndex`, `teacher`, and `behavior`.

`features` has shape N × 11 in this order: empty, own node, own line, any opposing
node, any opposing line, normalized x, normalized y, boundary, own starting
point, any opposing starting point, clipped consecutive skips divided by two.
Coordinates divide by size minus one on triangles and twice size minus one on
hexagons. Boundary means fewer than six physical neighbors. `relations` is
three symmetric adjacency lists with shape 3 × N × variable degree: physical,
own logical edges, and the union of opponents' logical edges.

`candidateFeatures` contains `{index, features: [16 values]}` for every legal
placement, in exactly the order of `legal`. `target` and `basicTarget` have N
entries and sum to one over legal placements. Training must not reinterpret
the point-only action dimension as a learned PASS head.

## Reliability and evidence

Each action commits a sealed step file through a flushed temporary write and
atomic rename, then commits its checkpoint and monotonic progress record. A
valid orphan step is reused after a crash rather than regenerated. Completed
episodes are immutable and content hashed. Run identity binds configuration,
worker source, frozen rule/search/encoding source, and relevant models. An OS
socket lease rejects duplicate workers. Corrupt checkpoints or source drift
stop execution. The existing `supervise-three-player-job.mjs` supervises
workers independently of the initiating terminal and bounds retries and wall
time. `PAUSE` and `STOP` files are respected by worker and supervisor.

`data-recovery.json` records the actual recovery drill. It includes deterministic
byte parity after step interruption, partial-write isolation, duplicate
exclusion, PAUSE/STOP, corruption refusal, supervised abnormal-exit recovery,
and terminal-cache invalidation when recovering after the final action.

The original `data` run was paused at 1,797 committed actions, with 62 completed
episodes, to fix that terminal-cache recovery boundary. Its files remain intact.
`data-v2` imports all completed episodes and the exact in-progress prefix,
without replaying generation or changing rule/search/configuration semantics.
The checkpoint records the old identity and migration reason. The two-player
selection similarly preserved 14 finished games and its current action prefix
when voluntary PASS handling in its neural adapter was repaired.

Raw trajectories, frozen snapshots, execution logs and checkpoints remain under
`local_artifacts/multiplayer-20261022/`. Only compact source, configuration,
summary and verification evidence is intended for version control. The final
dataset auditor validates every action by independent canonical replay, state
and target dimensions, graph symmetry, source/episode hashes, coverage and
whole-trajectory splits; full legal-set comparisons additionally probe the
first and last placement in each episode. Its final report is
`data-summary.json` and its verified publication manifest is
`data-v2/manifest-final.json`.

## Commands

```powershell
node web/tools/multiplayer-data-verify.mjs
node web/tools/multiplayer-data-selection-audit.mjs
node web/tools/multiplayer-data-audit.mjs local_artifacts/multiplayer-20261022/data-v2
```

To pause or stop only this data run, create `PAUSE` or `STOP` in its `data-v2`
directory. To resume an intentionally paused run, use the supervisor with its
same frozen job file and `--resume`. A changed identity or corruption requires
investigation, not deletion of the checkpoint or a relaxed validator.

## Subsequent all-model screening supplement

The transfer-parent selection above describes the lineage frozen before data
generation and remains unchanged. A subsequent separate comparison completed
the missing nine current assets and a five-finalist round robin. Its total is
108 unique naturally terminal games: 68 common-opponent screening games across
all 17 models and 40 finalist games. SAC led the finalist stage with 11.5/16
points; both topology finalists scored 9/16. This later result is a bounded
two-player development selection, not a retroactive change to the dataset,
its parent asset or the first trained candidate. The full protocol, inference
adapter distinction and canonical replay evidence are recorded in
`parent-selection-boundary.md` and `all-model-parent-selection.json`.
