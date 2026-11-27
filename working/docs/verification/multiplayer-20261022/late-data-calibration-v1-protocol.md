# Bounded late-data throughput calibration v1

Four fresh size-15 trajectories, one each for 3/4/5/6 players, at most 112
actions each, sampling after 32/64/96 actions when nonterminal. Use the v1
generator's frozen-v4 FastMedium/GNN-placement/random mixture and exact same
rule/RNG/exclusion contracts. The separate seed base is 2026102391; split is
`calibration`, never train/validation/heldout. Maximum 448 actions and 12 slots.
The fixed independent original deadline is ten minutes including pauses.

The parent authorized this bounded throughput measurement after the browser
window, ahead of approving the full 24-trajectory collection. The detached
supervisor, per-step checkpoints, resume path and original-deadline guard are
required. Do not start the full collection automatically after this run.

Report actual completed action count, natural-terminal/truncation count, sample
coverage and wall time. Extrapolation to 6,144 actions is a planning estimate,
not a promise: steps 113–256 were not timed here and may cost more. Do not assign
truncated games rewards or call them natural-end outcomes.

These are new data-generation trajectories, not recycled arena or browser
positions. Their sampled inputs must be added to the full collection's blind
exclusion file list before its preparation, so throughput/calibration choices
cannot leak identical input observations into its train/validation/heldout
sets. Any teacher use requires explicit separate calibration designation; this
run creates no labels and performs no fitting.

```powershell
node web/tools/multiplayer-late-data-prepare.mjs --config web/tools/configs/multiplayer-late-data-calibration-v1.json --run-root local_artifacts/multiplayer-20261023/late-calibration-v1
node web/tools/multiplayer-late-data-launch.mjs --config web/tools/configs/multiplayer-late-data-calibration-v1.json --run-root local_artifacts/multiplayer-20261023/late-calibration-v1
```
