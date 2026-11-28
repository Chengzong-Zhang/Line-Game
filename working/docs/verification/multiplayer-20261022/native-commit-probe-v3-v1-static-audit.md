# Native V3 precheck diagnostic: independent static review

Status: **STATIC PREPARATION ACCEPTED; NO EXECUTION BY THIS REVIEWER**.
This reviews the single bounded potential screen, not a product change,
performance result, rollback implementation or permission to enlarge its scope.

Reviewed bytes:

- Harness `web/tools/experiments/diagnose-native-commit-probe-v3-v1.mjs`:
  `8ef31970944ac5a2243be2af4fcbf9857d7203d06216fd7bdf1b438163ce2b1d`.
- Protocol `native-commit-probe-v3-v1-protocol.md`:
  `9a4eb253a5ff8e8ce4729f953ff43f3dba2070fe5d2c410f3098521fc4c06347`.

## Input and selection review

Read the original V3 fixture producer and its existing completion receipt.
The 12 states were produced by native V3 replay of 512 frozen V2 actions;
they were not made by changing a restored state's version tag. This does not
make their distribution a V3 policy distribution.

Independently read the three selected raw fixture files and corresponding
attribution files; all six file hashes match their receipts. Each selected
state is a nonterminal V3 hexagon, size 15, turn 128, with 128 actions and
129 history entries. Its recorded original V2 state hash matches the old
attribution's fixture hash. The fixed actions are p4 `[16,0]`, p5 `[25,14]`,
p6 `[22,8]`. The original attribution appends candidates in geometry enumeration
order: these are **frozen enumeration first legal actions**, not AI-preferred
moves or a sample of actual AI submissions. No state/action replacement is
permitted after measuring them.

## Timing and state review

The target call chain exists: `OnlineApp.js:3249` performs `_evaluateMove`,
then `GameController.js:675` calls native `playMove`. This is the main-thread
success path, distinct from Hard's private batch-mode search engine.

Both sides use fresh native engines with deferred territory enabled and batch
mode disabled. A includes the native precheck; B includes `_captureReplayState`.
Both then time the complete native `playMove`, including automatic skip checks,
terminal scoring when needed, snapshot construction and snapshot legal-move
enumeration. Only the chosen root's duplicate precheck is removed; successor
legality probes still occur. Capture cost is inside B's total.

The initial empty-territory-cache issue was corrected before execution. For
each fixture, native root scoring now supplies the actual cache and polygons,
which are independently cloned into both sides. Root scoring/setup times,
areas, polygon vertex counts and state hash are retained. Preparation remains
inside the bounded worker and may time out without a placeholder replacement.

Every side of every pair constructs a new engine and asserts that
`_snapshotLegalCache` is absent. The preflight legality probe uses another
engine. Neither `view` nor replay restoration calls `getSnapshot`, so previous
post-move caches cannot eliminate the measured legal enumeration. Native
derived-cache warming from A's own precheck is part of the observed path.

Paired checks compare the full returned result/snapshot and serialized rule
state, history, turn/revision fields, resignation/skip/termination fields,
territory revision/cache, snapshot legal cache and mode/undo flags. Pure
derived hash/geometry/scratch caches are explicitly outside byte equality.
The diagnostic does not establish invalid-move/Superko/exception rollback,
stale Worker rejection or actual Controller/render integration.

## Fixed investment gate and limits

The script and protocol both predeclare exactly nine pairs: three per player
count, with AB/BA/AB for p4/p6 and BA/AB/BA for p5. The median of the nine
`A.totalMs - B.totalMs` values must be at least 5 ms, and each player's
three-pair median must be nonnegative. No selection of faster repeats or
replacement inputs is allowed. Failure means this fixed sample gives
insufficient reason to implement the change; it does not rule out expensive
attack cases elsewhere. Passing only supports a later product-plan review.

Sources, receipts and raw inputs are checked before/after. The two runtime
modules have no further imports. A separate worker allows termination during
synchronous native scoring. An incremental local journal preserves completed
observations. The independent 25-second process guard remains required.

Timing boundary: the harness's `elapsedMs` is sampled before its final journal
read and report write. It is an internal observation, not proof of full process
lifetime including final output. Report the independent outer elapsed time and
exit/reap status separately; do not substitute the internal number for that
external bound. This review ran no syntax check, game action or benchmark.
