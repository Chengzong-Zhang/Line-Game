# Supervisor v2: bounded synthetic recovery check

- Command: `node web/tools/verify-supervisor-backoff-v2-20261122.mjs`
- Result: exit 0, 9 synthetic cases passed on Windows, 2026-11-22 13:14:14 Beijing time.
- Full local receipt: `working/tmp/supervisor-v2-synthetic-b0UA2Q/receipt.json`.
- `web/tools/supervise-three-player-job-v2.mjs`: SHA-256 `96fd4bfbc937e701b6a4bf0c0ee4ec9e269ab7a1ffce47f4881fc55ff9605e22`.
- `web/tools/supervise-ai-experiment-20261122.mjs`: SHA-256 `868000b98c4f82ba90766e8ae7c90facc006eda302d2269d4a2ec4067389fc01`.
- `web/tools/verify-supervisor-backoff-v2-20261122.mjs`: SHA-256 `744e22be4fabad22e3f8681f48f39baaddbfaa73f07596c7573f6d8a69500817`.
- Original supervisor SHA-256 remained `b786735c9b8e4d87900116fe17f75f18b8e946c3aaaa0233576b9e2ae65452b6`; original entry remained `c9aa523fdd126331060015470b327d59543f0ee38d5473c5712e5cb0d64cba2e`.

The isolated cases cover persisted retry time across supervisor death, no duplicate active supervisor, completed-unit non-repetition, STOP and PAUSE during the wait and on automatic restart, explicit resume retaining the original deadline even without an absolute-deadline field, deadline interruption, frozen configuration drift, malformed checkpoint rejection, bounded repeated failure with increasing backoff, non-misleading exit-78 diagnostics, and recovery of a previously recorded fatal exit. The source/identity checks and syntax parsing do not replace the worker's own semantic checkpoint verification.

The v2 entry is opt-in and is not integrated into the frozen loop or existing login recovery. `--resume` remains an explicit action that removes STOP/PAUSE; automatic recovery must never use it. No actual OS shutdown, game, training, product strength, or long-duration recovery was tested. The expired overnight job was not restarted, migrated, or altered.
