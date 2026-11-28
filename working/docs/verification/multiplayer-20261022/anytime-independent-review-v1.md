# Independent review of the experimental anytime publication rule

Reviewed and executed on 2026-10-23. This is a correctness audit of the isolated experiment, not a playing-strength or latency promotion.

The reviewed module is `web/tools/experiments/MultiplayerAnytimeRollout.mjs`, SHA-256 `8528c840430fb34c4a2f92c3fec97bd86b5860cc26442ffa11ddcd25cfb5593f`. Live rollout/runtime files were not changed by this audit.

## Result

No correctness issue was found in the publication change. Each phase fixes its entry incumbent and its horizon/response prefix. A root enters the comparison only after every response in that prefix and the complete canonical leaf have finished within budget. Complete response leaves are cached only within the same horizon. The entry incumbent is rescored when the objective changes. Before that rescore completes, timeout returns the preceding publication unchanged. After it completes, the returned list contains only complete rows under the new objective.

The fixed entry threshold is intentionally distinct from requiring a fresh 0.02 gain for every intermediate replacement. It preserves the full-sweep selection rule: after a 0.03 gain, another candidate with a total 0.04 gain can replace it. Scores are monotone within a phase; the prior only participates in the existing root order and tie order.

## Executed checks

`node web/web前端/tests/verify-multiplayer-anytime-experiment.mjs docs/verification/multiplayer-20261022/anytime-experiment-independent-v2.json`

- 33 deterministic configurations and 132 complete phases: every returned root row, rank, score, visit count and phase anchor matches the old full sweep.
- Two interruptions during actual canonical scoring: an incomplete incumbent leaf returns the fallback, while an already completed improvement survives interruption of a later leaf.
- Four response/horizon phase transitions: interruption at the first phase check preserves the preceding complete list; interruption after anchor completion returns only the current objective's complete anchor row.
- The phase-transition interruption uses a deterministic phase/check boundary because canonical memoization may legitimately avoid calling the scorer again. It is not represented as a real-time measurement.

`node web/web前端/tests/verify-multiplayer-anytime-isolation.mjs docs/verification/multiplayer-20261022/anytime-isolation-independent-v1.json`

- 12 independent cases: 3–6 players, each with an actual private-index deadline poll, a canonical-scoring exception, and a policy-scoring exception.
- All caller own-property references and nested state, geometry and cache values remain unchanged. The private index getter is restored. Native traversal methods remain intact.
- Non-timeout exceptions propagate. A subsequent clean evaluation returns exactly the baseline rows.

Each JSON receipt binds its executed sources with hashes verified again after the run. The isolation fixture initially requested an exception at a third policy candidate that a small position did not have; the test was corrected to interrupt its first actual policy candidate before the above successful run. No algorithm change was needed.

## Boundaries and recommendation

An accepted proxy-score improvement is not guaranteed improvement in real win rate, and the 0.02 threshold is not a statistical confidence bound. This is partial-result publication, not mathematically lossless pruning. Complete sweeps agree with the prior implementation; limited-budget action choices intentionally differ.

The separate large-board experiment still finds 4–6-player positions unable to complete the first 12-ply incumbent within the budget. Correct publication alone therefore does not establish a useful large-board difficulty gradient.

A separate frozen experiment using the already computed GNN's legal-placement argmax as the fallback is reasonable. It would make the model affect positions where no comparison completes, but can weaken play, especially at turns 96/128 outside the training-state horizon. Keep ordinary fallback PASS only when no legal placement exists. Report pure-prior fallbacks separately from completed search improvements and require new paired-seat natural-terminal games. Current 4–6-player root-ranking reuse already avoids duplicate medium enumeration; changing fallback does not eliminate the required root scoring or establish a speedup.
