# Hard V2 actual application integration, first local verification

The current application bundle and its principal playable routes passed local
verification on 2026-10-23. This is a local integration and measured latency
result. The broader interaction matrix proposed in the integration plan is not
yet complete; the unexecuted cases below remain open. Nothing was committed,
pushed or deployed, and no model qualification or strength promotion follows.

## Implemented application route

`OnlineApp.js` selects one resident Worker using the active match geometry and
all active seat profiles. Native 3–6-player matches containing Hard use the new
single-file bundle, including mixed Hard/Easy/Medium seats. Public model ID
`multiplayer-hard-v1` is unchanged. Other official IDs delegate to the external
general runtime, and Ultimate retains its admission refusal. Generic-board Hard
and ordinary two-player matches use the original Worker route.

Both the bundled adapter and direct general-runtime native Hard branch use
`MultiplayerHardResources.js`, with failed resource promises evicted, cloned
parameters, and a fresh AI/fallback per computation. Old-Worker callbacks are
rejected by instance before READY/RESULT/ERROR processing. Hint/replay one-shot
Worker factories were not changed.

This build uses the original Hard search implementation: it does **not** yet
contain the separately investigated EdgeGeometry or NativeRestore changes.

## Frozen identities and commands

- Build root: `local_artifacts/multiplayer-20261023/hard-application-build-v1`.
- Bundle: `web/web前端/MultiplayerHardAIWorker.bundle.mjs`, 227745 bytes, 19
  internal modules, esbuild 0.25.12.
- Bundle SHA256: `d1bf3a99596beea8edea68c66ad819417486eab3337da8ef3fc10ffdf005acea`.
- Browser snapshot: `local_artifacts/multiplayer-20261023/hard-application-browser-v1`.
- Snapshot identity: `ad5566368165486e56cb23babc4429df14d3fa128159cc2196e597d2b9fd84e3`.
- Preparation file SHA256: `d51ac33cf1c51f85c517c51e6cc780025f4e95532a01c7e5bdeecf69d5925ef4`.

Exact build, test, preparation and audit commands are recorded in
`hard-v2-application-implementation-preparation-v1.md`; the machine-readable
reports also retain their verification commands and source hashes. The original
preparation documents and build receipt retain their historical pre-verification
status. The emitted manifest's `verified: false` was not rewritten after testing;
acceptance evidence is in the separate reports below, not asserted by a build.

| Executed check | Result |
| --- | --- |
| First application build | Exit 0; previously missing live bundle generated |
| `verify-local-ai-worker-factory.mjs` | PASS, 20 native contexts and fallback routing |
| `verify-multiplayer-hard-application-bundle.mjs` | PASS, 8 groups, 20 contexts, actual emitted bytes |
| `verify-multiplayer-ui-session.mjs` | PASS, 16 profile sessions and 4 replay cases |
| `verify-multiplayer-hard-application-session.generated.mjs` | PASS, existing cases plus mixed Worker and old-Worker identity checks |
| Original 40 browser requests through actual application factory | PASS on all first attempts |
| Independent fixed-pool audit | PASS, all 174 candidates natively legal |
| Independent observed-game audit | PASS for its explicit required coverage, 109 applied moves |

The emitted-bundle Node check includes controlled early-message delivery,
resource-load failure/retry, current Medium parameter equality, fresh AI objects,
unchanged budgets, generic and mixed delegation, unknown-ID rejection and typed
Ultimate refusal. Its Hard computations are terminal/topN-zero checks, not a
search benchmark. Forced early arrival is a controlled Node case, not a claim
about when actual native browser events arrived.

## First 40 actual-application browser requests

The unchanged pool, 650 ms budget, depths 12/24, topN 5 and full RESULT endpoint
were retained. The first request in each resident batch and every cold request
include Worker creation. Cold means a newly created Worker; HTTP/browser caches
were not cleared. All three first batches were retained without retries.

| Mode | Requests | p50 ms | p95 ms | Max ms | At or above 1000 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Resident | 28 | 654.0 | 667.6 | 687.1 | 0 |
| New Worker | 12 | 695.5 | 699.5 | 700.7 | 0 |
| Combined | 40 | 654.8 | 699.4 | 700.7 | 0 |

The large size-15, 4–6-player subset still had **18 of 24 requests with zero
completed root comparisons**, and only 9 complete comparisons in total. This
result establishes neither preserved playing strength nor a universal one-second
bound. It preserves the remaining throughput problem for the next optimization.

## Actual UI observations and replay

The browser used the actual game controls, application Worker factory, native
Workers and controller. The observer recorded requests/results/cancellation and
controller before/after states without injecting moves or search requests. Six
incrementally saved cumulative reports contain 111 unique requests, 109 results
applied to the game, two cancelled requests and 441 natively legal candidates.
The independent auditor removes duplicate cumulative rows only when identical.

| Case | Actual browser observation |
| --- | --- |
| Three-player triangle, size 5 | Hard/Easy/Hard on one Worker; complete 8-action game |
| Four-player hexagon, size 5 | Hard/Medium mixed seats; 14 applied actions, paused during a pending request |
| Five-player hexagon, size 5 | Hard/Medium mixed seats; 17 applied actions, paused during a pending request |
| Six-player hexagon, size 5 | Hard/Medium mixed seats; complete 55-action game |
| Four-player triangle, size 5 | Generic Hard on original Worker; complete 5-action game |
| Ordinary two-player triangle, size 5 | Original Minimax route; complete 10-action game |
| Player-count/shape changes | Applied through real setup controls and new games, with new Worker sessions |
| Ultimate UI | Observed disabled option on native 3–6-player setup; no browser refusal request was forced |

The reports' scenario strings are operator annotations. Independent claims are
restricted to the actual recorded requests, native legality, controller state
transitions, Worker identities and cancellation, not an inferred button sequence.

## Remaining interaction coverage

| Case | Current evidence | Still unexecuted in real browser |
| --- | --- | --- |
| Persistence/reload | Node mock storage and fresh `App.setup()` retain all four profile choices for 3–6 players; generic save/restore also checked | Actual page reload and persisted match restoration |
| Replay | Node replay document integrity, seek and exit restore original live state | Actual replay controls and hint/replay one-shot Worker route |
| Pause/resume | Node timeout/retry and explicit cancellation; browser pending-request pause twice | Browser continue after pause |
| Replaced Worker | Node rejects old Worker with a current forged request ID after retry and after 6→3 reconfiguration | Dedicated same-player-count reset during pending computation |
| Undo | Common termination path was statically reviewed only for this bundle integration | Bundle-specific undo during pending computation; no dedicated Node undo case was executed in this round |
| Mixed Human/Hard | Pure routing and profile logic checked | Actual Human/Hard game |
| Seat/difficulty changes | Node profile/routing checks and real setup selection between games | Change during a pending computation |

These items can be combined with the next new-bundle browser window. They are not
included in `PASS_APPLICATION_GAME_REPLAY_AND_REQUIRED_COVERAGE`, whose explicit
required set is native counts 3–6, mixed Hard Worker, generic Hard, ordinary two,
and at least one cancellation.

## Compact evidence and cleanup

| Report | SHA256 |
| --- | --- |
| `hard-application-bundle-node-v1.json` | `d946d7b11a7e682517d8a8c49aad337fa01d623e20063815ee67cde540649344` |
| `hard-application-browser-independent-v1.json` | `5b1f54d1f6566e28de5ad9000d26230e790a5e7f5e72ae34a982a0ad54437ebb` |
| `hard-application-game-independent-v1.json` | `21aadd52cbe7c007e196e6d276709b9b041d1d9b5ef3cecf172bb39c294815e4` |

Raw request/game reports, frozen sources, source map and the final screenshot
remain local under the snapshot directory. All observed Workers terminated. The
bounded local host (PID 72100, terminal session 57561) was stopped through its
STOP marker, returned exit 0, and was confirmed absent with the process inventory.
The shared CPU/I/O window was then explicitly returned to training. Peer static
review of the four added modules and narrow application edits found no definite
blocking defect; it was separate from runtime acceptance.
