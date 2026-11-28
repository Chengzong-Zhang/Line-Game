# Native edge restoration: isolated preparation

Status: **PREPARED_NOT_EXECUTED**. No correctness, syntax, performance, browser or game test has run for this candidate. Existing application sources, accepted EdgeGeometry modules, frozen training inputs and old results are unchanged. The parent agent owns review and the next exclusive execution window.

The preceding DeltaEdge candidate is rejected. Its only paired run completed normally but failed the original throughput gate; its correctness PASS does not change that outcome. This preparation does not retry DeltaEdge or alter crawl, candidate enumeration, search depth or scoring.

The next target is `GameEngine._restoreEdges`: native restoration constructs and scans the same line first in `canConnectWithBlocking`, then reconstructs and rereads it to fill empty points. The existing deep diagnostic records 44/90/98 restoration calls for 4/5/6 players, with 19.93/18.38/14.16 ms inclusive instrumented cost. Those measurements precede accepted EdgeGeometry and are not current exclusive costs or speedup estimates.

`NativeRestoreEdgesV1.mjs` directly copies accepted `NativeEdgeGeometryV1.mjs` (SHA256 `ee1d98a1046ee1a5165a0db03db79bda91d4f810a58843fcd8403e51d0ceaccf`). Its limited differences are:

- The existing 2,048-entry FIFO cache retains native point arrays and parsed endpoints alongside its existing keys. Cleanup, connectivity and restoration use this one cache; no second cache or per-enumeration dependency table exists.
- A native-only restoration method checks both endpoints and the original collinearity rule. It scans each line in native order, collecting empty-cell and endpoint writes while checking every interior enemy state. It performs no writes until the entire blocker check succeeds.
- Successful restoration calls native `_setState` in the original line order, including unchanged endpoint writes. Existing interior own nodes/lines stay untouched. Snapshot order and explicit edge insertion remain unchanged.
- The installer and restoration guard reject non-native rule/write methods. All occupancy and edge membership is read afresh; no legality, history, result or crawl data is cached.

`MultiplayerRestoreEdgesSearchV1.generated.mjs` differs from parent `MultiplayerEdgeGeometrySearch.generated.mjs` (SHA256 `b6fcc70b462a56ce48b60284abedf36dabf400a88fa27115e5c702f25e2483d3`) only in the installer import and name. The verifier checks this exact transformation as well as the parent hashes.

The existing fixed fixture SHA256 remains `9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e`. The bounded verifier expects 57 cases: complete candidate/16-feature comparisons at plies 32/64/128, Superko, broken source edges and exception restoration for each player count; eight focused restoration cases per count; and the native-method guards. Focused cases compare against native `_restoreEdges` and ordered undo entries, including endpoint writes, preserved interior nodes, late line/node blockers without early writes, missing endpoints, already-present edges, non-collinearity, reversed snapshot order and one-entry cache eviction. Only successful full completion can produce PASS.

Commands reserved for the parent, after its review and after UI/training release the execution window:

```text
node web/tools/experiments/verify-hard-restore-edges-v1.mjs docs/verification/multiplayer-20261022/hard-restore-edges-correctness-r1.json
node web/tools/experiments/benchmark-hard-restore-edges-v1.mjs docs/verification/multiplayer-20261022/hard-restore-edges-correctness-r1.json docs/verification/multiplayer-20261022/hard-restore-edges-throughput-r1.json
```

Each script has a 45-second worker limit and creates a fresh receipt exclusively. The second command is authorized only after correctness passes, and is the single predeclared paired run. It reuses the existing four size-15/ply-128 positions, performs one initial enumeration and seven alternating pairs, compares complete candidates/features and checks state restoration outside the measured interval. Lazy cache population during enumeration remains inside timing; engine construction remains outside, identically to the accepted EdgeGeometry benchmark. The gate is no median regression above 5% for any player count, plus a median paired ratio of at least 1.10 and at least 6/7 faster pairs for each 4/5/6-player state. It does not require a 3-player improvement. Sources and the benchmark harness are hashed before and after.

No application integration, latency bound, playing-strength or promotion claim follows from this preparation.
