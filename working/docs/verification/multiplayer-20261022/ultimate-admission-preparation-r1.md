# Ultimate admission helper and active job boundaries

Status: `PREPARED_NOT_INTEGRATED_NOT_TESTED`. Only two new source/test files and
this note were added. No existing application or frozen source was changed.
No test, browser, server or model decision was run during this preparation.

`web/web前端/MultiplayerUltimateAdmission.js` provides a pure product/profile
check and a saved-session check. The reviewed release registry is empty, so the
current Ultimate is refused even if its model manifest claims strength or has
many training updates. The helper never writes storage, deletes a save, replaces
the chosen difficulty or resumes a game. Refusal includes a clear Chinese notice
and explicit preservation flags. Saved checks cover active seats; inactive
preferences remain intact. Ordinary session validation is still required.

Future trusted release entries must bind a public model ID, training identity,
asset SHA-256, separately passing strength and promotion receipts, and exact
player/size/shape/rules contexts. Those entries must come from reviewed application
configuration, not saved sessions, incoming requests or model manifest claims.
This helper checks admission against that trusted registry; it does not verify
scientific evidence or hash fetched asset bytes. Existing runtime asset-integrity
verification remains necessary before inference.

The separate `checkIsolatedUltimateResearch` function accepts only an explicit
isolated candidate request with an experiment ID/identity and false production
promotion. Its output cannot pass the product check and cannot be persisted as
a normal product choice. Product checks have no experiment bypass flag.

`web/web前端/tests/verify-multiplayer-ultimate-admission.mjs` is a prepared test
draft using synthetic evidence records. It covers default refusal, saved-state
preservation, strength/promotion failures, wrong model/asset/training/context,
duplicate release records, separate research admission, and unchanged input
objects. It has not run. Once a CPU window is released, its command is:

```powershell
node web/web前端/tests/verify-multiplayer-ultimate-admission.mjs
```

No existing module imports this helper yet. Future integration must check before
starting a product Ultimate Worker and before auto-resuming a saved Ultimate
match, display the refusal, and keep the saved match available for an explicit
user choice. The runtime itself must also check before inference; disabling a
selector alone does not enforce admission. Changing these call sites remains a
separate coordinated step.

## Current labels job binding

The active job is
`local_artifacts/multiplayer-20261023/heuristic-distillation-unqualified-v1`.
The inspected protocol has identity
`d3a4b8333118b852a6b37c57c95e99c2449c2c279eb0b85b31a86b82c5326b55`;
protocol bytes SHA-256
`605b2b5903b34792c338ef4de65029abce1a3eed0dd87ea6f680c17c32d4d3d9`,
supervised-job bytes SHA-256
`9b7485e20a0dc4dca228bfb1317f57c8a3176df7f9fed365d4d07521b5a189be`,
frozen-index bytes SHA-256
`2594770e7d2b1feb5f090bf5a5a0953677c41900f4256a653cca9baf1be95510`.
Its original absolute deadline remains `1792712561465`.

The supervisor identity list contains 696 paths: protocol, 656 input paths,
11 tool implementation paths and 28 frozen runtime/resource paths. It contains
zero paths under the actual `C:\coding\py\line game\web\web前端\` directory.
`MultiplayerRuntime.js` is bound as the job's independent `frozen/` copy, hash
`f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914`.
The frozen index does not include AIWorker or LocalAIModes.

The job checks inputs/implementations and its own frozen copies at startup
(`multiplayer-heuristic-distillation-unqualified-job-v1.mjs:109-120`).
`loadLateRuntime` imports only from that frozen directory and restricts resource
fetches to its hash-bound asset tree (`multiplayer-late-data-lib.mjs:44-59`).
Snapshots are written as independent files, not links to the live application
(`multiplayer-late-data-lib.mjs:32-42`). Therefore edits to live application
copies do not change this labels job's teacher or resume identity.

| Scope | Bound by this labels job? | Safe action under this task |
| --- | --- | --- |
| Live Runtime, AIWorker, LocalAIModes, LocalGameSession, LocalPlayerSetup, OnlineApp, MultiplayerAIWarmup, ReplayCodec | No | New independent helper/tests are safe; actual application edits still require root coordination and later regression checks. |
| Job protocol/config, 656 inputs, 28 frozen source/assets, original deadline, receipts | Yes | Preserve exactly. Do not edit/rebase/reprepare the running job. |
| Eleven listed tool implementations | Yes | Preserve exactly until the job and its verification finish. |
| Hard browser prepared copies and sources | Separately bound | Preserve their existing preparation and use the original isolated server/harness. |

The eleven live tool implementations that must remain unchanged are:

```text
web/tools/multiplayer-heuristic-distillation-unqualified-job-v1.mjs
web/tools/multiplayer-heuristic-distillation-unqualified-lib-v1.mjs
web/tools/multiplayer-heuristic-distillation-unqualified-launch-v1.mjs
web/tools/multiplayer-fixed-teacher-v3.mjs
web/tools/multiplayer-heuristic-value-v2.mjs
web/tools/multiplayer-data-lib.mjs
web/tools/multiplayer-late-data-lib.mjs
web/tools/multiplayer-fixed-teacher-launch-v1.mjs
web/tools/supervise-three-player-job.mjs
web/tools/multiplayer-data-deadline-guard.mjs
web/tools/watch-multiplayer-teacher-proposal-v1.mjs
```

The already prepared Hard browser route serves the copied original AIWorker,
the frozen Hard arena, and four live experiment files: `HardV2BrowserRuntime.mjs`,
`hard-v2-browser.mjs`, `hard-v2-browser.html`, `hard-v2-browser-server.mjs`.
Those four files must not change under the existing preparation. Its auditor
checks the served AIWorker copy against the recorded original hash, not the
current live application's AIWorker path. Application edits therefore do not
retroactively update that browser test: it would still test the prepared bytes.

This analysis is specific to these two run/preparation identities. It does not
grant blanket permission to edit any other experiment's frozen evidence.
