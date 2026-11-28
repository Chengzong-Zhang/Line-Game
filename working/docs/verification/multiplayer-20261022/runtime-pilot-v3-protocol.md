# Final v3 size-5 runtime development screen

This protocol precedes the new 32-game run. The separate hard-only development
screen has eight complete games and is not reused as completed games here.
Freeze the live sources and final v3 model assets only after the third training
stage and independent asset audit finish. The new runtime snapshot and run root
are distinct from v1, v2 and the hard-only screen; preserve all their results.

Schedule: four matchups (easy/medium, hard/medium, ultimate/medium,
ultimate/hard), player counts 3/4/5/6, size 5, challenger in first/last seat.
All other seats use the opponent tier. Use canonical territory-v2 rules,
production runtime budgets and a 200-action cap. Natural terminal winners split
one point; truncated games get no winning share and are excluded from strength
denominators. Every eight-game matchup has mean reference share 0.2375.

The frozen development gate is `four-tier-development-screen-v2`:

1. All 32 games terminate naturally, and all actions and selected model
   identities pass independent replay.
2. Hard/medium share is strictly greater than its mean reference share.
3. Ultimate/medium share is strictly greater than its reference share and
   no lower than hard/medium share.
4. Ultimate/hard share is at least its mean reference share.

This gate opens a broader development check; it does not establish a statistically
proven monotone four-tier ranking, a mature champion or all-device latency bound.
Report outcomes by player count and seat, decision latency and completed rollout
phase counts. Do not equate recorded incumbent retention with a causal strength
benefit or extrapolate a small-board phase rate to large boards.

Use a 30-minute total wall budget and ten-minute worker segments with the existing
tested checkpoint, duplicate exclusion, pause/stop and bounded recovery paths.
The supervisor and incremental trajectory records remain local.

```powershell
node web/tools/multiplayer-data-evaluate-launch.mjs --worker web/tools/multiplayer-data-evaluate-v2.mjs --config web/tools/configs/multiplayer-data-runtime-pilot-v3.json --run-root local_artifacts/multiplayer-20261022/runtime-pilot-v3
node web/tools/multiplayer-data-evaluate-audit.mjs local_artifacts/multiplayer-20261022/runtime-pilot-v3 docs/verification/multiplayer-20261022/runtime-pilot-v3.json
node web/tools/multiplayer-data-phase-summary.mjs local_artifacts/multiplayer-20261022/runtime-pilot-v3 docs/verification/multiplayer-20261022/runtime-pilot-v3-phases.json
```

Exact source/config/model hashes are bound in the frozen run manifest and audit.
The run's `PAUSE` and `STOP` files control only this run; the supervisor verifies
their status before resuming. A failed gate stays failed in its immutable report.
