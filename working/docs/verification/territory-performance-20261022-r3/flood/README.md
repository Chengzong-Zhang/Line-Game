# Round 3: boolean friendly-node coverage

The isolated candidate is
`local_artifacts/territory-performance-20261022-r3/candidates/flood/GameEngine.js`.
The production engine has not been edited by this subtask. Baseline SHA-256 is
`b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0`;
candidate SHA-256 is
`b143c4539d3691e6dc529de01518567e58833d577215d2c961ce86c84e4aa155`.

## Change and equivalence argument

Two envelope checks only need the proposition that every friendly node is
covered. `_coversFriendlyNodes` marks the same polygon vertices as walls and
uses the same boundary seeds and adjacency lists as `_getCoveredPoints`.
It returns false when boundary-seeded flood fill first reaches any required
friendly node. Such a node belongs to the final reachable-water set, so the
full query would also reject the envelope. If no required node is reached,
the same flood completes and all required nodes remain covered. Required
nodes already on walls are covered; an empty required set is vacuously true;
a key absent from the board is rejected just as the existing `has` method
would reject it. Polygon marking precedes those shortcuts.

This avoids copying the water array and building a friendly-key array for
each native envelope query. Rejected envelopes can stop before visiting the
rest of the board. The extra required-node marker is one fixed Int32Array
per engine (4 bytes per board point, 2,524 bytes for the maximum 631-point
board); it uses the existing epoch. Both the public query and boolean query
clear all marker arrays on epoch rollover. Early returns and exceptions are
isolated by the next epoch.

The public `_getCoveredPoints` still returns a detached water snapshot. Current
contours, complete candidate validation, v1 wedge checks and final territory
results keep that contract. Candidate enumeration, order, tie-breaking,
score semantics and path budgets are unchanged. Captured native references
preserve `_getCoveredPoints` and `_pointToIndex` instance/prototype rewrites:
the boolean query falls back to the original full query and `has` checks.
Rewriting the new helper also disables the native envelope optimization.

## Verification

```powershell
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-flood-r3.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/engine-perf-r3.mjs' --candidate 'local_artifacts/territory-performance-20261022-r3/candidates/flood/GameEngine.js' --label flood --verify
```

Both commands passed. `verification.json` records 504 boolean comparisons,
432 full ordered raw-territory comparisons, 384 checks that an earlier public
coverage snapshot survives later boolean queries, three malformed/throwing
polygon inputs followed by successful reuse, both epoch rollover paths and
instance/prototype overrides with unchanged observable call counts. Fixtures
include a closed concave notch, repeated walks, adjacent duplicates, inside
and outside excursions, invalid vertices, empty friends, wall friends and
exposed boundary friends on triangular and hexagonal boards. Raw comparisons
exercise both v1 and v2 validation paths.

`equivalence.json` records the independent unified differential: 316 positions,
1,250 complete ordered territories, 22 geometries, 1,408 walls, 20 games,
101 attacks, 94 captures and 20 terminal states.

A mechanism-only probe observes zero adjacency-list reads when an exposed
boundary friend immediately rejects the candidate, versus 217 reads for the
full reference flood. This is not a wall-clock performance claim. Formal
timings are pending the parent task's exclusive benchmark schedule. Browser,
device, deployment and user-visible latency have not been checked here.
