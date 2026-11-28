# Current collector r2 compatibility and release evidence

Status: `PASS_LOCAL_COLLECTOR_R2_PREPARED_NOT_ACTIVATED`. The fixed descriptor is [collector-package.json](collector-package.json). No production write, systemd invocation, training job or real Linux acceptance is claimed.

The old `collector-v2-20261023-0121-02` package cannot receive the Mini Game's new `multiplayer-easy-v1`, `multiplayer-medium-v1`, and `multiplayer-hard-v1` actor declarations. Its frozen shared schema rejects those identities. The new package changes only `web/tools/training_contribution_schema.mjs`, from SHA-256 `2f598568656c54bd20f979ca1514045b2e2b8ab3cf2df0b1faf2887249e716ae` to `cf1b98f83c3265145f58fd505ac97bae5f7ad2144962864c052f848b1154983c`.

The actor remains exactly `{kind: 'ai', profile}`. Easy and hard support 3–6 players, sizes 5–15 and both board shapes; medium requires the native shape (triangle for three players, hexagon for four to six). Unknown tiers and two-player use remain rejected. The Python privacy boundary, authoritative replay validator, GameEngine, ReplayCodec, database tables, v1/v2 protocol numbers, game IDs and quarantine behavior are unchanged. The release's `web/package.json` remains the same minimal ESM marker; it is intentionally not the development checkout's full package manifest.

The isolated account/profile service has no contribution collector route or independent contribution AI whitelist. Its previously verified engine-only candidate remains applicable. Main Web v1 collection explicitly excludes the new multiplayer strategy; this Mini v2 extension does not change that Web policy.

Verification completed against the frozen schema and checked for source drift at completion:

- 110 count/shape/size matrices and 460 existing normalized contexts preserved exactly.
- 220 permitted new-tier contexts accepted and 220 unsupported contexts rejected; the old schema rejects the new identities.
- The original six fixtures are preserved, including canonical replay bytes and gameplay IDs. Only v2 schema provenance hashes refresh.
- 26 new complete replays cover all 20 allowed tier/count/shape combinations at size 5 plus all three tiers for native three-player and six-player size-15 boards. Each new replay is rejected by the old packaged collector and accepted by the new one.
- All 32 packaged fixtures are accepted into isolated local inboxes; re-opening the store deduplicates all 32. Final rows are `inbox=1`, `inbox_v2=31`. Conflicting AI declarations and private fields are rejected, and the default export remains v1-only.
- Three existing migration/import tests pass with explicitly rebound candidate pins. Fresh extraction reproduces the exact nine-file closure. Missing or expired site bindings and tampered manifests reject launch; successful dispatch was intercepted by a fake subprocess only.
- The new binder's actual Python/Node synthetic preflight independently accepts the 32 fixtures and verifies restart deduplication and SQLite integrity.

Package location: `C:/Users/zcz/.codex/worktrees/wechat-minigame/line game/local_artifacts/collector-v2-current-sync-20261023-r2`. Proposed remote location: `/home/ubuntu/line-game/.deploy-artifacts/collector-v2-current-sync-20261023-r2`. The old package and old pins remain unchanged. A failed local preparation attempt caused by Windows default text decoding is preserved alongside it with suffix `-failed-local-encoding`; the successful rerun explicitly reads UTF-8.

`activate.py` is byte-identical to the previously reviewed file (`8ae977d5debf4890163b67d06b3375a44e5c72480b9a70db5e73c480debcd5e3`). New unpack/launch files bind new paths, manifest and fixture hashes. The new binder expects 32 fixtures and table counts `[1, 31]`; exact already-active status is `ALREADY_ACTIVATED_EXACT_CURRENT_SYNC_R2_PACKAGE`. Engine/profile helpers bind `web-current-sync-20261023-r2`; their behavior is otherwise preserved. All hashes are in the descriptor.

The public read-only status at `2026-10-22T17:21:29.8742491Z` still returned only `anonymous-replay-training-v1`. This does not establish a current server filesystem path. Fresh on-server unit/runtime/database identity binding, Linux permissions, activation, public acceptance and phone acceptance remain separate pending steps. The archived site snapshot is not installed as a current `site.json`.

Reproduction command (requires a fresh non-existing output directory; do not rerun over a completed package):

```powershell
& 'C:/Users/zcz/.codex/worktrees/wechat-minigame/line game/.venv/Scripts/python.exe' -B 'docs/verification/current-sync-20261023/release-r2/backend/prepare-collector.py' --frozen-schema-sha256 cf1b98f83c3265145f58fd505ac97bae5f7ad2144962864c052f848b1154983c
```
