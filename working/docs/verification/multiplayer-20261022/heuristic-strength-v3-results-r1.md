# Hard-anchor GNN-order first 32-game result

The independent native replay passed, but the unchanged
`four-tier-development-screen-v2` gate failed. All 32 games ended naturally,
with 2,274 legal actions and no truncation. The failed condition was
`ultimateVsMediumNotBelowHard`: candidate Ultimate scored 0.5625 against
Medium, below Hard's 0.6875 in the same run. Candidate Ultimate scored 0.5
against Hard, above the scheduled reference 0.2375. No completed game was
rerun and no large-board stage was started.

| Challenger / field | Games | Points, ties split | Mean share |
| --- | ---: | ---: | ---: |
| Easy / Medium | 8 | 0.5 | 0.0625 |
| Hard / Medium | 8 | 5.5 | 0.6875 |
| Ultimate / Medium | 8 | 4.5 | 0.5625 |
| Ultimate / Hard | 8 | 4 | 0.5 |

| Matchup | 3 players | 4 players | 5 players | 6 players | First seat | Last seat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Hard / Medium | 0.25 | 0.5 | 1 | 1 | 0.625 | 0.75 |
| Ultimate / Medium | 0.25 | 1 | 0.5 | 0.5 | 0.375 | 0.75 |
| Ultimate / Hard | 0.25 | 0.25 | 0.5 | 1 | 0.75 | 0.25 |

The complete per-game outcomes remain in the sealed native audit. This is a
development screen, not a statistically established strength ordering. The
v2 and v3 timed tournaments are separate algorithm evaluations; their outcome
differences do not constitute a single-factor causal experiment.

| Role | Decisions | p50 ms | p95 ms | Maximum ms | Over 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Easy | 145 | 1.9891 | 3.5747 | 6.9530 | 0 |
| Medium | 1,450 | 1.9090 | 4.3485 | 84.4401 | 0 |
| Hard | 449 | 336.4116 | 650.5291 | 651.4590 | 0 |
| Ultimate | 230 | 411.5226 | 650.9561 | 651.7565 | 0 |

Hard completed 4,757 root comparisons and Ultimate completed 2,488. Neither
role had a decision with zero completed comparisons, a deadline PASS, or a
partial-linear decision. The measurements cover size 5 only and do not prove
a universal one-second bound.

The algorithm is `hard-anchor-gnn-order-v1`: the existing Hard fallback,
12/24-ply rollout, leaf evaluation, improvement threshold and final tie rules
are retained; the trained GNN supplies root visitation order. The candidate
weights are the unchanged selected step 325, asset SHA256
`03ce98c82fdd79d1fe9521d0231ed3c77c6e0dd9841d4a9d7e8e025fbf7906f0`.
All flags remain `teacherQualified=false`, `strengthVerified=false`,
`productionPromoted=false`, `candidateOnly=true`.

The first recovery attempt passed 23 checks in 42.186 seconds, with eight
synthetic games, 40 actions and two injected abnormal exits. The real
supervisor recorded zero abnormal exits and the guard completed before its
unchanged original deadline, 2026-10-23 12:00:41.822 +08:00. The independent
native audit exited 0 and was reaped after 11.969 seconds under its
120-second outer limit. Final Windows process inspection found no remaining
Node processes for this real run or its audit. The exclusive resource window
was returned to the parent agent.

Evidence:

- Run: `local_artifacts/multiplayer-20261023/heuristic-strength-v3-real-r1`.
- Identity: `f668c546defc4ed2c854d43514e7acbe142f292673d6403a96428615eec95e56`.
- `heuristic-strength-v3-recovery-r1.json`, SHA256
  `2d4937c3e3a6a3325fc85dc53a54ec7614cfddf4549221e591b09ec34920f687`.
- `heuristic-strength-v3-launch-r1.json`, SHA256
  `7e6dc90af03937162a861a9b2c2afff1e34160746d082d3fcfa25468866e985e`.
- `heuristic-strength-v3-native-audit-r1.json`, SHA256
  `4355eb251ae7f2c6ba779c0739d92e08afd5e053627b95143499747e4cb91559`.
- Verification command:
  `node web/tools/experiments/verify-heuristic-strength-v3.mjs local_artifacts/multiplayer-20261023/heuristic-strength-v3-real-r1 docs/verification/multiplayer-20261022/heuristic-strength-v3-native-audit-r1.json`.

The prepare command retained a stale console-only `V2_NOT_RUN` status label;
the launch receipt records this display issue. The sealed protocol schema,
algorithm, implementations and launcher all identify v3. No bound source was
changed during recovery, evaluation or audit. Earlier v2 evidence remains
unchanged, and this result does not promote Ultimate.
