# Live native edge geometry v1: independent static admission review

Status: **STATIC_REVIEW_CLEAR_FOR_ONE_BOUNDED_SCREEN; NOT A RUNTIME PASS**.

Reviewer: `multiplayer_data`, independent of the candidate author and screen
author. Review date: 2026-10-23. This review used source reads, file hashes and
existing JSON evidence only. It ran no syntax check, game, benchmark, training,
browser or screen process. Root alone controls the computation window.

## Frozen review identities

| Artifact | SHA-256 |
| --- | --- |
| `web/tools/experiments/LiveNativeEdgeGeometryV1.mjs` | `84365a670e19c543334eb0a69624b17fb97e91b31f148afd89be353da194d210` |
| `docs/verification/multiplayer-20261022/hard-live-native-edge-geometry-v1-design.md` | `31fa2506329734feadd29b1fbf3fef7ddbc0683b6996430a444016d6a719fcd4` |
| `web/tools/experiments/screen-live-native-edge-geometry-v1.mjs` | `c927bf908cda1ff72aecaba7fe1be7304762310c511f97d00b25720265b84d0b` |
| `docs/verification/multiplayer-20261022/live-native-edge-geometry-v1-screen-protocol.md` | `292bec94d2be82c743153fbb259a38dac32eae65386feb39e8ec79d7bd6ba046` |
| `web/tools/experiments/live-native-edge-geometry-v1-screen.manifest.json` | `e1204d92da2c14b2ff60af582b39ffbe4ff0a339f30070025ef078c70946eef1` |
| `web/tools/experiments/run-live-native-edge-geometry-v1-screen.ps1` | `b3c1a4336bc7b057a8b7302ef9b3401d06811fd3db22fce24546c7eabeced8b3` |
| `web/web前端/GameEngine.js` | `3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627` |
| `web/web前端/GameController.js` | `914a0898c7f5b590407e09d395f25b1999c36fd6a2c5edbaab879ac6742a22e5` |

All 15 source/input hashes in the final manifest matched their current bytes.
The imported physical-file closure is complete: candidate, harness, GameEngine,
GameController, Renderer, NetworkManager, AIStateProtocol, TerritoryWorkerSession,
TerritoryWorkerPool and LocalUndo. Query strings remain distinct module
identities even where physical source bytes are shared. OnlineApp is a bound
reference only. The Controller constructor's TerritoryWorker URL is not invoked
by this Node method-mock harness; asynchronous territory scheduling is explicitly
mocked. No browser Worker integration is covered.

## Candidate semantics and lifecycle

The candidate replaces exactly two instance helpers. It does not replace legal
enumeration, probe/commit control flow, auto-skip, territory scoring, batch mode,
or snapshot construction. The source retains unfiltered lattice coordinates and
parsed endpoint strings. Current membership is fully filtered before occupancy
short-circuiting, matching the native read order. Occupancy, edge membership,
initial node, adjacency and reachability are recomputed. Same-size membership
edits therefore do not reuse previously filtered geometry. Shape/size or
validPositions mutations alone do not change the native getLinePoints contract;
this does not establish coherent arbitrary mutation of other board indexes.

Entry and coordinate limits bound FIFO retention. Canonical, safe-integer
segments are retained; noncanonical/oversized inputs take the native line path.
Cache arrays are private. Statistics and limits are frozen detached values.
WeakMap ownership separates instances; a new Controller/undo engine needs its
own installation. Native replayBatch transaction engines remain unmodified.

Installation checks both descriptors before writing either method. Ordinary
configurable own data descriptors are restored exactly. Nonconfigurable,
accessor and incompatible nonextensible installations are refused. Uninstall
preserves foreign replacements, clears retention and reports restoration
failures. Saved wrappers delegate after uninstall; wrong receivers use captured
native helpers with the actual receiver.

Method drift disables caching without adding a guard exception during a partly
committed move. Inherited helper replacements delegate through the current
prototype chain; originally own helpers retain their shadowing semantics. The
delegate avoids resolving through a foreign own wrapper that may call a saved
candidate wrapper. The design explicitly excludes rearranging the entire live
engine prototype chain, hostile/reentrant descriptors and injecting a saved
candidate wrapper into that chain. Normal Controller replacement creates another
engine and is a separate supported lifecycle.

## Prepared checks and evidence sensitivity

The 27 grouped checks use the real Controller-tagged engine module. The harness
calls GameController.prototype._createEngine and asserts that exact prototype;
it does not substitute the bare class to claim Controller coverage.

The prepared checks cover ordered complete legal moves, move existence, probes,
native nonbatch commits, full snapshots and snapshot aliasing; illegal and
complete-history Superko rejection; probe exception restoration and native
direct-commit partial-state parity; geometry/grid/edge/birth-node changes;
capacity; installation, foreign wrappers, receiver and uninstall behavior;
prototype helper replacement; Controller custom starts, undo/replay replacement,
stale results, replay/renderer failures and terminal scores.

Membership mutation now selects an actual connected edge's non-endpoint line
coordinate after warming. It removes that membership and clears occupancy,
requires native alive output to lose the coordinate, and requires the original
edge to survive. This is sensitive to the prior stale prefiltered-cache defect.
Both entry and coordinate eviction must actually occur. A one-coordinate
subcase must actually bypass oversized lines while retaining no geometry.

Ordinary Controller _applyMove commits before rendering and has no general
renderer-exception rollback. The harness asserts that committed state remains.
restoreMatchState separately restores the old engine, option/point identities,
epoch, last action and key renderer fields after failure. No invented universal
move rollback is required. The private replay transaction remains native.

Read-only inspection also verified the two existing receipts, all eight raw
fixture/action hashes, and all four sourceStateSha256 joins. The fixed roots are
native V3 replays of frozen V2 actions, at size 15 / turn 128 for 3–6 players.
The fixed first-enumerated actions are respectively `[6,5]`, `[16,0]`, `[25,14]`
and `[22,8]`. They are neither model-best actions nor timing-selected actions.
The fixture provenance does not establish a V3 policy distribution.

## Screen and outer-process admission

Correctness must finish all 27 groups and create four real native territory
caches within its declared boundary. Benefit requires that exact successful
receipt, unchanged manifest/source bindings and prepared-root hashes. It uses
24 fresh-engine pairs, balanced order, three repeats per player/cache cell,
full native probe plus commit and complete result/state equality. Cold includes
installation; warm primes both sides identically and does not precompute the
successor legal cache. These labels do not mean browser or OS cold start.

The gate is unchanged: overall median paired ratio >= 1.05 and saving >= 5 ms,
with all eight player/cache cells having median ratio >= 1 and saving >= 0 ms.
Even-size medians average the central two sorted values. Missing evidence,
inequality or drift fails. No selective repetitions or automatic retries exist.

The reviewed outer wrapper gives candidate/harness syntax checks a shared 3 s
budget, correctness 25 s, benefit 30 s, and a 58 s aggregate boundary. Nonpositive
stage budgets are rejected before launch. Processes are hidden; exact arguments,
PID, timestamps, exit status, timeout and measured lifetime are recorded. The
wrapper retains Process objects, kills an owned tree on timeout, bounds reap
waits, and always attempts final cleanup and source verification. A PASS report
with nonzero exit cannot become outer PASS; residual owned processes fail.
Fresh paths preserve previous evidence. The known static-server exemption is
restricted to the exact PID and command specified in the protocol.

The earlier outer defects (possible WaitForExit(-1), ignoring nonzero benefit
exit, non-failing residuals and missing exception-path cleanup/hash checks)
are resolved in the reviewed wrapper identity above. No remaining static
blocker was found for this one finite diagnostic window. Runtime correctness,
completion, benefit, browser responsiveness, AI strength, product integration
and a universal one-second response remain unproven by this review.
