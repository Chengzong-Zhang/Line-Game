# V3 calibration core v1: isolated checkpoint API

Status: **STATIC IMPLEMENTATION / NOT RUN / NOT FROZEN**. The new source is
`web/tools/experiments/v3-teacher-calibration-core-v1.mjs`. Existing V2 teacher
assertions, data, models and application code are unchanged. This adapter does
not launch a process or load a model at import time.

## Policy and state contract

The root recipe is exactly `4 * playerCount` explicit successful submissions
from the canonical size-5 native V3 start. A policy-selected PASS is one explicit
decision even though native turnCount counts placements only. Automatic skips
remain native and are recorded separately; they are not extra decisions or
horizon plies. Per-seat actual decision counts are retained. A terminal at or
before the target becomes a missing root, including a terminal on the last
requested decision. No replacement root or seed is selected.

Root generation and baseline selection use the current full createMediumRuntime.
The three-player policy is the complete three-player-search-v4-round12 search;
four-to-six-player policies use hex-player-policy-v1. The currently bound search
has fixed root-width/opponent/rollout work; its clock values only report elapsed
time. The adapter does not replace it with a linear policy or change its
parameters. This source observation does not promise cross-machine bitwise
decisions. Completed decisions and their metadata are persisted and never
selected again on recovery. Nondeterministic elapsedMs metadata is omitted from
decision records; the outer harness records operation duration separately.

Continuation deliberately retains the old teacher's different response
contract: the original root actor always uses medium-linear, and opponents use
the selected medium-linear or simple300-linear response. Linear placements use
the full existing feature enumeration and descending weighted score followed by
y/x order; they PASS only when no native legal placement exists. A minimax PASS
may be a candidate action even when placements exist. No artificial terminal
procedure is provided.

Actual submissions use fresh restored native engines in nonbatch mode, with
native legal enumeration, automatic skips, complete returned snapshots and
terminal scoring. Private search optimization remains confined to the unchanged
policy/minimax internals. Checkpoints preserve native serialized rule state,
complete ordered history/edges, territory cache/revisions and snapshot legal
cache. Restoring a checkpoint constructs one engine and restores this state; it
does not replay or rescore completed moves.

## Construction

`createV3CalibrationCore({runtime, mediumProvider, simpleSpec, bindingIdentity})`
returns a synchronous core object. `bindingIdentity` is a 64-character SHA-256
identifier for the caller's frozen runtime/model recipe, separate from process
budgets or recovery-fixture identity. The simple specification is the exact
multiplayer-easy-v1 model from the bound manifest.

`runtime` supplies GameEngine, serializeEngineState, deserializeEngineEdges,
fastPolicyCandidates, multiplayerMetrics and MultiplayerMinimaxAI.
`mediumProvider(engine)` asynchronously returns the actual createMediumRuntime
result, including ai, policySpec and modelInfo. The core stores and checks the
complete Medium policy specification and model identity. Runtime imports,
asset reads and source hashes belong to the harness. The core's only nonstandard
source import is the unchanged pure evaluateNonterminalTeacher helper.

## Operations

| Operation | Behavior |
| --- | --- |
| `await createRoot(players)` | Create a root checkpoint with zero decisions and cached Medium identity. No action is played. |
| `await stepRoot(cp)` | Select and submit at most one full-Medium action. Phase is GENERATING, ROOT_READY or MISSING_TERMINAL_ROOT. |
| `createProposal(rootCp)` | From a nonterminal ROOT_READY root, create MEDIUM_PENDING without selecting an action. |
| `await stepProposal(cp)` | First call selects/persists the full-Medium baseline and returns MINIMAX_PENDING. Second call performs one minimax search and returns READY, NO_CONTRAST or NO_COMPLETED_RANKING. |
| `createUnit(rootCp, proposalCp, candidateId, response)` | Create a zero-action unit. candidateId is medium or minimax-distinct; response is medium-linear or simple300-linear. Requires READY with a genuine contrast. |
| `await stepUnit(cp)` | At most one explicit native action. The first is the candidate; subsequent actions follow the frozen linear response contract. |
| `censorUnit(cp, reason)` | Preserve a nonterminal prefix and its existing observations, set CENSORED and retain null outcome. This does not advance its action sequence. |
| `validateCheckpoint(cp)` | Verify the seal, recipe, sequence, phase, policy identity, state digest, action chain, seat counts and horizon structure; return a detached unsealed body. No engine or model executes. |
| `restoreEngine(cp.engine)` | Restore exact native state/cache, verify capture equality, return an engine. No action or policy executes. |
| `observe(engine, actor, horizon, plies)` | Compute a typed current 12/24 observation. A later terminal cannot backfill an earlier horizon. |

The minimax call uses depth min(players+1,6), 1,200 recursive visit nodes,
timeMs Infinity, pruning and PASS enabled, exactScores false, and no weights,
root prior or prior bias. Root enumeration, legal probes and terminal scoring
are outside that visit count; an independent wall deadline is mandatory.
Its entire returned ranking and original result ranks, score bounds and
completed-depth/cutoff/partial-iteration metadata are retained. A completed
depth below one is missing coverage. Otherwise its action set must match native
legal placements plus PASS. The contrast is the first differently keyed action,
not an asserted exact second-best minimax move. A terminated worker has no
returned checkpoint; the previously persisted Medium baseline survives.

## Durable record and observation boundaries

Every operation returns a JSON-compatible sealed record with schema
lifeline-v3-calibration-checkpoint-v1. Common fields are kind, coreIdentity,
bindingIdentity, sequence, engine, stateSha256, initialStateSha256, actions,
decisionCounts and integrity. Actions contain a one-based ordinal, actor,
point, policy role/model identity, selected-row/search metadata, pre/post rule
state hashes and native revision/turn/automatic-skip details. Root/unit sequence
counts committed explicit actions. Proposal sequence counts its two separately
persisted selection stages. The caller must atomically persist and validate
each returned record before dispatching another operation. A census status
change can keep the same action sequence; identify artifacts by phase/integrity
as well as sequence.

The forced candidate is excluded from continuedPlies. At 12 and 24 subsequent
explicit actions, observations store the exact state digest, graph metrics,
weights, softmax heuristic preference and weighted-strength margin. They are
explicitly uncalibrated nonterminal heuristics. If a natural terminal occurs
first, missing later horizons store terminal-identity observations, not
predictions. Previously captured nonterminal horizons are never overwritten.

NATURAL_TERMINAL is the only unit phase with a nonnull outcome. Native getWinner
is checked against all tied surviving area leaders. Outcome fields retain
integer V3 areas, equal winner shares and the actor area gap divided by valid
board points. These differ from heuristic margin fields. No wall limit, action
limit, interruption or CENSORED prefix creates a native outcome. CONTINUING
prefixes may be parked at the cost probe's 24-ply boundary for later approved
continuation. The maximum supported continuation is 256 response plies.

The core validates checkpoint structure and hash chains rather than replaying
every completed action on every resume. Independent short recovery tests and
native action replay must establish transition consistency separately. Seals
detect accidental corruption; the harness binds immutable artifact hashes and
the full source/model closure. Leases, STOP/PAUSE, automatic recovery, bounded
attempts, cumulative wall accounting and source checks belong to the supervisor.

This stage supplies no 16-unit aggregate, calibration result or launch
authorization. Later aggregation must keep 12/24 horizons, pure nonterminal,
mixed and all-terminal identity cases separate; count each final response
outcome once; and distinguish winner-share preference from native area-gap
preference. The original exact-double score/margin/coordinate ranking must not
acquire a post-hoc tolerance.
