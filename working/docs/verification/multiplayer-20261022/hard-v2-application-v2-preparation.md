# Application bundle v2: accepted edge geometry and supplemental controls

Status: live source and emitted bundle updated; exact-source/native semantics and
Node/session checks passed. The v2 browser snapshot and browser tests have not
yet run. V1 browser acceptance does not automatically apply to this new bundle.
Training currently owns the shared compute window; no browser host is running.

## Applied source and build

The selected optimization is the previously accepted `NativeEdgeGeometryV1.mjs`.
The separate NativeRestore experiment was not selected. Application source
`MultiplayerNativeGeometry.js` is byte-identical after changing only the relative
GameEngine import. `MultiplayerSearch.js` adds only its import and installation
on the private search engine. Source-derived verification reconstructed the
accepted generated search exactly after translating those imports.

| Item | SHA256 |
| --- | --- |
| Accepted isolated geometry | `ee1d98a1046ee1a5165a0db03db79bda91d4f810a58843fcd8403e51d0ceaccf` |
| Accepted isolated search | `b6fcc70b462a56ce48b60284abedf36dabf400a88fa27115e5c702f25e2483d3` |
| Live `MultiplayerNativeGeometry.js` | `fc0a65a9c935d6922731e5f5ca983520cf8290de0d9b831b9ca05cffa65b13fe` |
| Live `MultiplayerSearch.js` | `e6b9b85a74436ecb04978c88c6a7081f9677e50d0d39187c1054963dc1331891` |
| V2 emitted application bundle | `de551f909904df5923eea4359801ea8573dbe9d90ff920b7f5066d7a4fe23ef5` |

The factory bundle URL and OnlineApp factory import use `20261023-hardbundle2`.
The model ID, 650 ms budget, depth schedule, candidate pool and admission guard
remain unchanged. The shared search module also serves generic contexts, hence
the additional rule-semantic check below. The original application bundle and all
v1 reports remain preserved in their existing local evidence directories.

The new build is 231571 bytes, 20 internal modules, esbuild 0.25.12. Its evidence
directory is `local_artifacts/multiplayer-20261023/hard-application-build-v2`.
It replaced the live generated bundle only after supplying the exact previous
bundle hash to the builder.

```text
node web/web前端/tests/verify-multiplayer-native-geometry-application.mjs docs/verification/multiplayer-20261022/hard-application-edge-native-semantics-v2-r2.json
node web/tools/build-multiplayer-hard-worker-v1.mjs local_artifacts/multiplayer-20261023/startup-bundle-build-tools local_artifacts/multiplayer-20261023/hard-application-build-v2 d1bf3a99596beea8edea68c66ad819417486eab3337da8ef3fc10ffdf005acea
node web/web前端/tests/verify-local-ai-worker-factory.mjs
node web/web前端/tests/verify-multiplayer-hard-application-bundle.mjs local_artifacts/multiplayer-20261023/hard-application-build-v2 docs/verification/multiplayer-20261022/hard-application-bundle-node-v2.json
node web/web前端/tests/verify-multiplayer-ui-session.mjs
node web/web前端/tests/verify-multiplayer-hard-application-session.generated.mjs
```

All commands above completed successfully in the assigned short compute window.
The source/native check covered 30 contexts: 2–6 players, both shapes, sizes
5/9/15, up to five deterministic native actions each. It compared all enumerated
legal moves, each player's move-existence result and complete resulting states.
Its elapsed native checking time was 1358.1882 ms. This is not a strength test.

The first semantic attempt failed before any transition: an implicit default
opening omits `initialPositions` from serialization while `isolatedSearchEngine`
explicitly carries that opening. The harness was corrected to give both controls
the same explicit opening metadata; application code was not changed to satisfy
the test. The first verifier and failure record remain at
`local_artifacts/multiplayer-20261023/hard-application-edge-semantics-v2-first-failure`.

Compact reports:

- `hard-application-edge-native-semantics-v2-r2.json`, SHA256
  `7d904b9de4ced1cd9a5fc3d3b7110d0a03fc7d0deaac68b7d8c016b0944d8126`.
- `hard-application-bundle-node-v2.json`, SHA256
  `3d6ea1a6be26a0908f5e8b23d2762220a6e34fa45b28f1a758198e394046279e`.

## Prepared browser observation

`prepare-hard-application-lifecycle-v2.mjs` has already generated a new game page,
new observer entry and new host tool. It verifies the unchanged v1 observer hash
and keeps the previous observer/host and frozen snapshots intact. Do not rerun it
over existing generated files. Generated sources and the supplemental observer
passed syntax checks; the independent lifecycle auditor was subsequently narrowed
to require native Human/Hard, a valid post-undo request and profile-preserving
reload, so its latest syntax is to be checked at the next run window.

The supplemental module records only trusted DOM controls, controller operations,
the named local-game save, and pending request identities. It wraps synchronous
`restoreMatchState`, `resetGame`, `setGameConfig`, `_applyMove` and `skipTurn`
without injecting inputs or modifying their return values. Reports keep the
original request/native-move checks and append lifecycle observations.

At the next assigned browser window:

```text
node --check web/tools/experiments/audit-hard-application-lifecycle-v1.mjs
node web/tools/experiments/hard-application-browser-v2.generated.mjs prepare local_artifacts/multiplayer-20261023/hard-application-browser-v2 local_artifacts/multiplayer-20261023/hard-application-build-v2
node web/tools/experiments/hard-application-browser-v2.generated.mjs serve local_artifacts/multiplayer-20261023/hard-application-browser-v2 8785
```

First run the unchanged 28 resident + 12 new-Worker requests through the actual
new factory. Run each original batch once and retain failures. Then use the new
`/tests/multiplayer-hard-application-game-lifecycle.html` page for the missing
interaction cases rather than repeating the full v1 six-game matrix:

1. Native Hard match with a human seat and undo enabled. Play through real board
   controls, then click undo while an AI request is pending. Record cancellation,
   the independently replayable rewind and a later valid AI reply after play
   resumes. All-AI games cannot exercise the user-facing undo rule.
2. Pause during a pending AI request, continue through the actual button, and
   wait for a valid applied reply. Pause and save the report before reload.
3. Reload the same page. Observe saved difficulty/board restoration, continue
   the same match, record a valid reply, pause and save. Preserve reports from
   both page lifetimes to compare the saved match and replay its restoration.
4. Start/restart the same context while a request is pending, then record the
   old request's cancellation and a valid response in the fresh match. The
   pending request must be visible in the trusted click's record, not inferred
   from an operator scenario label.

Save after each terminated-Worker stage. The server's 900-second limit and STOP
marker remain mandatory. It is acceptable to report explicit incomplete coverage
if a real timing condition was not achieved; do not reinterpret a completed
request as cancellation or silently replace a failed first latency batch.

```text
node web/tools/experiments/audit-hard-application-browser-v1.generated.mjs local_artifacts/multiplayer-20261023/hard-application-browser-v2 docs/verification/multiplayer-20261022/hard-application-browser-independent-v2.json docs/verification/multiplayer-20261022/hard-application-bundle-node-v2.json
node web/tools/experiments/audit-hard-application-game-v1.mjs local_artifacts/multiplayer-20261023/hard-application-browser-v2 docs/verification/multiplayer-20261022/hard-application-game-independent-v2.json
node web/tools/experiments/audit-hard-application-lifecycle-v1.mjs local_artifacts/multiplayer-20261023/hard-application-browser-v2 docs/verification/multiplayer-20261022/hard-application-lifecycle-independent-v2.json docs/verification/multiplayer-20261022/hard-application-game-independent-v2.json
```

The core game auditor can correctly return its `COVERAGE_INCOMPLETE` status for
this supplemental subset. The separate lifecycle auditor checks the new missing
cases and never relabels partial native-count coverage as a repeated full gate.
Neither script establishes playing strength or deployment.
