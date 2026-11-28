# Candidate-only real fitting budget — 2026-10-23

The root agent approves one local 400-update fit using the frozen
`web/tools/configs/multiplayer-heuristic-training-v2-scope300.json`.
This implements the owner's ongoing AI improvement request. It is a new
candidate experiment, not an extension of a stopped run or a promotion.

## Measured basis

| Completed evidence | Result | SHA256 |
| --- | --- | --- |
| `heuristic-real-cold-cost-scope300-v2-r1.json` | Full real loader and 1392-sample validation; 99.719 s | `b1207de65a2fb33638da306310f9e9580c134bea8a7b8dedcc11b505366b55c2` |
| `heuristic-real-candidate-cost-scope300-v2-r1.json` | 25 complete updates with input checks and durable checkpoints; median 0.984 s, max 1.468 s; full candidate validation 13.734 s | `99b06f44be56699ef190fd30e8299e40fbed2b7ff982ad3f9324d7b30b77b526` |
| `heuristic-supervised-cold-scope300-v2-r1.json` | One complete host segment 119.088 s; validation 16.813 s; monitor 134.425 s; exit 0, no updates | `7f57f9194112a93b91a990489fb267874942136f653c4db8e1863e20aaecec83` |
| `heuristic-scope-v2-cuda-r1.json` | Actual 300-second/25-update scope recovery, 52 fixture updates | `75ba8b7b39e988f21cd53980184c3364ad7a44d2e4ba9b9c039db16f66d8b8bf` |
| `heuristic-launch-scope-v2-cuda-r1.json` | Typed launch, pause/resume, corruption and lost-ACK checks: 14 PASS | `8208272ba3ab2d3902e1a7bf6d73be7a101f0b03cb4841d38bc0d861b35e0147` |

400 updates at the measured maximum complete-step cost account for about
587.2 seconds. Sixteen full candidate validations at the largest observed
validation time account for 269.0 seconds. As a deliberately conservative
planning allowance, even one 300-second segment per 25-update candidate uses
4800 seconds; another 900 seconds permits three failed segments and 1500
seconds remains for startup, verification, finalization and variance. This is
a bounded plan, not a proof of completion within that budget or a throughput
claim. Pure gradient timings are not used for the budget.

## Fixed execution

- Data: 3431 samples / 129 trajectories, dataset identity
  `445388db7ba21aed357f1aff6ceaf046af10decef4aef0bf006f16ad8c87cff9`.
- Continue the previously numerically verified GNN parent asset
  `34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a`.
  The SAC teacher contributes policy replay; incompatible tensors are not copied.
- CUDA, one CPU thread, batch 2, validation batch 4, interval 25, 300-second
  worker segments, 40-second validation reserve; durable checkpoint every update.
- Total original absolute deadline is launch time plus 7200 seconds.
  Pause, recovery, retries and orchestration consume that same budget.
- Independent supervisor and deadline guard; at most three unexpected exits
  and three exits without progress. Use this run's PAUSE/STOP markers only.
- The existing preparation and launch gates verify all source/input identities.
  A mismatch stops preparation; do not edit an accepted receipt or extend time.
- `teacherQualified=false`, `strengthVerified=false`,
  `productionPromoted=false`, `candidateOnly=true` remain unchanged.

Training completion must still be followed by model-specific numerics,
the unchanged 32-game difficulty gate and separate large-board/browser checks.
No Ultimate admission or deployment is authorized by this budget decision.
