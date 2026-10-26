# Live native edge geometry v1 — experimental candidate

Status: implemented for static review only; not executed, admitted, integrated or benchmarked.

Candidate: `web/tools/experiments/LiveNativeEdgeGeometryV1.mjs`.
Identity: `live-native-edge-geometry-v1`.

## Scope and installation contract

`installLiveNativeEdgeGeometry(engine, { nativePrototype, maximumEntries = 2048,
maximumCoordinates = 65536 })` replaces only `_cleanupBrokenEdges` and
`_getOpponentConnectedPieces` on one explicitly supplied engine. The default
prototype is from the bare `GameEngine.js` import. `GameController.js` imports
`GameEngine.js?v=20261021-frame-latency2`; a Controller experiment must explicitly
pass the prototype from that exact module. It must not substitute a bare engine
and call that a Controller check. Installation checks exact native function
identities, never source-text similarity, and rejects unsupported descriptors
before either method is replaced. No product file imports this candidate.

The cache retains only unfiltered lattice keys and parsed endpoint strings.
The current native
`getLinePoints` derives these from endpoint coordinates and `canConnect`, then
filters through `isValidPosition` / `positionKeys.has`. A tiny receiver invokes
the captured native geometry enumerator with an always-true membership predicate.
Each actual helper call filters the keys through the engine's current
`positionKeys.has`, fully before reading occupancy. This preserves native
membership/read order, including the empty-line `every` result. Same-size
in-place membership edits, replacement Sets, and rebuilt geometry do not stale
the retained segment. Changing `validPositions`, shape or size alone does not
change the native line method's semantics. This is not a claim that arbitrary
external mutations keep the rest of GameEngine's geometry indexes coherent.

Occupancy, edge membership, starting point, adjacency and reachability are read
again every call. BFS visits nodes in native insertion order using an index into
the queue. Legality, score, territory, history and connectivity are never cached.
The implementation leaves `getLegalMoves`, `_hasValidMoves`, `playMove`, batch
mode, auto-skip, territory updates and full snapshots untouched.

## Lifecycle, bounds and exceptions

- A module-local WeakMap isolates instances. An identical active installation
  returns the same handle; changed options, native prototype, or inactive/changed
  installation require explicit uninstall. A new undo/replay/Controller engine
  requires a separate installation. `replayBatch`'s private transaction engine
  remains native and inherits no instance wrappers.
- FIFO retention obeys both configured entry and coordinate limits. Canonical
  safe-integer endpoint strings are limited to 80 characters. Noncanonical,
  malformed or too-long segments use the current native line path without
  retention; no malformed-input acceleration or changed exception is intended.
- Method/wrapper identity drift clears the cache and permanently changes that
  installation to native delegation. It does not throw a new guard exception
  inside a partially committed `playMove`. Delegates invoke the current inherited
  helper when installation shadowed an inherited method; an originally own
  native data method delegates to that original value. The actual receiver is
  retained. The delegate never resolves through an engine's foreign own wrapper,
  which may itself be invoking a saved candidate wrapper. Wrong-receiver calls
  use the captured native helper. Existing exceptions propagate; no global move
  rollback is added or claimed. Function replacements on the existing prototype
  chain are covered; replacing/rearranging the chain with `Object.setPrototypeOf`
  after installation is outside the contract. Normal Controller restoration
  creates another engine and does not rearrange a live engine's prototype chain.
  Deliberately hostile Proxy descriptors/reentrant accessors or injecting a saved
  candidate wrapper into the prototype are also outside the installation contract
  (direct self-delegation is nevertheless avoided).
- Uninstall is idempotent, clears retention, restores owned wrappers to their
  original own-property descriptors (or removes them if originally inherited),
  and leaves foreign replacements alone. Its frozen receipt separately lists
  restored, foreign and failed properties. A third party that makes an installed
  property non-configurable can prevent removal; retained wrappers still delegate
  natively and the failure is reported. Saved wrappers remain native delegates.
- The frozen handle exposes `id`, `stats`, `size`, `coordinateCount`, `active`,
  `status`, `fallbackReason`, `limits`, and `uninstall()`. `stats` and `limits`
  return frozen detached copies; cache arrays/maps are never exposed. Statistics
  are `calls`, `hits`, `misses`, `evictions`, `bypasses`, `fallbackCalls`, and
  `invalidations`; `calls` counts geometry lookups, not moves or helper calls.

## Pending finite verification and evidence boundary

An independent verifier must compare native full nonbatch commits and full
snapshots under V3 for 3–6 players, with native enumeration and auto-skips, real
territory state, late/complex positions, illegal and Superko moves, exceptions,
geometry mutations, both retention bounds, duplicate installation, descriptor
restoration and foreign wrappers. Actual Controller query-module creation,
undo/replay replacement and restoration failure need their own checks. Ordinary
Controller `_applyMove` rendering failure occurs after the native commit and
does not promise rollback; `restoreMatchState` has a separate rollback contract.

Performance screening, if authorized, must report every player-count × cold/warm
cell and use the same full native work on both sides. This candidate supplies no
AI-strength evidence, no product wiring, no end-to-end response bound, and no
universal one-second claim. Old private-search geometry PASS evidence does not
qualify this live candidate. Product adoption requires a separately reviewed
lifecycle integration and new evidence.
