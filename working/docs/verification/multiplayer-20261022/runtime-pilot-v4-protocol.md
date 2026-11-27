# v4 paired-comparison development protocol

Prepared on 2026-10-23 before the v4 evaluation. **Not launched by this document.**
The v3 result remains `FAIL-DEVELOPMENT-SCREEN`: ultimate/hard 18.75% was below
the fixed 23.75% reference. Do not weaken or reinterpret that gate.

## Candidate and required checks before freezing

The proposed algorithm changes Ultimate's fallback to the trained GNN's legal
placement argmax and changes how it can publish a better root decision while
its time budget is running. Hard retains the old complete-phase algorithm.
Ultimate evaluates the incumbent first,
then candidates in GNN-prior order. It may replace the incumbent only after both
candidate and incumbent have complete, comparable leaf values for the same
rollout horizon and response-policy set, exceeding the existing improvement
threshold. A timeout inside an action, continuation or canonical leaf must not
publish a partially evaluated value. All legal roots remain eligible, including
PASS for search. The fallback is PASS only when no legal placement exists.
A new horizon must reevaluate
the incumbent under that horizon before comparing a candidate.

This is a substantive algorithm change from v3, which discarded an unfinished
all-root phase. It is not claimed to preserve v3's selected move or playing
strength. The proposed source is frozen only after independent checks verify
the complete-comparison publication invariant, deadline cleanup, legality,
state preservation, all-root eligibility and current-model identity. Tests must
cover timeout between the incumbent and candidate, timeout inside canonical
scoring, and a later horizon whose incumbent differs from the original fallback.
Record complete comparisons separately from complete all-root phases; one does
not imply the other. Keep evidence that the published candidate and comparator
use the same horizon and response policies, and that the improvement threshold
was met. Terminal tied winners retain canonical split shares.

Expected rule engine SHA-256:
`469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238`.
This is a concurrent cache optimization relative to the frozen v3 engine. The
independent `engine469-vs-frozen-v3-v1.json` report covers 12 states / 114 roots
with canonical scores and ordering unchanged. Native-scoring deadline cleanup
is separately covered by `deadline-isolation-engine469-v1.json` and
`rollout-independent-engine469-v1.json`. These bounded checks support adopting
that exact engine for this new candidate, not an unqualified proof of global
equivalence. Preserve the old engine in all v3 runs. If the expected engine hash
or algorithm contract changes again, prepare a new protocol version.

Use the independently audited final v3 learned tensors unchanged, with the
separately verified v4 runtime-metadata correction:
manifest `d7560db53483ab9ee2a7c423509142924545f1679ec35201b369e3b91fe161a0`,
weight `34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a`.
The prior manifest was `3a8ec6cd3be8852bfe1d69cc43fbe02736d1c472bbc51d6bfa37b31cb94cd714`;
only Ultimate's runtime interface metadata was corrected to the actual native
multiplayer geometry. `runtime-metadata-v4.json` verifies all 44 native
player-count/size cells, the unchanged 300-update simple policy and all Ultimate
fields outside the three runtime-metadata blocks. Weight bytes, training data,
selected lineage and model parameters remain unchanged. This is not retraining.
Any further weight training is a separate candidate and protocol revision.
Keep total decision budgets unchanged for this candidate; do not silently use
a larger budget to attribute a difference to paired comparison.

## Unchanged schedule and gate

32 games: size 5, player counts 3/4/5/6, challenger in first/last seat, four
matchups easy/medium, hard/medium, ultimate/medium and ultimate/hard. Remaining
seats use the opponent tier. Canonical territory-v2 rules; 200 actions per game.
Truncated games receive no victory share and are excluded from the share
denominator; all 32 games must naturally terminate for the gate to pass.
Tied winners divide one point, and each eight-game matchup's scheduled mean
1/playerCount reference is 0.2375.

The exact existing `four-tier-development-screen-v2` gate applies:

1. 32 natural terminal games, every action/model identity/score replay valid.
2. Hard/medium mean share strictly greater than its reference.
3. Ultimate/medium mean share strictly greater than its reference and at least
   hard/medium mean share.
4. Ultimate/hard mean share at least its reference.

Report each matchup by player count and seat, complete-comparison counts,
all-root-phase counts, fallback and timeout rates, and latency. v3 diagnostics
informed this algorithm; reuse of the schedule is a development selection
screen, not fresh held-out evidence or statistically proven monotone strength.
A failed gate remains failed. Size-7/9 expansion requires a separately versioned
protocol and must use the exact accepted frozen candidate, not drifting live
files. This document does not start or authorize a gate bypass for that expansion.

## Execution and evidence

Freeze a new `runtime-pilot-v4/frozen` directory after the candidate checks and
record all source/config/asset hashes. Use 30 minutes total, ten-minute worker
segments, durable per-action checkpoints and the existing validated independent
supervisor. Completed games are never repeated after interruption. Preserve
partial writes, bounded retries, duplicate exclusion and explicit `PAUSE`/`STOP`
controls inside this run directory. No v1/v2/v3 files are overwritten.

```powershell
node web/tools/multiplayer-data-evaluate-launch.mjs --worker web/tools/multiplayer-data-evaluate-v2.mjs --config web/tools/configs/multiplayer-data-runtime-pilot-v4.json --run-root local_artifacts/multiplayer-20261022/runtime-pilot-v4
node web/tools/multiplayer-data-evaluate-audit.mjs local_artifacts/multiplayer-20261022/runtime-pilot-v4 docs/verification/multiplayer-20261022/runtime-pilot-v4.json
```

Run the independent comparison-publication audit before any strength claim.
Raw trajectories/checkpoints/logs remain local; commit compact protocols,
aggregate outcomes, receipts, hashes and independent audits. The application
Worker lifecycle may change separately; browser evidence must bind its actual
Worker/source hashes rather than inherit v3's browser status.

## Pre-execution clarification: fixed phase-entry comparator

Within each horizon and completed response-policy prefix, take the published
decision at phase entry as the fixed incumbent and score it completely first.
Maintain the best fully evaluated root under the existing complete ranking.
Publish it only when its score exceeds that fixed phase-entry score by the
existing 0.02 threshold. Do not reset the comparator after every publication,
and do not apply an additional 0.02 hurdle independently to each successive
candidate. This avoids cumulative threshold effects. When the entire root sweep
finishes, scores/ranking/selected move must match the prior complete-phase
algorithm **when both algorithms are supplied the same fallback**. Within that
same-fallback comparison, only the ability to retain a fully evaluated improvement
before a timeout changes. The new GNN fallback is an additional policy change,
so this is not equivalence with v3's original medium fallback. Verify the
conditional equivalence independently before freezing.

This v4 adds no new response policy, training stage or search budget. The
third-stage linear byproduct still fitted `basicTarget` and is not a distilled
hard-response model; it is excluded from this candidate.

## Inspected experiment: exact publication contract

The inspected `web/tools/experiments/MultiplayerAnytimeRollout.mjs` has SHA-256
`8528c840430fb34c4a2f92c3fec97bd86b5860cc26442ffa11ddcd25cfb5593f`.
Its contract is fixed here before the v4 run; live integration receives its own
hash and independent verification. The source remains experimental at the time
of this protocol addition.

For each horizon `h` and response prefix `1..k`:

1. Fix `entry` to the selected action published at phase entry, or the original
   fallback if no phase has published anything. This action stays the comparator
   throughout this one `(h, k)` phase, including after a better action is found.
2. Evaluate `entry` completely under every response in `1..k`, taking their mean
   score and mean margin. The action can then be republished with its current
   objective's values; this is rescoring, not a new improved action. An interrupted
   entry keeps the entire preceding publication unchanged.
3. Evaluate remaining legal roots in GNN-prior/base-score/deterministic-coordinate
   order. Add a response to the root's cache only after its continuation and leaf
   have finished and the deadline check passes. A root becomes comparable only
   after all `k` responses finish. The per-root response cache is discarded when
   moving to another horizon.
4. Rank all fully evaluated roots by descending mean score, margin, GNN prior,
   base score and then the existing deterministic coordinate/PASS order. Let the
   best ranked root be `best`. Publish `best` exactly when
   `best.score - entry.score >= 0.02`; otherwise publish `entry`. This specifies
   equality as accepted, matching the implementation's strict `< 0.02` retention
   test. Never subtract the last newly selected root's score instead of `entry`.
5. Inside this fixed objective, the published score is nondecreasing as more
   roots finish. After the threshold is reached, equally scored roots can still
   change the action through the existing tie-break order. This is not a claim
   that actual win probability increases, or that scores are monotone across
   horizons/response prefixes, which are different objectives.
6. If every root finishes, the complete ranking and phase metadata must match
   the old complete-sweep implementation exactly under the same supplied
   fallback. If time expires earlier,
   return only already complete rows sharing the latest comparable objective;
   an unfinished response/leaf never alters the publication.

Keep `completedRootComparisons`, `anytimePhases`, `acceptedPartialImprovements`
and `partialPhasePublished` distinct from `completedPhases`. An accepted partial
improvement means complete roots were compared in an incomplete enumeration; it
never means a partial leaf was used. A phase can contain several tie-break action
changes, so accepted changes are not necessarily strict score increases.

The current independent experimental check covers full-ranking and phase-anchor
equality under three thresholds and two response policies, within-phase published
score monotonicity, actual scoring deadlines, exceptions, and horizon/response
entry interruption. See `anytime-experiment-correctness-v1.json`. These checks
must be repeated against integrated live sources before freezing the tournament.
Measured large-board comparisons and legal moves alone do not satisfy the fixed
strength gate.

After the completed run, also audit the recorded publication metadata with:

```powershell
node web/tools/multiplayer-data-anytime-audit.mjs local_artifacts/multiplayer-20261022/runtime-pilot-v4 docs/verification/multiplayer-20261022/runtime-pilot-v4-anytime.json
```

This checks reported phase-entry binding, threshold, completion counts and the
actual returned action. It does not recompute every rollout leaf; the separate
canonical replay and integrated-source atomic-publication tests remain required.

## Pre-launch policy revision: learned fallback used directly

Before any v4 freeze or game, the candidate was expanded from an anytime-only
draft to use the already computed GNN legal-placement argmax as `fallbackMove`.
The learned point policy now supplies an actual returned action when there is
insufficient time to prove an improvement, instead of merely ordering roots.
Use the existing deterministic tie ordering and verify the selected action is
legal. If no legal placement exists, supply PASS. Do not use the uncalibrated
multiplayer value or PASS heads to choose this fallback.

Hard, the root base scoring policy, rollout response policies, leaf objective,
all-root eligibility and the 650 ms total target remain unchanged. GNN inference
is still included in that target. The new fallback changes phase-entry anchors
and can change even a fully completed Ultimate decision relative to v3. Thus
the complete-sweep equivalence tests apply only when the reference and new
algorithm receive the same supplied fallback. Independent runtime tests must
also verify exact GNN argmax selection, no-placement PASS, legal action execution
and preservation of the caller state. No new model training occurs in v4.

## Integrated-source identity before the run

The integrated candidate uses no new production module:

- `MultiplayerRuntime.js`: `f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914`.
- `MultiplayerRollout.js`: `5b949da8c06fe4791a07c06c68004c604b072291597931c000626b2979d5ee67`.
- `GameEngine.js`, runtime manifest and weight hashes are the exact values above.

`anytime-live-integration-v1.json` checks 48 scheduler configurations and 12
runtime fallback cases. The default scheduler matches the previous complete
scheduler when rebound to the same current engine. The enabled anytime scheduler
matches the independently inspected experiment under identical options and
fallback. GNN legal argmax, deterministic ties and no-placement PASS routing are
checked separately. Independent live isolation/deadline verification must also
pass before freeze and launch; this protocol does not substitute for that gate.

Production metadata distinguishes `fallbackKind`, `decisionSource` and
`selectedEvaluation`. A decision may equal the GNN fallback after being fully
evaluated; only `selectedEvaluation = fallback-only` means no scored publication
was available. Record pure GNN fallback, scored GNN retention and completed
comparison changes separately. The evaluation worker stores the whole
`lastSearch` object, so these fields survive into incremental game evidence.
