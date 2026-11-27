# Resource-only multiplayer prewarming candidate

Status: **PREPARED_NOT_RUN**. Production files were not changed. Five syntax checks and `git apply --check` passed; the mocked/VM correctness suite, real Worker verification and browser timing were not run during preparation.

## Frozen files

- Manifest: `web/tools/experiments/multiplayer-warmup-v1.manifest.json`, SHA-256 `61910ff398b3213e75c6f8e9c51313841a699a047f63f181074c23995c25c4b6`
- Isolated patch: `docs/verification/multiplayer-20261022/multiplayer-warmup-candidate-v1.patch`, SHA-256 `ec309c9fba86cc48ed419d15abca8b4fae0025dbd3dd9338f84e70b62894bcc5`
- Proposed AIWorker: `d27211d121c3e17fdfaa94bf6a52ab1c94a323c0077748a4414f942fc69d961a`
- Proposed OnlineApp: `e31fceeb27aefa674313c28271e5b60a9369f58a2121ec9058a362884f2c7fb3`
- Proposed MultiplayerAIWarmup helper: `af0919c63fdd466077c95c4424888ace0820d87203053b14c689fa0216bd1078`
- Correctness script: `web/tools/experiments/verify-multiplayer-warmup-v1.mjs`, SHA-256 `b38f269d47facc14a68578543223d78902c290d0e2049988e8efe5803f62689c`

Generated production-shaped candidates and isolated Worker copies remain in `web/tools/experiments/`. The generator verifies the baseline OnlineApp and AIWorker identities before generating candidates. Removing the new WARMUP branch reproduces the baseline AIWorker byte for byte, including the entire COMPUTE branch.

## Scope and lifecycle

The insertion is inside `scheduleAiMove`, after `canRunLocalAI(state)` succeeds and before the existing current-AI-player early return. It also requires an already-started match, the real engine to be on the same human turn, no active request and no queued AI computation. Only actual local seat profiles with strategy `multiplayer` and 3–6-player context are included. Two-player and other strategies do not preload resources.

The helper reuses the actual gameplay Worker. A weak per-Worker registry deduplicates model ID plus player count, size, shape and rules. The message contains those four context fields and the selected model ID only. It does not contain the current board, history, request ID or player state. Runtime loading uses the exact same module URL as COMPUTE; returned AI instances are discarded. No GameEngine is constructed and no inference/search method is called by WARMUP.

Successful warmup emits no message. A failed warmup emits only `WARMUP_FAILED`, never READY, RESULT or ERROR. The main handler discards only the matching idle Worker previously used for prewarming. It preserves a queued AI timer and its flags so that the scheduled COMPUTE can create a fresh Worker. If a formal request is already active, the prewarm failure notification does not change it; its original result/error handling remains authoritative. Native Worker errors receive the same silent treatment only for previously prewarmed idle Workers; other Worker errors keep the original path.

Existing model loaders still own asset promise sharing and failed-load cleanup. The new helper deduplicates concurrent/complete preloads and removes failed helper promises for retry. It does not cache or reuse any board-dependent AI object. Existing lifecycle termination handles settings, pause/reset, replay/online transitions and game end; the weak main registry does not retain terminated Workers.

## Prepared tests

Run only in a coordinator-approved window:

```powershell
node --experimental-vm-modules web/tools/experiments/verify-multiplayer-warmup-v1.mjs docs/verification/multiplayer-20261022/multiplayer-warmup-v1-contract.json
```

The suite checks gating, actual-profile filtering, per-model/geometry deduplication, caller preservation, no board/history transmission, failed-constructor/postMessage containment, no search, retry after loading failure, model identity checks, unchanged normal COMPUTE messages/calls, fresh formal state/runtime after prewarm, COMPUTE arriving while warmup is pending, all prewarm failure classes, and idle/active/non-prewarmed Worker error races using the actual candidate `ensureAiWorker` body.

These are mock/VM checks. They do not establish actual asset promise sharing, rule replay, real-browser lifecycle behavior, startup improvement or a one-second bound. An immediate AI-first game has no preceding human turn available for this optimization. User-visible Ultimate availability is unchanged.
