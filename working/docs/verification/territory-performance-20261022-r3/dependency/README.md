# Exact territory dependency memo, round 3

Candidate: `local_artifacts/territory-performance-20261022-r3/candidates/dependency/GameEngine.js`.
Baseline: `b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0`.
Final standalone candidate: `f996333fdea577a0215309404aa6960f9309c6686286c110a1f42be500fe2b3d`.

This candidate adds two bounded, per-engine caches around the original raw
territory scorer and original breadth-first search. It does not change the path
iterator or coverage calculation. Native implementations remain available as
`_rawTerritoryUncached` and `_territoryBfsUncached`; overridden dependencies use
the original uncached path. This is a candidate result, not a release claim.

## Dependency closure

The raw scorer reads the supplied friendly node sequence, friendly line
sequence, optional ordered initial contour, `requireClosedRegion`, all enemy
points, and board geometry. The key preserves friendly and contour order,
distinguishes an explicit empty contour from no contour, and includes the full
enemy union. Enemy iteration order affects only boolean containment/membership
tests and cannot change candidate enumeration or tie order. The geometry key
contains the actual ordered positions, adjacency, boundary indices, key-to-index
map, row offsets, row-layout metadata, board size/shape, and wall-key word count.
Changed geometry empties both memo layers.

The raw function does not read the action history, logical edges, turn number,
current player, or resignation set. Those fields remain part of the complete
game and Superko state and are never omitted from a rule-state cache: this memo
only caches the pure geometric subproblem. Canonical transforms and player
dispatch still run normally and supply their complete transformed inputs.

A BFS result depends on its source, ordered topology, and obstacle membership.
The exact key covers the complete obstacle set. A second reuse check records
every neighbor of every vertex reached by the original BFS, including blocked
frontier vertices. If obstacle membership agrees on this entire read set, the
initial queue agrees. Inductively, each dequeue sees the same ordered neighbors
and obstacle decisions, so it writes the same distances and ordered predecessor
lists and enqueues the same next vertices. Changes outside that set cannot be
reached without first changing a tested frontier membership. The test opens a
separating channel and requires a miss; moving an obstacle beyond that closed
frontier safely hits. No distance-to-move heuristic is used.

Retained data is private to a module WeakMap. Raw result polygons are copied on
admission and on hits. BFS distances/predecessors are packed into private typed
arrays; every hit expands new independent arrays and intentionally carries no
iterator-specific metadata. Restore and temporary AI states may retain the memo
because subsequent hits compare the actual dependencies again.

## Bounds and admission

- Raw results: at most 64 entries, 131072 key characters, 16384 coordinate units.
- BFS: at most 12 complete obstacle views, with six sources admitted per view;
  at most 72 entries, 65536 key characters, and 524288 retained numeric units.
- The BFS numeric payload is at most about 2 MiB before bounded object/key
  overhead. Oversized entries are not retained. This is a structural bound, not
  a measured application heap claim.

The first attempt used a global 64-entry BFS LRU. Six-player canonical scans
evicted each other's sources, yielding no ordinary-move BFS reuse in the sampled
six-player sequences. It was replaced with bounded allocation per complete
obstacle view; each view retains its first six admitted sources instead of
evicting them during every contour scan. Unadmitted misses avoid unnecessary
packing. The original global-LRU candidate and results are preserved separately.

## Correctness and observed reuse

`targeted-final.json` binds the final candidate and the standalone verifier. It
contains 110 exact raw-result comparisons, 127 complete BFS comparisons and 48
complete ordered territory comparisons. Scenarios include 16 actual legal
moves, four skips, four resignations, 12 restores, four temporary search moves,
history-only changes, input mutation, returned-object mutation, an explicit
empty contour, native-method override, far-away obstacles, an opened channel,
and changed adjacency order. Every comparison passed. The independent reviewer
found no defect in the normal native-input dependency proof.

Actual new-move reuse, over four legal moves from each fixed position:

| Position | Raw result hits | Exact BFS hits | BFS read-set hits |
| --- | ---: | ---: | ---: |
| 2 players, triangle 15 | 1 | 17 | 0 |
| 3 players, triangle 15 | 8 | 46 | 0 |
| 6 players, hexagon 9 | 0 | 12 | 12 |
| 6 players, hexagon 15 | 10 | 36 | 0 |

These are actual hit counts, not latency reductions or complete work avoidance.
Several moves still miss both layers; many unchanged-player results cannot be
reused when the complete opponent obstacle union changes. Ordinary-move scoring,
identical-repeat queries, and cold fresh-engine scoring must be reported
separately.

The parent supplies `engine-perf-r3.mjs` for the full baseline differential.
`equivalence-global-lru.json` preserves the first implementation's 316-position,
1250-territory pass. `equivalence.json` is the final standalone candidate's run.

Commands from the repository root:

```powershell
node web/web前端/tests/verify-territory-dependency-r3.mjs --output <new-output.json>
node web/web前端/tests/engine-perf-r3.mjs --candidate local_artifacts/territory-performance-20261022-r3/candidates/dependency/GameEngine.js --label dependency --verify
```

`benchmark-consecutive.mjs` separately measures territory computation after the
same 16 real legal moves. It first warms the preceding position without timing
that query, constructs a fresh engine for each four-move sequence, alternates
the two variant Workers, and compares complete ordered territories and state and
history hashes. It is prepared but not claimed run here. The parent controls
the quiet timing window. A later combined candidate must add every new helper
that can affect scoring to `NATIVE_DEPENDENCY_METHODS` and record its own hashes.

No Mini Game source, build, commit, push, upload, or deployment is changed by
this standalone dependency experiment.
