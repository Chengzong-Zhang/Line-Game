# Hard V2 fixed-opening development comparison

The frozen Hard V2 candidate passed both preregistered development gates after
independent native replay of all 16 games and 1,212 actions. Every game ended
naturally; none reached the 200-action cap. This is a size-5, fixed-opening
development result, not statistical noninferiority, a large-board result, or
acceptance of the complete four-tier AI system.

The candidate earned 6.5 terminal winning shares in eight games (mean 0.8125),
versus 3.5 for the fresh canonical Hard baseline (mean 0.4375). Both faced the
original Medium policy in all other seats. The paired total difference was +3
and the paired mean difference was +0.375. A shared win contributes its exact
fraction; these numbers are not raw sole-win counts.

| Players | Candidate seat (zero-based) | Candidate share | Fresh baseline share | Difference |
| --- | --- | --- | --- | --- |
| 3 | 0 | 0.5 | 0.5 | 0 |
| 3 | 2 | 0 | 0 | 0 |
| 4 | 0 | 1 | 0 | +1 |
| 4 | 3 | 1 | 0 | +1 |
| 5 | 0 | 1 | 1 | 0 |
| 5 | 4 | 1 | 0 | +1 |
| 6 | 0 | 1 | 1 | 0 |
| 6 | 5 | 1 | 1 | 0 |

`hard-only-development-screen-v1` passed with all eight candidate games
naturally terminal, all actions and identities native-verified, and mean share
above 0.2375. The additional `same-eight-opening-nonnegative-share-v1` passed
with all eight pairs naturally terminal and paired total share difference
nonnegative. Neither gate was changed after observing games.

Across 156 candidate decisions, elapsed policy time had median 465.0254 ms,
p95 650.7436 ms and maximum 652.7346 ms. No measured decision exceeded one
second. The candidate completed 1,820 root comparisons and every decision
completed at least one. The fresh baseline's 119 decisions had maximum
652.6175 ms. Baseline `completedComparisons=0` in the generic audit diagnostics
means that the older canonical search does not expose this rollout metric; it
does not establish that the baseline performed no search. These are local
worker policy timings, excluding browser rendering and user-visible latency.

The separate size-15 probe still showed zero completed comparisons at all nine
4–6-player test positions for this exact V2 candidate. The successful small
board comparison does not remove that limitation. Later deferred-root or line
geometry candidates require their own evaluation; this result cannot be
transferred to them merely because they share code.

The detached supervisor completed with five worker segments, zero abnormal
exits and `worker_pid=null`. The original deadline guard reported
`COMPLETE_BEFORE_ORIGINAL_DEADLINE`. The original deadline
`1792705949937` and absolute-budget bytes were preserved. All games had already
finished before the requested temporary CPU handoff, so no pause/resume or
deadline extension occurred during the real arena. The prior bounded recovery
fixture separately passed 21 checks; this run did not encounter an unexpected
exit.

Verification command, executed with a separate 60-second process timeout:

```powershell
node web/tools/experiments/verify-hard-strength-v2.mjs local_artifacts/multiplayer-20261023/hard-strength-v2 docs/verification/multiplayer-20261022/hard-strength-v2-native-audit-r1.json
```

The verifier exited 0 after 5.5044 seconds. It imports the frozen native game
engine and state codec, independently replays every action, compares complete
before/after state chains, recomputes terminal territories and shares, checks
the exact opening pairs, and checks all frozen input and implementation hashes.
It does not run either AI again.

Compact evidence hashes:

| Artifact | SHA-256 |
| --- | --- |
| Native audit receipt | `994c4d8d55ce822f6b33b36de3cd7fee0cedc4aeabd744d07f88867bbce2cae8` |
| Native auditor source | `6412624344f2f104f410152b7143db8a3f344d1812ffc6d62863825cd59c8a7f` |
| Frozen Hard V2 manifest | `8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc` |
| Arena configuration | `2e309498d10918000a6447f7253d87fffe4e260da103291947b95eb17f2d887d` |
| Run protocol | `8855cc5909ad79843480460c7c302d083db89868102e615ffa1f2e836a4c364e` |
| Completed game manifest | `b96e4306baec3a77b5400b9a8d5dc2c3433c78952dc3f9b3b362d885adc35c17` |
| Original absolute budget | `4e3f115f5b83fd7059ed2681d173d7ca83d72930e14920f9cf4f64543352233f` |

The local raw run is `local_artifacts/multiplayer-20261023/hard-strength-v2`.
The external timeout receipt and captured output are under
`local_artifacts/multiplayer-20261023/hard-strength-native-audit-20261023-r1.*`.
Raw trajectories and logs remain local. No application runtime was promoted,
and no browser, device, deployment, universal one-second, or mature strength
claim follows from this receipt.
