# Conditional size-7/9 runtime development check

This protocol is prepared before execution. **Do not launch until the separate
size-5 `runtime-pilot-v2.json` audit has `PASS-DEVELOPMENT-SCREEN`.** The launcher
checks that report before preparing the held-out run. This prerequisite is not
satisfied by the preserved failed first-round `runtime-pilot.json`.

The schedule is 48 games: sizes 7 and 9, player counts 3/4/5/6, challenger in
the first or last seat, and hard/medium, ultimate/medium, ultimate/hard matchups.
All other seats use the opponent tier. Use the same frozen v2 worker, production
runtime budgets, verified model assets and canonical territory-v2 rules.
No training or tuning uses the held-out games before this check.

Each game has a 200-action cap; truncated games receive no winning share and
are excluded from strength denominators. Report terminal rates, canonical tied
winning shares, reference `1 / playerCount` baselines, legal/model-identity
checks, and decision timing by matchup, size, player count and seat. The mean
scheduled baseline remains 0.2375. This is a descriptive development check of
behavior on additional sizes; it does not by itself establish a formal ranking
or authorize promotion.

Use a distinct run root, with a 60-minute total wall cap, ten-minute worker
segments and the tested bounded recovery mechanism. The original size-5 runs,
their protocols and their gate outcomes remain unchanged. Save compact results
under a separate held-out filename rather than overwriting either size-5 audit.

```powershell
node web/tools/multiplayer-data-evaluate-launch.mjs --worker web/tools/multiplayer-data-evaluate-v2.mjs --config web/tools/configs/multiplayer-data-runtime-heldout-v2.json --run-root local_artifacts/multiplayer-20261022/runtime-heldout-v2
node web/tools/multiplayer-data-evaluate-audit.mjs local_artifacts/multiplayer-20261022/runtime-heldout-v2 docs/verification/multiplayer-20261022/runtime-heldout-v2.json
```

Raw trajectories, incremental checkpoints and execution logs remain local.
