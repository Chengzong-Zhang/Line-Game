# Local Hard application integration: implementation preparation

Status: source prepared and syntax checked; the application bundle has not yet
been built and none of the new runtime/browser suites has been executed. Do not
treat this working tree as an accepted playable release until the build and
application gates below finish. No commit, push or deployment occurred.

The data worker confirmed that its active v2 job binds no live frontend paths or
frontend directory hash. Its frozen runtime, bound tools and experiment receipts
were left unchanged. The passing isolated bundle snapshot is also unchanged.

The application changes are deliberately narrow:

- `OnlineApp.js` creates its resident local AI Worker through
  `LocalAIWorkerFactory.js`, using active engine geometry and all active seat
  profiles. Its message handler now rejects a callback from a replaced Worker
  before processing READY, RESULT or ERROR. Hint/replay one-shot factories stay
  on the existing ordinary Worker.
- `MultiplayerRuntime.js`'s native Hard branch delegates to the new
  `MultiplayerHardResources.js`; generic-board Hard retains the existing minimax.
- `MultiplayerHardResources.js` shares only context-keyed parameter promises,
  retries rejected loads, clones each returned specification, and creates a
  fresh reverse-derived Hard factory per computation with 650 ms / depths 12/24.
- `MultiplayerHardWorkerRuntime.js` handles public ID `multiplayer-hard-v1` on
  native boards and forwards every other exact ID/context to the external
  general runtime. The Ultimate admission check remains there.
- `MultiplayerHardWorkerEntry.js` queues messages before the current unchanged
  AIWorker handler is ready, forwards each once, and records startup identity.
  Formal COMPUTE and existing WARMUP resolve to the same adapter in the bundle.

The current `AIWorker.js`, `MultiplayerAIWarmup.js` and `LocalAIModes.js` bytes are
unchanged: respectively `b6e8aea8a805fa01d793f545cccb62c6e4ccdb52982fa60702f0c5dc5e267f26`,
`7bec1af1ef47905733728bdd5993a7dced1d8a727a0c9db7ae72b64aa13af320`, and
`52ecf53c4aa958eb5e9188faedb35728947fb18a8f2431d81869ff2edd0c2bd8`.

The original current UI-session test was copied to
`local_artifacts/multiplayer-20261023/hard-application-source-preparation-v1/verify-multiplayer-ui-session.before.mjs`
with SHA256 `fbfc75832464cca81f45622657a1f1b000325116dc5e54a0525e57509d369abc`.
The current test's old hardcoded Worker URL expectation was migrated to the exact
factory route while retaining every behavior case. A separate generated suite
also checks one Worker across mixed seats, generic Hard, old-Worker callbacks
carrying a current request ID, and restart/player-count changes. Its generator
accepts the exact preserved original bytes for reproducibility.

Build and regression entry points, to run only in the assigned compute window:

```text
node web/tools/build-multiplayer-hard-worker-v1.mjs local_artifacts/multiplayer-20261023/startup-bundle-build-tools local_artifacts/multiplayer-20261023/hard-application-build-v1
node web/web前端/tests/verify-local-ai-worker-factory.mjs
node web/web前端/tests/verify-multiplayer-hard-application-bundle.mjs local_artifacts/multiplayer-20261023/hard-application-build-v1 docs/verification/multiplayer-20261022/hard-application-bundle-node-v1.json
node web/web前端/tests/verify-multiplayer-ui-session.mjs
node web/web前端/tests/verify-multiplayer-hard-application-session.generated.mjs
```

The builder pins esbuild 0.25.12, canonicalizes internal query variants, preserves
app-relative asset bases, keeps the general runtime external, and refuses residual
isolated URLs. It records original/transformed input hashes, external resolutions,
model/application evidence hashes, source map, compiler metadata and tool hashes.
Its application output is `MultiplayerHardAIWorker.bundle.mjs`; each build retains
an immutable evidence copy. Replacing an existing application bundle requires its
current hash as an explicit third argument. The build receipt says
`BUILT_NOT_VERIFIED`, not accepted.

The Node bundle suite imports the actual emitted output and checks early messages,
public model identity, parameter equality in 20 contexts, retries, fresh objects,
unchanged budgets, direct-runtime parity, mixed official IDs and Ultimate refusal.
It uses only terminal/topN-zero Hard decisions and makes no latency/strength claim.

Browser preparation and bounded host:

```text
node web/tools/experiments/hard-application-browser-v1.mjs prepare local_artifacts/multiplayer-20261023/hard-application-browser-v1 local_artifacts/multiplayer-20261023/hard-application-build-v1
node web/tools/experiments/hard-application-browser-v1.mjs serve local_artifacts/multiplayer-20261023/hard-application-browser-v1 8785
```

This freezes the actual current frontend source set and relevant model assets.
The host binds loopback, rejects changed frozen bytes, has a 900-second maximum
life and supports the snapshot's STOP marker. Two separate browser paths are
required:

- `/hard-v2-browser.html`: unchanged 28 resident + 12 new-Worker case pool,
  topN 5, 650 ms, complete creation-to-RESULT clock, now using the actual app
  Worker factory and official model ID. No repeats or selective exclusion.
- `/tests/multiplayer-hard-application-game.html`: actual game controls, real
  Workers and controller moves. The observer neither submits synthetic searches
  nor changes choices, replies, deadlines or budgets. Pause AI before saving.
  Receipts record native 3/4/5/6 games, mixed seats on one Worker, generic Hard,
  ordinary two-player behavior, and cancellation/restart operations.

Independent auditors replay every candidate and every observed controller
before/after state using the frozen native engine:

```text
node web/tools/experiments/audit-hard-application-browser-v1.generated.mjs local_artifacts/multiplayer-20261023/hard-application-browser-v1 docs/verification/multiplayer-20261022/hard-application-browser-independent-v1.json docs/verification/multiplayer-20261022/hard-application-bundle-node-v1.json
node web/tools/experiments/audit-hard-application-game-v1.mjs local_artifacts/multiplayer-20261023/hard-application-browser-v1 docs/verification/multiplayer-20261022/hard-application-game-independent-v1.json
```

Expected scheduling is at most 90 seconds for build/Node/session checks, at most
120 seconds for fixed-pool browser checks and audit, and approximately five to
eight minutes for the real UI coverage, with the host's hard 900-second expiry.
The tests have not run yet; these are scheduling estimates. Startup acceptance,
large-board comparison throughput, playing strength and model promotion remain
separate outcomes.
