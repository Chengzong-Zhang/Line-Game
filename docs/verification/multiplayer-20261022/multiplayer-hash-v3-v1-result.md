# Current V3 candidate hash diagnostic

2026-10-23. Unique `multiplayer-hash-v3-v1-r1` completed and closed; no rerun.

Eight existing native V3 size15 states (players3–6, turns96/128) passed. Both
enumerations produced the same 652 ordered candidates and 10,432 feature values.
Current five-file engine/search closure and historical fixture provenance were
verified separately; source/private logical state and method restoration passed.

The instrumented enumerations contained 119 attack and 533 nonattack probes.
Native hash calls took 93.632ms within 589.0806ms of instrumented enumeration;
nonattack hashes took 72.3892ms (12.289%). Nonattack hashes read other players'
edge sets 2,277 times, totaling 77,261 edge entries. Those counts match the saved
states independently. The hash timer includes `_getEdges` counting overhead,
board/actor work and final string creation; it does not isolate removable edge
sorting/serialization time. The plain-first 638.6571ms and instrumented-second
589.0806ms are not a speed comparison.

The evidence supports one small, separately frozen content-validated edge-JSON
candidate screen. It does not establish a product speedup, improve the number of
complete Hard comparisons, or establish strength. No product source changed.

Internal diagnostic time was 1998.5828ms. The retained-process parent observed
PID79540 / creation FILETIME134372388462281920 exit0 at 2424.3493ms and completed
source checks at 2676.5703ms. No timeout or termination was needed; process reaped.
The parent uses a 23s execution wait/cutoff and a 25s total acceptance condition;
its synchronous filesystem operations are not independently preemptible. This
short completed check does not qualify long-job supervision or recovery.

## Evidence

- `multiplayer-hash-v3-v1-r1.json`: c2ef08d58a20b4674e617774b54142afdce5fccb993b5d91dec00e1bcdbee13e
- `multiplayer-hash-v3-v1-r1-outer.json`: 3127626bb1fc8dc4ee0e859099f06cdc0738cb735c9d87ca374ec8c45bd80a1c
- `multiplayer-hash-v3-v1-r1-audit.json`: e1b0e238a345f9ef16c8f2841df2c3a6b665d2dc743da55ff496288306a8d556
- `web/tools/experiments/profile-multiplayer-hash-v3-v1.mjs`: ec3af041e4e849b287f8a4a5dafc46545a149ccd24709132ce5f86fd05305ea7
- Exact execution: `pwsh -File web/tools/experiments/run-multiplayer-hash-v3-v1.ps1`.
  The tool used the equivalent PowerShell call operator on that saved script.
- Raw cases/logs and the independent read-only audit script remain under
  `local_artifacts/multiplayer-20261023/multiplayer-hash-v3-v1-r1/`.

Data: reused eight existing states, no new trajectories. Training: zero updates.
Performance: hotspot evidence only. Strength: no new games. Browser: not run.
Release: v7 unchanged; no push or deployment; Ultimate remains unqualified.
