# Exact minimum-area DAG certificate experiment

Status: BOUNDED_EXPERIMENT_COMPLETE_NOT_SELECTED. `MinimumAreaDagPath.mjs` and
its generated-engine experiment remain isolated; no application or frozen
teacher/search runtime imports them.

The earlier Pick-bound experiment left many equal-perimeter valid paths to
enumerate. This experiment asks whether one can identify the earliest minimum
area member of an entire shortest-path family before enumerating it. It is not
an approximate area evaluator and currently supplies no runtime speed claim.

For a complete convex unit triangular-lattice board, a fixed simple arc and a
shortest-path DAG disjoint from that arc's interior form a simple polygon for
every path. DAG paths are simple because distance strictly increases, and unit
lattice edges cannot cross away from a vertex. All paths have the same perimeter.
Pick's theorem makes geometric covered lattice points `(abs(shoelaceSum)+perimeter)/2+1`.
This is a lower bound on native vertex-wall flood coverage, not always equality:
nonadjacent wall vertices can also close a geometrically exterior pocket.
The signed shoelace sum is additive along edges, so its minimum and maximum are
computed over the complete DAG in polynomial time. If their closed-polygon
interval has one strict sign, the endpoint nearest zero gives the exact smallest
geometric covered area. A sign-changing interval is refused. Choosing the first predecessor
attaining each recurrence preserves the native backward DFS's earliest tie.

Before any integration, independently enumerate small path families and compare
the exact first minimizer and native flood area; exercise invalid geometry,
intersecting arcs and deadline exceptions. The helper intentionally does not
validate a complete board or friendly/enemy coverage: its caller must establish
the former and run the original native validity scorer on the returned candidate.
The original scorer must return **exactly the Pick lower bound**, not merely a
valid area. Otherwise the whole family retains native enumeration. This equality
certifies optimal native area and its earliest tie: every other native area is at
least its Pick area, itself at least the minimum; any earlier native tie would
therefore contradict the earliest Pick minimizer. An invalid or strictly larger
native minimum cannot replace the family. A proposed pair-level shortcut
would run only if every still-possible side has a native-valid minimum equal to its bound,
then consider the minima in original path/side order. Otherwise the whole pair
uses the original stream. Correct treatment of incumbent ties, duplicate walls,
native method guards and live deadlines is required before generating such a
candidate. The generated candidate uses this all-or-nothing pair rule, with
native polygon representation and the original incumbent validator retained.

This experiment does not change teacher v2 or its fixed qualification gates.

## Executed bounded checks

`minimum-area-dag-path-oracle-v1.json` records 384 complete DAG families and
4,312 paths, strict first-minimum agreement, 384 successful conditional native
certificates and 68 guard/deadline assertions, in 366 ms. The explicit simple
polygon with Pick count 17 and native flood count 18 is measured and correctly
refuses a shortcut. No geometric extremum ties occurred in these families.

`minimum-dag-leaf-v1.json` binds the original cost-summary checkpoint/result
hashes, run/cell identities and frozen source before/after. Sixteen small raw
territory pairs agree. In the five original failed complex leaves, both native
and candidate still failed to finish within each 3-second scoring limit (ten
attempts, each with an independent 3.9-second Worker limit). Only the four-player
h24/simple case reached certified pairs (10); the other four cases had none.
This does not resolve the complete-leaf bottleneck and is not selected for
application integration. Two incomplete computations are not an equality check.
Broader pair fallback/tie/override integration tests have not been run; there is
no complete complex-leaf equivalence or speedup claim.
