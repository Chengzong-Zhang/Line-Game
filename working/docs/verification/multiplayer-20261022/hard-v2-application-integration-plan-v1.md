# Hard V2 application integration preparation

Status: static proposal only. No existing application or data source was changed
by this preparation, and the passing isolated bundle remains immutable.

The measured bundle proves the compiler/module-layout change can remove the
startup delay. It does not exercise `OnlineApp`'s real selection, warmup,
cancellation and result-application path. A new integration snapshot and local
application acceptance gate are required before claiming a playable update.

## Current path and affected sources

`LocalAIModes.localPlayerProfile` maps `ai-hard` to strategy `multiplayer` and ID
`multiplayer-hard-v1`. `OnlineApp.ensureAiWorker` creates one resident AIWorker,
shared by the active local game's AI seats. The same Worker receives speculative
WARMUP messages and formal COMPUTE messages. Its identity/position handshake is
checked before a result is applied. `MultiplayerRuntime` still constructs the old
native-board `MultiplayerRolloutAI`; the new factory is present but unregistered.

| Source | Current SHA256 | Proposed impact |
| --- | --- | --- |
| `OnlineApp.js` | `0196a22d17f7e7bcc6fa0d76d324d65443f296b3d2597fb47f5913e0077f3840` | Route the main local AI Worker through a small factory using the active match context and profiles. Preserve existing cancellation and identity logic. |
| `AIWorker.js` | `b6e8aea8a805fa01d793f545cccb62c6e4ccdb52982fa60702f0c5dc5e267f26` | Use as pinned input for a new bundle; current admission/error behavior must be retained. No need to edit the source merely to bundle it. |
| `MultiplayerRuntime.js` | `f7c63ec64a32a9af50b4861b77d41594e4dd73f890fbd5b72a39ca8d59a63f7f` | Once registration is approved, its native Hard branch must delegate to the same new resource/factory module so direct runtime callers cannot retain a different Hard implementation. |
| `MultiplayerAIWarmup.js` | `7bec1af1ef47905733728bdd5993a7dced1d8a727a0c9db7ae72b64aa13af320` | Preserve message/key contract. The bundled resolver must point its runtime import at the same adapter as formal COMPUTE. |
| `AIStateProtocol.js` | `bd82e144304f429b354d7d7a722f1a691b7902a6e6e418f3739342191b5291a2` | No semantic change; retain complete state/history and engine-object request identity. |
| `LocalAIModes.js` | `52ecf53c4aa958eb5e9188faedb35728947fb18a8f2431d81869ff2edd0c2bd8` | Retain the four UI choices and persisted IDs. Ultimate admission stays closed. |
| `MultiplayerHardRuntime.js` | `a8fdbd6038a5a0c9782b3d91f792f302796d13ccf24353a2b4eff2803a5d4322` | Existing reverse-derived factory; keep parameters and evidence metadata. |
| `GameEngine.js` | `469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238` | No change for startup integration. Any separately approved engine optimization requires a new derivation and gate. |

The old passing experimental bundle used Worker input `d27211...`, whereas the
current Worker has newer admission imports/error metadata. Therefore copying or
renaming that emitted bundle into the app would silently revert current behavior.
The application bundle must be rebuilt from the current pinned source set.

## Proposed minimum route

Add a small route/factory module with a pure decision: select the new universal
Hard-capable bundle only for a native three-to-six-player local match that has at
least one `multiplayer-hard-v1` seat. Otherwise select the existing AIWorker. Use
active match settings/profiles, not the unsaved setup draft or current seat alone.
This keeps one Worker stable across mixed AI turns and warmup; it avoids replacing
a Worker during the READY/RESULT lifecycle. Existing restart/settings/profile
watchers already terminate the Worker before a changed match is scheduled.
If a routing identity is cached, include the active shape, rules, player count,
grid size and the complete active AI-profile set. A non-Hard current seat must
not change a Hard-capable match back to an ordinary Worker.

The new bundle uses the current AIWorker plus the explicit startup bootstrap and
a lightweight runtime adapter. For native `multiplayer-hard-v1`, the adapter loads
the same context-keyed immutable Medium parameters and builds a fresh Hard V2 AI.
It returns public ID `multiplayer-hard-v1` plus implementation ID
`multiplayer-hard-heuristic-deadline-v2` and the source-manifest hash. It must not
weaken the app's exact public-ID check to accept the experimental ID.

For every other official multiplayer ID, the adapter dynamically imports the
existing general runtime as an explicitly external module and forwards the exact
ID/context. WARMUP and COMPUTE share this adapter. Thus mixed Medium/Easy/Ultimate
seats remain supported without importing their full graph for a Hard-only match.
Ultimate still executes its existing admission guard; rejection is not converted
to a successful Hard result. Generic-board Hard stays on its existing minimax
path. Other original Worker strategies remain supported through their existing
dynamic routes.

Extract the minimal resource loader into a new application module used by both
the adapter and the registered native Hard runtime branch. This avoids two
diverging parameter/spec implementations. Parameter cache keys include player
count, size, shape and rules; failures remove the pending entry; each COMPUTE
gets fresh mutable AI/fallback objects. No query variant should create another
engine/AI copy within the emitted bundle. Asset bases must use the actual app
relative URLs rather than `/isolated/` routes. Pin the compiler and include the
new entry, dependency hashes and reproducible build command in compact evidence.
The application-path test must also verify the external general-runtime URL;
it cannot inherit an isolated-test absolute path or resolve relative to a build
tools directory. Reject any residual `/isolated/` dependency in the app entry.

The two `OneShotHintWorker` factories stay on the ordinary Worker: hints use
minimax, and replay comparison has a different response contract. In particular,
that session currently treats READY as an invalid response; routing it to a
multiplayer COMPUTE without updating and separately verifying its contract would
be incorrect.

## Request lifecycle that must remain intact

Retain `captureWorkerRequest`'s engine object, revision, rules, player and request
ID, plus the profile signature. READY must match the active worker, position,
public model ID and current selected profile before changing loading state.
RESULT must be from the same active worker and matched request, require prior
READY for multiplayer, pass position/profile checks, and be natively legal before
application. Explicitly apply the existing active-worker check to RESULT/ERROR
too when touching this handler; delayed callbacks from terminated workers must
not settle a new session. Keep request IDs monotonically increasing.

`terminateAiWorker` remains the common path for pause, undo, restart, profile or
board changes, game-over, replay/tutorial/online entry, and component teardown.
It cancels scheduled computation and timeouts, terminates the old worker, clears
the request and resets loading/thinking. A replacement Worker gets a new warmup
identity through the existing WeakMap. Resource failures may trigger the existing
speculative recovery; they must not publish formal READY/RESULT or bypass the
normal error pause. Actual end-to-end response timing still includes Worker
creation/resources; READY is a UI/watchdog event, not a new latency start time.

## New local application gate

First freeze the new source set and verify emitted inputs/specs, public-ID
routing, errors and early-message handling. Then launch the actual application
with the new factory and use its controls to select Hard, start native 3/4/5/6
games and apply legal moves. Exercise mixed Human/Hard and Easy/Medium/Hard seats,
retained Ultimate rejection, ordinary two-player operation, generic-board Hard,
and unchanged hint/replay paths. Validate persisted difficulty choices on reload.

During an active computation, exercise pause/resume, undo, restart, seat/difficulty
change and board/player-count change. Prove no old result is applied and the next
valid request completes once. Measure both first-request and resident complete
response time through the real factory/session, including a legal size-15 complex
history. Re-run the unchanged 40 fixed requests against the new application entry
with provenance/legality checks; do not reuse the isolated bundle's latency pass.

Only after this gate should the local playable route be described as integrated.
The remaining large-board zero-comparison issue and any strength evidence stay
separate from startup acceptance. No deployment or universal latency/strength
claim follows from this plan.

Static peer review: the training worker read this proposal and found no blocking
route/cancellation inconsistency. Its additional checks for the complete active
profile identity, rejected-promise cache eviction and external app-path resolution
are incorporated above. No runtime test or source mutation was part of that review.
