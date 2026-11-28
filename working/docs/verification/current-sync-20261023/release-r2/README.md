# Current product synchronization — r2

Server status: `PREPARED_AWAITING_INTERACTIVE_SSH_AUTHENTICATION`.
Mini Game status: `PASS_CURRENT_MINIGAME_OFFICIAL_DEVELOPER_UPLOAD`.

The server candidate is `web-current-sync-20261023-r2`, with asset version
`20261023-current2`. The complete frontend, account/profile engine replacement,
and collector v1/v2 compatibility package are bound by
`transport-preparation.json`. This receipt confirms local preparation only.
Production activation must be established by `deployment.json`, followed by
`public-after.json` and a separate browser acceptance receipt.

The interactive login started in the dedicated window
`LIFELINE - current sync r2 server login`. No password was read or stored.
After authentication the prepared transport starts an independent server worker
and records its result. Do not start a second activation while that worker may
be running. The abandoned r1 transport and all earlier failure evidence remain
separate and must not be used to publish this candidate.

The official WeChat SDK accepted Mini Game **0.12.2**, candidate
`0.12.2-38070c33600a-03SGzr`, at `2026-10-22T17:38:13.264Z`.
The exact official status is `CODE_UPLOADED_EXPERIENCE_NOT_CONFIGURED`.
The complete checks recorded 408 tests: 406 passed, zero failed, two existing
skips. The compiled Mini/Web/profile-service combination passed 34/34 checks.
All 253 tested source files remained unchanged through upload; 118 build inputs
and 35 candidate files matched their fixed hashes.

Mini evidence is in
`C:/Users/zcz/.codex/worktrees/wechat-minigame/line game/docs/verification/current-sync-20261023/minigame/r5/`:

- `release-receipt.json`: aggregate verification and upload binding.
- `official-upload-receipt.json`: official SDK result; SHA-256
  `32b3c4c4ebdcb65e13449a02c78d6ed1c6b5a82c4789bfd9ecc2faed775dbf60`.

Mini experience configuration, review submission, public release, real WeChat
login, and phone acceptance have not been performed by this synchronization.
No Git commit or push, research run, or production database replacement was
performed by the local preparation/upload steps.
