# V3 calibration preflight archive scope

This is an incremental archive of the eight new experiment implementation files,
their decisions and compact PASS/FAIL evidence. It is **not a standalone runnable
checkout**, a passed supervision gate, or a product release. No additional test,
game, model inference or cost probe was run for this dependency audit.

The preparation path binds 14 implementation entries and 27 runtime entries,
covering 39 unique files. Its receipts describe the actual shared working-tree
bytes and local frozen source copies. Adding only the new eight implementation
files to Git does not capture that complete working-tree dependency closure.

At archival review, these required prerequisites were still untracked:

| Group | Paths |
| --- | --- |
| New decision, included in this archive | `docs/verification/multiplayer-20261022/v3-teacher-calibration-cost-decision-v1.md` |
| Existing tool prerequisites, excluded | `web/tools/multiplayer-data-lib.mjs`, `web/tools/multiplayer-heuristic-value-v2.mjs`, `web/tools/multiplayer-fixed-teacher-launch-v1.mjs`, `web/tools/multiplayer-data-deadline-guard.mjs` |
| Existing runtime prerequisites, excluded | Under `web/web前端/`: `MultiplayerSearch.js`, `MultiplayerNativeGeometry.js`, `MultiplayerRuntime.js`, `MultiplayerModel.js`, `MultiplayerRollout.js`, `MultiplayerUltimateAdmission.js`, `MultiplayerHardResources.js`, `MultiplayerHardRuntime.js`, `MultiplayerHardRollout.js`, `MultiplayerHardFallback.js`, `MultiplayerHardValue.js` |
| Existing model manifest, excluded | `web/web前端/assets/research-ai/multiplayer-v1/manifest.json` |

Seven tracked prerequisites also differed from HEAD: `web/tools/supervise-three-player-job.mjs`
and, under `web/web前端/`, `GameEngine.js`, `HexPlayerAI.js`, `ResearchAI.js`,
`ThreePlayerAI.js`, `ThreePlayerRuntime.js`, `ThreePlayerSearchAI.js`.
These changes belong to the shared workspace and are not swept into this
experiment archive. Hard runtime imports participate in the source identity
closure even though this cost probe does not execute Hard; omitting them would
prevent source preparation. Ultimate weight binaries and raw training data are
not required by this fixed path and are not added.

The exact source identities remain in the sealed protocols and compact receipts.
Fourteen implementation originals for each checker version are also preserved
locally in the two `implementation-sources` directories described in the
[preflight result](v3-teacher-calibration-preflight-result-v1.md). Current r2
checker bytes must not be substituted for the r1 source identity.

The eight new implementations use LF. The two frozen PowerShell prepare/outer
receipts have exact `-text` attributes so their accepted CRLF bytes survive Git.
Some excluded runtime prerequisites use CRLF; future source packaging must bind
its own checked-out bytes and must never rewrite these old receipt hashes to
hide normalization or source changes.

Clean-checkout reproduction remains pending a separately reviewed packaging of
the prerequisite revisions. The present supervision gate remains FAIL, and the
real cost probe, 16-continuation draft, training and product changes remain zero.
