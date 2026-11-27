# Bounded late-data throughput calibration v2

This is a traceable launch repair of v1, with the same four fixed size-15
trajectories, seed base 2026102391, 3/4/5/6 players, 112-action cap and samples
after 32/64/96 actions. No trajectory or action ran in v1. Its original
directory, failed supervisor evidence and absolute budget remain untouched.

The v1 worker-host lease hashed to TCP port 52749, already owned by the user's
Ollama application. The supervisor never obtained its host lease and never
spawned a data worker. The failed launcher wrote STOP after ten host attempts.
This was an infrastructure failure with zero generated actions, not a data or
performance result. No unrelated process was stopped.

The v2 launcher preflights distinct worker, worker-host, supervisor, guard and
launcher ports before creating a budget. It fails closed rather than choosing
a different port or stopping its current owner. The distinct reviewed v2 run
directory receives one new fixed ten-minute budget. Worker-side validation
binds that original budget to its config and job, checks it before every
action and rejects an expired restart independently of the guard. Real data
workers require independent supervision; fixtures are explicitly exempt.

All statistical and data-use restrictions in the v1 calibration protocol
remain in force. This is at most 448 actions and twelve sample slots; steps
113–256 are not covered. Complete this run and report measured throughput
before authorizing the separate 24-trajectory collection. Sampled calibration
inputs will be blind exclusions for that later collection. No fitting,
teacher labels or strength claims result from this calibration.

```powershell
node web/tools/multiplayer-late-data-prepare.mjs --config web/tools/configs/multiplayer-late-data-calibration-v2.json --run-root local_artifacts/multiplayer-20261023/late-calibration-v2
node web/tools/multiplayer-late-data-launch.mjs --config web/tools/configs/multiplayer-late-data-calibration-v2.json --run-root local_artifacts/multiplayer-20261023/late-calibration-v2
```
