# Complete Web release r2 — local candidate

Status: **PASS_LOCAL_COMPLETE_FRONTEND_CANDIDATE**. The original `frontend/` candidate and receipts remain unchanged; neither candidate was deployed by this subtask.

- Release: `web-current-sync-20261023-r2`; asset version: `20261023-current2`.
- Local bundle: `local_artifacts/current-sync-20261023/frontend-r2/frontend-overlay.zip`.
- ZIP: 647,262 bytes; SHA-256 `e127bcc58c594dd4a7f14cbf4957bb78884ac7b2ed8460482a71cb3fc84453f6`.
- Manifest SHA-256: `9361a392f17ef1cfe7ad901949d3c28c89d91d054df0892db718bb37d4a72e7f`.
- Complete runtime: 108 files; 62 overlay files. Predecessor remains the publicly verified `web-multiplayer-reconnection-20261022-r3`.

`source-drift-from-r1.json` records eleven changes since the previous freeze: guide formatting/content/anchors, four generated articles, and two multiplayer candidate-enumeration modules. The current enumeration avoids repeated move snapshots while retaining the native legality and Superko checks. This release includes the stable current sources and preserves the same production-only shared-room, connection and authority fixes as r1.

## Verification and reuse

`release-readiness.json` contains 23 successful regression entries: **10 executed on r2**, and **13 reused only after comparing each test and its local module/fixture inputs**. The reuse proof records original and current hashes plus hashes after normalizing cache versions and line endings. It does not treat a changed AI module as an unchanged dependency.

The fresh checks cover the guides, online recovery, local AI sessions, multiplayer search/UI/native Worker readiness, starting points, undo and hexagonal player setup. All 51 root JS modules passed syntax checks; all 110 local module references use the release version. Archive inventory, resource hashes and source preservation were checked. At finalization, all 105 source inputs and 108 frozen runtime files matched.

Four existing correctness receipts were independently rebound by rehashing **every recorded input**: frozen-v4 candidate/feature/rollout equivalence, independent rollout, anytime exception isolation, and deadline isolation. The frozen-v4 comparison covers 23 positions, 4,464 feature scalars, 15 attack candidates, seven Superko states and 14 rollout comparisons. These are correctness fixtures, not playing-strength or browser-performance claims.

The old aggregate `probe-v5-regressions-v1.json` remains `FAIL`: its legacy complex-terminal test uses native Node fetch with a `file:` model URL and stops before its terminal assertions. That check is not counted as passed. Current native Worker model loading and separate deadline/rollout isolation have passing evidence.

Root separately recorded the r2 desktop browser smoke in `browser-smoke.json`: restored six-player game, guide chapter links, territory-tightening anchor navigation, text/pseudocode and no captured console errors. This is not a dense-territory benchmark, phone test, WeChat acceptance or public-server verification.

## Reproduction

The r2 wrappers reuse the retained r1 preparation/checker implementation while directing every output to `frontend-r2`. The public predecessor manifest is rechecked, and all 88 predecessor snapshot files are rehashed before reuse. Cache stamping occurs only inside staging. Tests, training artifacts, credentials and temporary files are excluded from the deployable ZIP.

```powershell
python docs/verification/current-sync-20261023/frontend-r2/prepare-release.py --phase prepare
python docs/verification/current-sync-20261023/frontend-r2/prepare-release.py --phase freeze
python docs/verification/current-sync-20261023/frontend-r2/check-release.py --label affected-checks --only verify-guide-content.mjs --only verify-multiplayer-search.mjs --only verify-multiplayer-worker-ready.mjs --only verify-multiplayer-ui-session.mjs --only verify-local-ai-session.mjs --only verify-hex-ai-session.mjs --only verify-online-recovery.mjs
python docs/verification/current-sync-20261023/frontend-r2/check-release.py --label additional-app-checks --only verify-starting-points.mjs --only verify-local-undo.mjs --only verify-hex-player-setup.mjs
python docs/verification/current-sync-20261023/frontend-r2/finalize-release.py
```

Frozen outputs and accepted evidence cannot be overwritten. Later source drift requires a separately named candidate. This subtask performed no SSH, upload, activation, commit or push.
