# Live native edge geometry v1: finite independent screen

Status: **PREPARED / NOT RUN**. Candidate ID: live-native-edge-geometry-v1.
Root must grant the computation window after candidate, harness, protocol and
manifest receive independent static review. This is a new live-submission
candidate, not a rerun of the rejected precheck-removal experiment.

## What is held fixed

Only the experimental candidate may replace _cleanupBrokenEdges and
_getOpponentConnectedPieces. Both sides retain the actual Controller-tagged
GameEngine class from GameEngine.js?v=20261021-frame-latency2, native
getLegalMoves, _hasValidMoves, _evaluateMove, playMove, skipTurn, auto-skips,
territory updates, and full returned snapshots. _isReplayingBatch remains false
for submitted actions. The native replayBatch implementation creates its own
temporary batch transaction during replay tests; that transaction remains native.

No model, search runtime, neural package, training or trajectory collection is
run. No browser or product application is launched; native engine and Controller
methods are exercised in the finite Node harness. Product sources remain untouched.
The current Controller and its Renderer/NetworkManager/TerritoryWorkerPool/
TerritoryWorkerSession/AIStateProtocol closure, LocalUndo, native engine, the
candidate, this harness/protocol and the candidate design are bound by SHA-256.
OnlineApp is a bound semantic reference, not imported or executed. Query strings
are intentional module identities; the physical file hashes cover their bytes.

The four performance fixtures are the existing native V3 replay states at size
15 / turn 128 for 3, 4, 5 and 6 players. The immutable V3 fixture receipt and
policy enumeration receipt bind all eight raw files. Each V3 sourceStateSha256
must join the old enumerated physical/history state. Fixed actions are [6,5],
[16,0], [25,14] and [22,8]. They are the first actions of frozen enumerations,
not model-first moves or actions selected by timing.

## Stage 1: finite correctness and real root-cache preparation

Internal budget: 20,000 ms; independent outer process budget: 25,000 ms.
The worker stop is scheduled 2,000 ms before the internal boundary. Input reads,
hash checks, native root scoring and incremental evidence writes belong to this
stage. elapsedBeforeReportWriteMs excludes the final report write; the outer
receipt must record complete process lifetime. No timing is claimed from this
stage as an AI response benchmark.

Exactly 27 named grouped checks are required:

- For each of four late V3 states, independently compute real native root
  territories once, preserve full polygons/revisions, compare the current
  player's complete ordered legal set and each player's native move-existence
  result, preserve state under probes, submit the fixed legal action with full
  snapshots, mutate returned snapshots to check alias isolation, and restore
  the original root including its real display cache. Four grouped checks.
- For each of those states, compare invalid and constructed complete-history
  Superko rejection, native probe exception restoration, and direct-commit
  exception parity. Four grouped checks. The exception is injected after
  native _addNode via the state-hash method. Native playMove has no generic
  exception rollback; the test must not describe equal partial state as atomicity.
- On the fixed four-player late state, eleven individual warmed-cache mutation
  checks cover same-size positionKeys delete/add, replacement membership Set,
  replacement/in-place validPositions, size/shape change, line/state method
  drift, occupied-line breakage, explicit-edge removal and birth-node removal.
  Membership witnesses are selected structurally from a real connected edge's
  non-endpoint line coordinate in fixed iteration order. They must already be
  in native alive output, then disappear from it after membership removal.
  Occupancy at the removed coordinate is also cleared: native filtering must
  keep the original edge, while a stale prefiltered cache would delete it.
  Arbitrary geometry mutations here test helper equivalence only, not coherence
  of every other board index or validity of a user-editable geometry API.
- Two grouped traversal checks exercise a one-entry FIFO and a coordinate cap
  equal to the fixed fixture's longest raw edge length. Real retention and
  eviction are required for both bounds. The second group also exercises a
  one-coordinate limit and requires actual oversized-line native bypass.
  Both ordered results and state must match. Default bounds are also asserted.
- One grouped installation check covers the real tagged prototype, rejection of
  the wrong bare class, invalid limits, duplicate/conflicting installation,
  frozen detached statistics/limits, idempotent uninstall, preservation of a
  later foreign method, saved-wrapper calls after removal/on another receiver,
  a foreign method calling the saved wrapper without recursion, atomic
  installation rejection for a blocked second method or non-extensible engine,
  and fresh-instance cache isolation.
- One grouped prototype-drift check covers both helper names, current inherited
  prototype delegation and an original own native descriptor's shadowing, then
  checks exact descriptor restoration. In-memory prototype edits are restored
  in finally; no source bytes change.
- For each of 3–6 players, a compact size-5 Controller fixture with permuted
  explicit starts uses the actual _createEngine/_applyMove/restoreMatchState
  methods and LocalUndo plan. It checks successful engine replacement, stale
  Worker result rejection, failed replay retaining the old engine, renderer
  failure during restore rolling back the engine, callback replay exceptions,
  restoration of Controller option/point identities, epoch, last action and key
  rendered snapshot fields, ordinary _applyMove renderer failure retaining the already committed move,
  and exact native terminal territory/winner snapshots after passes. Four
  grouped checks. Renderer methods are Node mocks using the existing local-undo
  test pattern; this does not verify canvas pixels, Vue handlers, network sync
  or browser scheduling.

Root preparation is incremental and uses four fresh local JSON files containing
the complete native territory caches. The compact correctness report records
their hashes and byte counts. They remain local and must never be replaced by
placeholder areas or zero polygons. Preparation has no separate extra budget.
Any failure/timeout/incomplete case means stage 2 is not admitted.

Cost estimate from prior native preparations: roughly 7 seconds for the known
4–6-player roots plus unmeasured 3-player preparation, followed by finite
enumeration/submission and small Controller checks. Completion within 20 seconds
is uncertain. This cap has priority; do not drop cases, change fixtures, extend
time or rerun the same code after observing an outcome.

## Stage 2: full native-submission potential screen

Internal budget: 25,000 ms; independent outer budget: 30,000 ms. The stop margin
and elapsed-field limitation match stage 1. Stage 2 requires the exact stage-1
PASS receipt, same manifest/source closure, and all four prepared-root hashes.
It restores those real root caches without recomputing territory preparation.

Exactly 24 pairs: 4 player counts x 3 repeats x 2 cache conditions.
For each player count in order 3,4,5,6, repeat in order 0,1,2; within a repeat,
cold then warm. Pair order is AB when (players + repeat + isWarm) is even,
otherwise BA. All samples are retained. A is native; B is this new candidate.
Both perform native _evaluateMove(fixedPoint) followed by native playMove,
including auto-skips, successor legal enumeration and the complete snapshot.

Every timed side starts on a fresh independently restored engine. No prior
getSnapshot is permitted, and _snapshotLegalCache must be absent before timing.
Neither post-commit engine nor successor legal cache is reused.

- Cold means the candidate installer and its first geometry-cache use. B's
  installation cost is inside the timed total; A performs no installation.
- Warm means both engines have run one identical root helper traversal for
  every active player before timing; B is installed before this traversal.
  Priming must preserve rule/display state and leave snapshot legal cache absent.
  Only geometry is intentionally retained. Priming and construction are outside
  the paired intervals but inside the 25-second stage bound.
- Neither label means OS/JIT/module/Worker/browser cold start. Native root
  preparation and other cases may already have warmed process code.

Record installation, probe, native commit and total durations, paired ratio
A.totalMs / B.totalMs, paired saving A.totalMs - B.totalMs, cache statistics and
state/result hashes. Compare complete snapshots, rule/display state, ordered
edges/history, revisions and snapshot legal cache after every pair. Both
default retention limits must hold. Derived scratch/geometry-cache bytes need
not be identical. This work does not remove the preliminary probe.

Predeclared conjunctive investment gate:

1. Median of all 24 paired ratios is at least 1.05.
2. Median of all 24 paired absolute savings is at least 5 ms.
3. For EACH of the eight player-count x cold/warm cells (three pairs each),
   median ratio is at least 1.00 AND median saving is at least 0 ms.

Even-size medians use the arithmetic mean of the central two sorted values.
Missing pairs, any equality failure or any source drift fail the screen.
Do not pool away an individual player/cache regression, select actions or
repetitions by timing, change the gate, or retry unchanged code to pick a win.
A PASS only justifies reviewing product lifecycle integration; it does not
establish browser/end-to-end acceleration, stronger AI, all-state correctness,
or a universal one-second bound.

## Admission, commands and outputs

Candidate and harness syntax checks share a 3-second outer maximum, then stage 1 (25 seconds outer);
only a complete stage-1 PASS with unchanged bindings admits stage 2 (30 seconds
outer). The aggregate admitted process budgets are at most 58 seconds.
Root coordinates exclusive test access. Old static server PID 41680 is not a
test worker; any exemption must match that exact PID and known server command.
Do not stop or reuse another session's process.

Future entries, requiring fresh paths:

    node --check web/tools/experiments/LiveNativeEdgeGeometryV1.mjs
    node --check web/tools/experiments/screen-live-native-edge-geometry-v1.mjs
    node web/tools/experiments/screen-live-native-edge-geometry-v1.mjs correctness docs/verification/multiplayer-20261022/live-native-edge-geometry-v1-correctness-r1.json local_artifacts/multiplayer-20261023/live-native-edge-geometry-v1-correctness-r1.jsonl local_artifacts/multiplayer-20261023/live-native-edge-geometry-v1-prepared-roots-r1
    node web/tools/experiments/screen-live-native-edge-geometry-v1.mjs benefit docs/verification/multiplayer-20261022/live-native-edge-geometry-v1-benefit-r1.json local_artifacts/multiplayer-20261023/live-native-edge-geometry-v1-benefit-r1.jsonl docs/verification/multiplayer-20261022/live-native-edge-geometry-v1-correctness-r1.json

The independent outer supervisor must use hidden processes, fresh stdout/stderr
and outer receipts, bind the manifest/harness/candidate, record exact arguments,
PID, start/exit timestamps, process lifetime, exit code and timeout, kill the
entire owned process tree on deadline, wait/reap, check no owned residuals, and
verify source/input hashes afterward. Root supplies/reviews this wrapper before
admission. These are short finite diagnostics, not unattended training jobs.
No automatic restart or second attempt is authorized. Preserve every failure.

Compact protocols, configs and receipts may be committed after review. Raw
prepared roots, journals and logs remain local. This protocol and manifest are
not frozen until the independent static review and root admission bind their
final hashes.

