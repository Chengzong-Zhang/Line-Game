# What “the strongest two-player model” means in the available evidence

The available results do **not** establish one global winner across all 17
two-player models. The current multiplayer parent is the winner of a bounded
development screen among the eight GNNs whose weights can be transferred into
the multiplayer graph model. These are different claims.

| Existing evidence | Actual comparison | Supported conclusion |
| --- | --- | --- |
| `research/iclr2027/D14_D16_RESULTS.md` | Three representations, five training seeds, sizes 5/7/9 | No stable global ordering. Padded-CNN's direct scores against Topology-GNN are 0.60, 0.30, 0.50 on those sizes. Formal artifact completeness is not a universal strength claim. |
| `docs/verification/all-ai-posttraining-20261021/neural-arena-summary.json` | 17 distillation candidates, 12 games each, **each against its own parent** | CNN transfer seed 2026092203 distill has the largest displayed score, 10/12 = 0.8333. This is the largest parent-relative improvement screen, not a cross-model championship. |
| `docs/verification/ai-improvement-round2-20261021/neural-confirmation-assessment-v2.json` | Seven selected candidates, 60 games each, again against their respective parents | None passes the registered promotion gate. CNN seed03 scores 0.5667, Grid seed02 0.575. The denominators and opponents do not create a global ranking. |
| `docs/verification/neural-terminal-headonly-r3/RESULTS.md` | CNN and Grid terminal-head candidates against their respective parents | Both fail promotion. Final mean scores are 0.4833 and 0.5583. |
| `parent-selection.json` in this directory | Eight transferable GNNs against one fixed minimax opponent; then the three tied leaders against each other | Topology-GNN transfer seed 2026092202 is the current development transfer parent. This does not compare it with the excluded four CNN and five model-free entries. |

The minimal additional comparison would retain this round's opponent, board
sizes, seat swaps and budgets, screen the remaining nine models in 36 games,
then compare their leading finalists with the current GNN finalist. It needs a
new frozen protocol and correct `ModelFreeAI`/CNN adapters, not a sort of the
old parent-relative table. No such additional run was started for this audit.

If a CNN or model-free model wins that comparison, its architecture cannot be
copied into a GNN by assigning tensor names. A small, separate two-player
distillation stage can query its policy on canonical triangular states and
train the GNN on the same legal point-index distributions, preserving a
whole-trajectory train/validation split. The GNN can then continue the existing
multiplayer minimax distillation. Two-player CNN/MLP inference must not be
silently treated as validated on a six-player 631-point hexagonal board.

These facts were read from the current repository artifacts during this task;
they are not inferred from loss decreases, model labels, or old memory alone.

## Supplement: complete current-asset development comparison

After the initial audit above, the remaining nine models were screened in 36
new games under the same frozen size-5/7, both-seat, depth-2/1,500-node minimax
opponent protocol. Combined with the original 32 games, all 17 shipped assets
now have four screening games each. Research networks use PUCT with four
simulations; model-free entries retain their shipped greedy `ModelFreeAI`
inference. This is not an equal-compute architecture comparison.

Five models tied at 4/4 against that common opponent. Their complete round
robin reuses the original 12 GNN games unchanged and adds 28 games involving
PPO and SAC. Every pair plays four games; each finalist plays 16 games.

| Finalist | Match points | Score |
| --- | ---: | ---: |
| SAC all-sizes e2000 | 11.5/16 | 0.71875 |
| Legacy Topology-GNN | 9/16 | 0.5625 |
| Topology-GNN transfer seed 2026092202 | 9/16 | 0.5625 |
| Legacy Grid-GNN | 6.5/16 | 0.40625 |
| PPO all-sizes e2000 | 4/16 | 0.25 |

SAC is the winner of this bounded current-asset development comparison. The
initial transferable GNN parent remains the unchanged lineage of the first
multiplayer training run. A separate teacher-policy distillation stage may
transfer SAC's two-player behavior into that GNN; the incompatible parameter
architectures do not support direct weight copying.

All 108 unique games reached natural terminals. The original 44 games/757
actions and the added 64 games/1,089 actions passed canonical replay. See
`all-model-parent-selection.json`, generated with
`node web/tools/multiplayer-data-complete-selection-audit.mjs`. The 68-game
screen and 40-game finalist stage are **PILOT-ONLY**, restricted to two board
sizes, these inference adapters and these opponents. They establish neither
an all-size global champion nor mature multiplayer playing strength.
