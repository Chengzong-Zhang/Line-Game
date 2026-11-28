# Round 3: exact candidate validation without a coverage snapshot

This is a separate candidate branched from the frozen `flood` implementation.
The first candidate and its evidence remain unchanged. Source is
`local_artifacts/territory-performance-20261022-r3/candidates/flood-scalar/GameEngine.js`,
SHA-256 `a2975c055546509d6848b9d5de47bd5cba3ae4fee1f7785a9c73dd10307d2887`.
The common round-3 baseline is
`b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0`.

## Additional change

Native v2 candidate validation only consumes an exact area and two predicates:
all friendly nodes are covered, and no enemy node is covered. It now calls
`_getValidatedTerritoryArea`, which marks the same walls and floods from the
same board boundary. Reaching any friendly node proves the candidate invalid
and returns `null` immediately. Otherwise the flood completes, the original
enemy coverage predicate is checked, and the exact area is board-point count
minus flooded-point count. No independent water snapshot or `has` object is
created for this synchronous scalar query.

The caller still checks candidate length, ordered-wall deduplication and
boundary cycles first, and retains the original perimeter/area tie-breaking.
Only invalid candidates can return before the full flood. Native method
references guard the optimized call; rewrites retain the original complete
coverage validation path and its observable call counts. Public coverage,
current-contour queries, v1 wedges and final result queries retain independent
snapshots. The scalar helper uses the same bounded marker buffers as `flood`.

## Checks

```powershell
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-flood-scalar-r3.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/engine-perf-r3.mjs' --candidate 'local_artifacts/territory-performance-20261022-r3/candidates/flood-scalar/GameEngine.js' --label flood-scalar --verify
```

Both commands pass. `verification.json` contains 1,372 scalar-to-full-query
comparisons covering empty/unknown/interior/boundary/wall friendly and enemy
sets, concave and repeated contours, detached snapshot survival, malformed
inputs followed by successful reuse, scalar epoch rollover and instance/
prototype rewrites. `boolean-suite/verification.json` reuses the first
candidate's frozen suite through an in-memory source/output-routing adapter;
the original verifier and evidence are not edited. It additionally passes
504 boolean, 432 ordered raw-territory and 384 retained-snapshot comparisons.

The unified `equivalence.json` reports 316 positions and 1,250 complete ordered
territories, including legal moves, state/history, attack/capture and terminal
regressions. No formal wall-clock performance acceptance has been run by this
subtask. Parent-task diagnostics and eventual integrated performance are
separate evidence. Production, browser/device and deployment are unchanged.
