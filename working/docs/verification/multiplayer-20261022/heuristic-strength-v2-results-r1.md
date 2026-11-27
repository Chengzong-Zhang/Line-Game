# Heuristic-v2 first 32-game result

The independent native replay passed, but the unchanged
`four-tier-development-screen-v2` gate failed. All 32 games ended naturally,
with 2,244 legal actions and no truncation. The failed condition was
`ultimateVsHardAtLeastBaseline`: candidate Ultimate scored 0.125 against Hard,
below the scheduled random-seat reference of 0.2375. No candidate was replaced,
no completed game was rerun, and no large-board stage was started.

| Challenger / field | Games | Points, ties split | Mean share |
| --- | ---: | ---: | ---: |
| Easy / Medium | 8 | 0.5 | 0.0625 |
| Hard / Medium | 8 | 6.5 | 0.8125 |
| Ultimate / Medium | 8 | 6.5 | 0.8125 |
| Ultimate / Hard | 8 | 1 | 0.125 |

Ultimate/Hard mean shares by player count 3, 4, 5, 6 were 0.25, 0, 0.25, 0.
The four first-seat games scored one point in total; all four last-seat games
scored zero. Full per-game, per-count and per-seat results are in the sealed
native audit below. The sample is a development screen, not a statistically
established strength ordering.

| Role | Decisions | p95 ms | Maximum ms | Over 1 s |
| --- | ---: | ---: | ---: | ---: |
| Easy | 145 | 3.1420 | 6.0621 | 0 |
| Medium | 1,411 | 3.7128 | 106.7018 | 0 |
| Hard | 473 | 650.3646 | 656.9254 | 0 |
| Ultimate | 215 | 650.7628 | 652.0321 | 0 |

Hard completed 5,124 root comparisons and Ultimate completed 2,973. Neither
role had a decision with zero completed comparisons, a deadline PASS, or a
partial-linear decision. These measurements cover this size-5 run only; they
do not establish a universal one-second or large-board bound.

The selected candidate remained step 325, asset SHA256
`03ce98c82fdd79d1fe9521d0231ed3c77c6e0dd9841d4a9d7e8e025fbf7906f0`,
algorithm `heuristic-v2-lazy-gnn-anytime-v1`. All candidate flags remain
`teacherQualified=false`, `strengthVerified=false`,
`productionPromoted=false`, `candidateOnly=true`.

Recovery passed on its first attempt: 23 checks, eight synthetic games,
40 actions, two injected abnormal exits, 42.090 seconds. The real supervisor
recorded zero abnormal exits; its guard completed before the unchanged original
deadline, 2026-10-23 11:12:36.286 +08:00. The independent native audit exited 0
and was reaped after 10.844 seconds under its 120-second outer limit. A final
Windows process inspection found no remaining Node processes for the real run
or its audit. The exclusive compute window was returned to the parent agent.

Evidence:

- Run: `local_artifacts/multiplayer-20261023/heuristic-strength-v2-real-r1`.
- Identity: `a5276c9edbbb280b26b9ec9293c26d7b2f4c5d9f660daa5609197d18fcf50447`.
- `heuristic-strength-v2-recovery-r1.json`, SHA256
  `bb240fc96fa2a31030e5e6a11cb908afbaf7c2bd034f4da0e330caaab7153816`.
- `heuristic-strength-v2-launch-r1.json`, SHA256
  `d04032c00ab013ac503298137fefbb4d07b3d685c63c9b9aa2547e80457994b6`.
- `heuristic-strength-v2-native-audit-r1.json`, SHA256
  `bdad0003c0d3229acb0ee9e4badd06514a823b3c41e2a5349bf50aa411695b5c`.
- Verification command:
  `node web/tools/experiments/verify-heuristic-strength-v2.mjs local_artifacts/multiplayer-20261023/heuristic-strength-v2-real-r1 docs/verification/multiplayer-20261022/heuristic-strength-v2-native-audit-r1.json`.

Raw trajectories, checkpoints, process logs and outer-process receipts remain
local. This result does not promote Ultimate or authorize the conditional
size-15 plan.
