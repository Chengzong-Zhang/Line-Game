# Conditional v3 additional-size runtime check

Prepared before execution. Do not launch until final v3 size-5 audit
`runtime-pilot-v3.json` passes `four-tier-development-screen-v2`, including the
added hard/medium-above-baseline condition. The launcher checks the configured
report before freezing this run. Old v2 results and the hard-only eight-game
screen do not satisfy this prerequisite.

Schedule 48 games: sizes 7 and 9; player counts 3/4/5/6; hard/medium,
ultimate/medium, ultimate/hard matchups; challenger in first/last seat and all
remaining seats use the opponent tier. Freeze the same accepted v3 sources and
model assets into a distinct run root and record their hashes. Any intervening
algorithm or model change requires a new version and size-5 screen.

Sizes 7 and 9 appear in the training dataset. Here "heldout" is a historical
filename meaning these evaluation games were not used for tuning before this
run; it does not mean unseen-size or zero-shot generalization.

Each game has a 200-action cap. Truncated games receive no winning share and are
excluded from strength denominators. Report terminal rates, canonical tied
winning shares, reference 1/playerCount baselines, legality/model identity,
latency and completed rollout phases by matchup, size, player count and seat.
No automatic promotion follows this descriptive check. Do not train or tune on
its games before the results are frozen.

Use the tested incremental recovery path, a 60-minute total budget and
ten-minute worker segments. Preserve all v1/v2/v3 size-5 evidence.

```powershell
node web/tools/multiplayer-data-evaluate-launch.mjs --worker web/tools/multiplayer-data-evaluate-v2.mjs --config web/tools/configs/multiplayer-data-runtime-heldout-v3.json --run-root local_artifacts/multiplayer-20261022/runtime-heldout-v3
node web/tools/multiplayer-data-evaluate-audit.mjs local_artifacts/multiplayer-20261022/runtime-heldout-v3 docs/verification/multiplayer-20261022/runtime-heldout-v3.json
node web/tools/multiplayer-data-phase-summary.mjs local_artifacts/multiplayer-20261022/runtime-heldout-v3 docs/verification/multiplayer-20261022/runtime-heldout-v3-phases.json
```

Raw trajectories, checkpoints and logs remain local. `PAUSE` and `STOP` in this
run directory control only this run. This document does not assert it has run.
