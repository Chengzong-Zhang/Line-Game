# Complete current Web candidate — 2026-10-23

Status: **PASS_LOCAL_COMPLETE_FRONTEND_CANDIDATE**. This directory records local preparation and verification; server activation and real browser evidence belong to the parent release.

- Release: `web-current-sync-20261023`; asset version: `20261023-current1`.
- Candidate: `local_artifacts/current-sync-20261023/frontend/candidate/`.
- Archive: `local_artifacts/current-sync-20261023/frontend/frontend-overlay.zip`, 644,526 bytes.
- Archive SHA-256: `1b2cc40a0111aeb36b8fd56711e0070fd248c2af2ce7d57b1f5032ce1db34de4`.
- Manifest SHA-256: `95a63d0ae90a819319a2561f6f94e2dae42cd313a313d037127075fe39ea102f`.
- Runtime inventory: 108 files; overlay: 62 changed files; 37 functional changes after excluding cache stamps.
- Public predecessor: `web-multiplayer-reconnection-20261022-r3`; manifest SHA-256 `9e64707b994309a808b1adcd16804a12fe795e0c3ee885fcb58233392c1478f4`.

## Scope and preservation

The package contains all current Web product modules, runtime models/assets and guides, including territory engine and Canvas performance work, multiplayer AI/control/replay changes, and the final three-chapter bilingual Math/Code guides. The source tree was never stamped or rewritten. All cache versions were changed only inside staging.

All 88 predecessor runtime resources were fetched over certificate-verified public HTTPS and checked against the live manifest. The live manifest was rechecked before freezing. Current product source is authoritative except for five explicitly reviewed production-preserving merges: `GameController.js`, `OnlineApp.js`, `NetworkManager.js`, `OnlineAppI18n.js`, and `main.js`. The production-only shared-room client, server-authoritative move confirmation, password verification, emotes, connection timeout and stale-socket isolation survive.

The initial broad merge review caught stale production variants of the three-player AI selection and leaf scoring. The final candidate uses current source for those modules. The controller's one merge conflict retains current territory-progress batching while preserving the deployed shared-room flow. Candidate semantics match current source after cache/EOL normalization for every file outside the five audited merges.

No backend, separate WeChat service engine, database, credential, server environment or service restart is included in this frontend overlay. Existing server paths outside the overlay remain intact. Tests, smoke pages, training receipts, unregistered three-player-v3 candidates, research execution trees, caches and archives are excluded. The predecessor's already deployed transfer export receipt remains unchanged, outside the overlay.

## Verification

`release-readiness.json` binds the final archive and manifest to **23 passing regression suites**, **51 JavaScript syntax checks**, versioned module dependency checks, archive inventory/hashes, current-source semantic checks, and secret/size scans. All 105 source inputs and 108 staged runtime hashes were rechecked without drift after testing.

The suites cover v1/v2 rules, multiplayer reconnection, hexagonal geometry, starting points, replay, AI control/search/state preservation, local sessions/undo, online recovery, hints, territory Workers/pooling, controller refresh, exact Canvas-command comparison, multiplayer AI/UI/Worker readiness, explicit model loading, and synchronized bilingual guides with real source excerpts.

Initial `merged-preflight.json` and `candidate-checks.json` failures remain available. They were test-staging path/version problems, not changes to product semantics: tests assumed the repository directory layout or a hard-coded old asset version. The staged tests use the candidate engine and release module identity; research excerpts are checked against hash-recorded read-only references. Targeted retries are recorded separately. The final ZIP did not change during those retries.

Commands, from the repository root:

```powershell
python docs/verification/current-sync-20261023/frontend/prepare-release.py --phase prepare
python docs/verification/current-sync-20261023/frontend/check-release.py --preflight --label merged-preflight
# After the parallel guide work completed, refresh only the still-unfrozen merge.
python docs/verification/current-sync-20261023/frontend/prepare-release.py --phase refresh
python docs/verification/current-sync-20261023/frontend/prepare-release.py --phase freeze
python docs/verification/current-sync-20261023/frontend/check-release.py --label candidate-checks
python docs/verification/current-sync-20261023/frontend/check-release.py --label candidate-checks-guide-support --only verify-guide-content.mjs
python docs/verification/current-sync-20261023/frontend/finalize-release.py
```

A frozen output or accepted receipt is never overwritten. Any later source drift requires a separately named candidate. Node/Canvas-command checks are not browser raster, touch, physical mobile, real WebSocket or WeChat acceptance. No SSH, upload, activation, commit or push was performed by this frontend preparation subtask.
