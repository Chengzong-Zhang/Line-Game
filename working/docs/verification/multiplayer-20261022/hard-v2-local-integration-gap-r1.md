# Hard V2 local integration: static gap review

Status: `STATIC_REVIEW_ONLY_NOT_INTEGRATED`. This review read the shared working
tree on `codex/ai-improvement-recovery-20261021`. It did not edit application or
frozen experiment sources, start a server/browser, rerun tests, or use a timing
window. The source hashes below identify the reviewed bytes.

The four difficulty controls already exist, but they do not yet select the
isolated Hard V2 or the pending heuristic training candidate. The current
application remains a candidate with Ultimate disabled in the selector.

| Surface | Existing behavior | Smallest future integration change |
| --- | --- | --- |
| `LocalAIModes.js:8-12,49-52` | Four choices map to `multiplayer-{tier}-v1`; Ultimate availability is false. | Keep choices and labels. Decide the public Hard identity before changing routing; enable Ultimate only after its separate acceptance. |
| `MultiplayerRuntime.js:74-89` | Native Hard uses the original `MultiplayerRolloutAI`, medium fallback and 650 ms; non-native Hard uses multiplayer minimax. | Add an application-owned, reviewed Hard V2 implementation and route native Hard to it. Preserve non-native behavior because the isolated V2 adapter rejects those shapes. Do not make production import the experiment files or mutate their frozen copies. |
| `MultiplayerHardHeuristicRuntimeV2.generated.mjs` | Accepts only native 3-6-player boards and returns `multiplayer-hard-heuristic-deadline-v2-experiment`. Its metadata explicitly disclaims strength preservation. | A production adapter must return its exact public requested model ID, retain accurate lineage/implementation/evidence metadata, and preserve the wrapper's terminal/no-legal-move handling. Registering the experiment ID alone would not be a promotion. |
| `AIWorker.js:86-124` | Imports the official runtime; rejects mismatched IDs; emits READY before search and RESULT after the complete candidate list. | Preserve this handshake. No new Worker protocol is necessary for a compatible Hard implementation. Any changed imports/cache revisions must agree with the application and warmup path. |
| `MultiplayerAIWarmup.js:2,42-57` | Four v1 IDs are allowed. Resource warmup calls the runtime with only player count, size, shape and rules. | Retain context-only construction and avoid doing search during warmup. A new public ID must be added here as well as in routing. |
| `LocalGameSession.js:123,146` | Saves normalized difficulty choices; the model ID is resolved when the game runs again. | No schema change is necessary if the public choice/ID contract stays compatible. Explicit version pinning would require an intentional migration, not just a route swap. |
| `ReplayCodec.js:160-169` | AI actor metadata accepts only the four v1 IDs. | A new public version requires synchronized actor validation and profile tests. Existing action replays can remain supported. |
| `OnlineApp.js:3179-3247,3283-3349` | Checks request, position, model and current selection; no artificial multiplayer delay; pauses on missing/illegal results. Loading watchdog is 15 seconds, thinking watchdog is 2 seconds. | Preserve request rejection/cancellation/restore behavior. A 650 ms algorithm deadline does not itself establish a one-second full-turn response. |

Two public-identity options are possible. Retaining `multiplayer-hard-v1` is the
smallest UI/session change, but returned implementation and lineage metadata
must identify the new algorithm accurately. Introducing an explicit formal v2
ID makes the implementation version clearer and requires updating the profile
mapping, runtime registry, warmup registry, replay whitelist and corresponding
tests together. The isolated experiment ID should remain experimental in either
case. Cache revision changes must cover `main.js`/`index.html`, application
imports and all Worker construction/import paths that are actually changed.

The present Ultimate flag is a selector gate, not a runtime admission gate:
`normalizeLocalPlayers` accepts an existing `ai-ultimate` choice, a restored
session preserves it, and `loadMultiplayerRuntime` will load its asset. The
controlled session test deliberately exercises this route. The current asset
manifest has `strength_verified: false`; its loader checks schema, nonzero
training updates and weight integrity, not that promotion field. Therefore
“disabled in the selector” is the precise current claim. Any requirement that
unaccepted models cannot run from saved/programmatic profiles needs an explicit
runtime/session policy; it is not provided by the current UI flag.

The remaining acceptance work is substantive:

- Hard V2's native 16-game size-5 development arena and independent replay passed,
  but they do not establish general non-degradation or the four-tier ordering.
- The prepared real-browser Hard V2 test has not run. The controlled Worker UI
  test covers orchestration only. Full interactive latency must also include
  snapshot creation, Worker restoration/loading, result transfer and native
  application/render work; cold loading has its own boundary.
- The line-geometry and probe-nodes experiments each still completed zero root
  comparisons on all nine 4-6-player size-15 probes. They did not resolve useful
  large-board search even where the deadline bound held. Hard V2 can interrupt
  its fallback, so “no ability loss” cannot be inferred from pruning/deadlines.
- The new Ultimate labels/training chain, numerical verification, separate
  strength checks and final difficulty acceptance must complete before that
  new candidate is selected. Existing asset updates/fit do not replace them.

No tests were rerun for this static review. Relevant existing checks to rerun
after actual integration include UI/session, Worker READY, runtime metadata,
replay/profile compatibility, native legality and the separately scheduled real
browser/strength acceptance. A passing fake-Worker test must stay distinct from
browser timing or playing strength.

Reviewed SHA-256 values:

```text
52ecf53c4aa958eb5e9188faedb35728947fb18a8f2431d81869ff2edd0c2bd8 web/web前端/LocalAIModes.js
3854b45666de983b62223acf38bdf704931751ea1b3cbcd400c67bddf123ae9b web/web前端/LocalGameSession.js
4d59e4fb0e646c359689a85ac528288eba747dcde8c505990c9564dfc5e252a6 web/web前端/LocalPlayerSetup.js
f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914 web/web前端/MultiplayerRuntime.js
af0919c63fdd466077c95c4424888ace0820d87203053b14c689fa0216bd1078 web/web前端/MultiplayerAIWarmup.js
d27211d121c3e17fdfaa94bf6a52ab1c94a323c0077748a4414f942fc69d961a web/web前端/AIWorker.js
14608dfac0b57d43488524e48ef81c4f61071ebef290a3fbb995f97ce7f094df web/web前端/ReplayCodec.js
e31fceeb27aefa674313c28271e5b60a9369f58a2121ec9058a362884f2c7fb3 web/web前端/OnlineApp.js
d7560db53483ab9ee2a7c423509142924545f1679ec35201b369e3b91fe161a0 web/web前端/assets/research-ai/multiplayer-v1/manifest.json
c77e491a5cdfdb0292b7c709a28977d986983f58a1c95a744980f9b09452c13a web/web前端/tests/verify-multiplayer-ui-session.mjs
89d41f1181812f65010f8b913ff52cfd6f466da04eddf02120136eb019d22aed web/tools/experiments/MultiplayerHardHeuristicRuntimeV2.generated.mjs
```
