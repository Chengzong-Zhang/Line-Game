# Independent diagnosis of the first multiplayer runtime pilot

This is a read-only diagnosis of completed raw games in `local_artifacts/multiplayer-20261022/runtime-pilot`, not the independent tournament audit or a replacement for it. The frozen runtime and game evidence were not changed. The observed results do not justify promoting the old paranoid-search candidate as a stronger tier.

## Findings that reproduce

1. **Voluntary PASS can waste several turns, but the checked late PASS decisions did not discard a demonstrated win.** In `hard-vs-medium-p6-seat5`, before ordinal 74, CYAN has only `[6,1]` and PASS. A complete exact-root depth-six probe ranks PASS at `-0.6885245901639344` above placement at `-1.8688524590163935`. Placement immediately changes CYAN area 14→16 and WHITE 8→7. Nevertheless, counterfactual play from either first action reaches the same final areas `{BLACK:0, WHITE:9, PURPLE:15, GREEN:10, ORANGE:8, CYAN:13}`. This remains true with all-medium continuations and with the original hard/medium assignment. Keeping the original tiers takes 17 remaining actions after PASS versus 11 after placement. Thus this is a fixed delay example, not evidence that banning PASS alone improves win rate.

2. **A second PASS example also preserves the losing outcome.** In `ultimate-vs-medium-p5-seat4`, before ordinal 56, ORANGE passes despite legal `[1,6]`, `[0,7]`, `[1,7]`. The exact-root probe completes depth four and ranks PASS at `2.5737704918032787`, above `[1,6]` at `-4.39344262295082`; its attempted deeper iteration times out. Both first actions followed by the original tier assignment end at `{BLACK:6, WHITE:6, PURPLE:5, GREEN:21, ORANGE:15}`, taking 30 versus 28 remaining actions. The all-medium continuation also produces equal outcomes for both first actions. These controlled continuations do not support calling the initial PASS a lost winning opportunity.

3. **The cheap leaf ranking demonstrably disagrees with canonical territory.** At the recorded state after `hard-vs-medium-p6-seat0` ordinal 18, BLACK has no territory while GREEN and ORANGE each have area 6, yet BLACK's relative heuristic is positive `0.9344262295081968`. Its reach 38 exceeds GREEN's 34 despite BLACK having fewer nodes and occupied cells. Conversely, after `hard-vs-medium-p4-seat3` ordinal 15, GREEN leads exact area 17 to PURPLE's 11 and WHITE's 9, but its heuristic is negative `-0.3442622950819672`; PURPLE's reach 36 exceeds GREEN's 33. After `hard-vs-medium-p5-seat0` ordinal 35, BLACK leads area 13 to ORANGE's 9 yet gets heuristic `-2.6885245901639343`. These are fixed evaluator disagreements, not proofs that current area alone is an optimal long-term value function.

The scan includes all 99 challenger moves in the eight completed hard-vs-medium games. It found one positive-heuristic/negative-current-area-margin state and multiple negative-heuristic/positive-area-margin states. The heuristic uses `15*nodes + 8*coverage + 20*reach`, where reach credits every touched empty connected component to each touching player. It does not score actual enclosed territory. Terminal nodes use canonical territory, so approaching termination abruptly changes the value's meaning and scale.

## Mechanisms and priorities

**Priority 1: replace the opponent coalition assumption for the stronger runtime.** Every non-root actor currently minimizes only the root's scalar score, even where that actor could improve its own winning share by another move. With 4–6 players and completed depths often 3–4, the search frequently cannot finish a full player rotation. The tree consequently spends its budget on sequences that assume jointly hostile opponents and has little reliable self-response horizon. Self-interested opponent-policy rollouts with a canonical territory/share endpoint are a concrete alternative to test against the same frozen pilot. This diagnosis does not claim a MaxN or rollout policy is stronger until independently played.

**Priority 2: align nonterminal and terminal evaluation with the actual outcome and retain the proven baseline on incomplete work.** The current leaf is roughly on a tens scale, whereas a terminal shared win is `100000/k` and a loss is `-100000`. A guaranteed shared win can therefore dominate every unresolved heuristic leaf. Positive tie value is not intrinsically wrong when the objective itself awards `1/k`; the problem is comparing that exact outcome to a differently scaled, uncalibrated heuristic. No immediate terminal-draw-versus-nonterminal-root counterexample was found among the completed three-player pilot states. Do not present the scale observation as a proven primary cause of the losses. Canonical rollout endpoint scoring and adoption only after a complete root comparison directly address both valuation consistency and deadline stability.

**Priority 3: treat disabling voluntary PASS as an ablation, not the main repair.** It removes the reproduced delays but the tested counterfactuals retain their losses. A full no-PASS policy may also suppress legitimate endgame decisions. The earlier independent search test already has a legal voluntary-PASS optimum, so globally excluding it cannot be described as equivalent pruning. A response-policy rollout that uses placements while they exist can be tested as a modeling choice, while preserving a legal fallback and explicit evidence boundaries.

The frozen training targets came from the same shallow heuristic teacher. Further fitting to those targets alone cannot establish that the evaluator or opponent model became correct; a revised policy needs fresh strength evidence and, if used as a teacher, a distinct dataset identity.

## Exact local evidence and reproduction

| Artifact | SHA256 |
| --- | --- |
| `pilot-diagnostic-probes-v1.json` | `847673c61525a7815d55a793caec6115ad6ccc010e7f57c37a86c7e7d78d4ea7` |
| `pilot-diagnostic-continuations-v1.json` | `cdd85dfd54f8e58da643142e9872e09d68e93dbb8f492989aa7d36571fbfbc16` |
| `pilot-leaf-ranking-v1.json` | `22334c31cd8be81156eed5facd4768a4cefd7c1c16a72e905093f31cefbf33e1` |

These raw probe reports remain local under `local_artifacts/multiplayer-20261022`. Each fixed case binds its source game/step hash. The probe runtime is the original pilot snapshot: `MultiplayerSearch.js` SHA256 `56f70bc6996c67ff341114b1a204e0e8fa4ea719af0d536d824de0a825558cda`, `GameEngine.js` SHA256 `b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0`.

```text
node web/tools/diagnose-multiplayer-pilot.mjs local_artifacts/multiplayer-20261022/runtime-pilot <new-probe-report>
node web/tools/diagnose-multiplayer-pilot-continuations.mjs local_artifacts/multiplayer-20261022/runtime-pilot <new-continuation-report>
node web/tools/diagnose-multiplayer-leaf-ranking.mjs local_artifacts/multiplayer-20261022/runtime-pilot <new-ranking-report>
```

Search probes use explicit per-call time limits. Continuations are bounded to 40 actions and 12 seconds per branch; all eight reported branches reached genuine terminal states. Timing and completed depth may vary with machine load. None of these scripts modifies the frozen pilot.
