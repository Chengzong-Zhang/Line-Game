# V2 candidate model and teacher lineage

The implemented route transfers the policy of the bounded two-player development
winner SAC into a multiplayer GNN by supervised distillation. It does not copy
SAC weights into a graph network, establish a universal two-player champion, or
establish a mature multiplayer Ultimate. This note records existing evidence;
it does not modify a frozen training or data protocol.

The selected two-player teacher is `sac-all-sizes-e2000`, asset SHA-256
`63a1b80b456427a2545a31ff9af209fdde1f9cf8d41ae6984f36c09c116932bd`.
All 17 current assets received four common-opponent screening games. Five tied
leaders entered a complete 40-game round robin, in which SAC scored 11.5/16
(0.71875). All 108 unique games reached natural terminals and passed native
replay. The comparison covers sizes 5/7, both seats, the specified minimax
opponent and shipped inference adapters: graph/CNN networks use PUCT4 while
model-free entries use their greedy runtime. It is development evidence, not
an equal-compute or all-size statistical championship.

The initial transferable graph parent was
`topology-gnn-transfer-v1-seed2026092202`. Its architecture can encode variable
board topology and the relative multiplayer observation already used by the
runtime. SAC uses incompatible MLP tensors; simply assigning those tensors to
the GNN would not transfer a valid model. Instead, 592 original two-player
targets were replaced with `0.65 * minimax + 0.35 * SAC`, conditioned on legal
placements. The complete 592 distributions and mixtures were independently
recomputed. Original states, legal masks, actions, simple-policy targets and
trajectory splits were preserved, and all 88 original multiplayer episode
files remained byte-identical. This is the concrete use of the selected SAC
teacher, limited to its valid two-player domain.

The current parent weights follow the selected lineage:

1. The transferable two-player GNN receives 300 multiplayer minimax-label
   updates. Original trajectory behavior includes minimax, the existing light
   AI and random exploration. Simple AI retains its independently fitted
   16-feature policy from this stage.
2. A separate experiment starts from those weights and selects 100 further
   updates with the 592 SAC/minimax mixed targets.
3. A separate rollout/Medium-label experiment executes 100 updates and selects
   step 75. It retains the original 3,323 samples, including the SAC mixtures,
   and adds 176 unique multiplayer-state labels with a declared weight of eight
   copies each. Only 28 complete all-root 24-ply comparisons supply rollout
   labels; the remaining 148 use the actual Medium policy, verified against its
   application route. These copies are loss weights, not independent states.

Thus the selected parent contains a 300 + 100 + 75 update lineage, with asset
SHA-256 `34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a`.
It is stored in `local_artifacts/multiplayer-20261022/training-rollout-v1/output`.
The executed third-stage 100 updates must not be substituted for the selected
75 in a weight-lineage claim.

The new v2 proposal retains that parent and samples six new multiplayer, three
old multiplayer and one SAC-replay batch per ten updates. Within new data,
four of five draws use ply 96+ and one uses ply 32/64; player counts 3/4/5/6
rotate. Old multiplayer full-legal targets and two-player SAC mixtures remain
unchanged after explicit permanent cost exclusions.

New teacher proposals use the GNN, Medium, the 300-update simple policy and
the fixed-budget multiplayer paranoid minimax, retaining their first choices
and second placement rankings, up to eight deduplicated candidates. PASS is
included only when an original first choice selects it. Each candidate is
compared over 12/24 plies against Medium and simple responses; the actor's
subsequent moves use Medium. Complete comparisons produce a conditional
softmax target over the compared placements. Uncompared actions have no
negative label, incomplete comparisons are omissions, and PASS-selected labels
cannot train a placement choice. Nonterminal scores are declared graph-count
heuristics, not native territory scores or calibrated win probabilities.

The teacher remains unqualified. Fitting, numerical parity, playing strength,
four-tier ordering, browser response time and promotion retain separate gates.

## Bound compact evidence

| Existing artifact | SHA-256 |
| --- | --- |
| `all-model-parent-selection.json` | `c79b25b9a6b589eeb7b81ff4a951b5e0a0fbd969534f232468dedfbac40a05f1` |
| `sac-overlay-independent.json` | `2f688d78f6d02f62a51d25c816ee42da891ff8b2615abcdb91075b88e301f85d` |
| `rollout-overlay-medium-runtime-v1.json` | `f74140bc4d064de2c363b620ac0d36190dda0bbb157f88766de90705decc97ce` |
| `assembly-independent-v3.json` | `39c2110372983f079a50e1cb613a19d050dda5c9c29a5bd48070a9d578e193eb` |
| `../../../web/tools/configs/multiplayer-heuristic-training-v2.draft.json` | `0c2124f96c1a66401b9499af6b79a4ee4e6e954a3eb499808bd3cc2c1a828136` |

The first four paths are relative to this note. The draft remains non-runnable:
its real input/proof hashes and absolute fitting budget must be set only after
complete assembly and actual process/worker-segment cost checks. The source
contracts are `multiplayer-fixed-teacher-v3.mjs` and the unchanged
`multiplayer_policy_training_core_v1.py`; no current model has been promoted
by this note.

## Actual v2 continuation now completed

The separate scope300 config was frozen after real data, recovery, cost and
supervised cold checks. The actual v2 fit executed 400 updates and selected
the fixed-rule validation winner at update 325. See
`heuristic-v2-fit-result-20261023.md` and
`heuristic-training-scope300-v2-r1-summary.json` for exact identities and the
complete attempt history. The selected asset SHA256 is
`03ce98c82fdd79d1fe9521d0231ed3c77c6e0dd9841d4a9d7e8e025fbf7906f0`.
It passed actual Float32/CPU-CUDA/Node numerical verification on 96 probes.

This extends the same GNN lineage by 325 selected updates, with SAC knowledge
still supplied by replay labels. New conditional validation CE decreased from
2.199431434 to 1.627553646, while old full-legal validation CE increased from
1.841747327 to 2.285482030. The candidate has not demonstrated an overall
strength improvement, teacher qualification or promotion.
