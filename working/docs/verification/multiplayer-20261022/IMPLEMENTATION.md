# Multiplayer AI implementation — 2026-10-22

This local candidate adds independent Easy, Medium, Hard and Ultimate identities
for territory-v2 multiplayer games. Training, numerical validation, playing
strength, browser interaction and deployment are separate gates. See the
adjacent receipts for their current status; this document is not a promotion
or deployment receipt.

## Runtime

| Choice | Implementation | Board support |
| --- | --- | --- |
| Easy | A trained 16-feature linear placement policy distilled from minimax labels | 3–6 players, sizes 5–15 |
| Medium | Existing v4 three-player search on 5/7/9; existing lightweight policy otherwise, with equivalent faster candidate calculations | Three-player triangle; 4–6-player hexagon |
| Hard | Self-interested opponent rollouts, 12 then 24-ply continuation and canonical area; original Medium fallback | Native 3–6-player boards, sizes 5–15 |
| Ultimate | Trained topology GNN placement argmax and root ordering; complete-candidate canonical comparisons at 12, 24 then 36 plies | Three-player triangle; 4–6-player hexagon |

Two-player choices and historical three-player/hex-player saved identities remain
readable. Each new choice has a distinct `multiplayer-*-v1` identity in Worker
requests, local saves and replay actor metadata. The UI availability switch for
Ultimate is independent of whether its candidate can be evaluated by tools.

The search targets 650 ms per move, including GNN inference for Ultimate and
the original Medium fallback for Hard. Hard keeps the complete-root phase
contract: an incomplete phase is discarded, and its last completed decision
or original Medium move is retained. All legal placements and PASS remain
eligible; there is no shortlist cap. Continuations use selfish policies for
opponents and canonical discrete area at their leaves.

The v4 Ultimate candidate supplies the trained GNN's highest-prior legal
placement as its fallback, with deterministic y/x coordinate tie order. It
uses PASS only when no legal placement exists, and does not use the inherited
PASS/value heads to choose that fallback. It no longer runs Medium's policy
to obtain a fallback. The original Medium linear specification remains the
rollout continuation policy, and GNN priors order the complete root set.

Ultimate opts into complete-candidate publication in the same rollout module.
For each horizon and response-policy prefix, first fully score the action
selected on phase entry. Keep this entry anchor fixed. Each subsequent root
becomes eligible only after every response in the prefix and its canonical
leaf finishes. Publish the best completed root only if it improves the entry
anchor by at least 0.02; otherwise retain the anchor. Later improvements use
the same fixed entry, so a +0.04 candidate can replace an earlier +0.03 one.
The original score/margin/prior/base-score/coordinate ranking is preserved.
When the whole phase completes, selection is equivalent to the full-sweep
algorithm for the same fallback, priors and settings. At a deadline, a fully
scored improvement can survive an incomplete sweep; unfinished leaves and
mixed-horizon or mixed-response comparisons cannot publish. A new horizon or
response prefix must score its own entry anchor before replacing previous
results. Deeper horizons are attempted after completing preceding sweeps.

`fallbackKind` identifies GNN placement, no-legal-placement PASS or base policy;
`publicationMode`, `completedRootComparisons` and `anytimePhases` expose which
comparisons actually finished. `decisionSource=fallback` means the original
fallback action remains selected, even if it was subsequently scored. Pure
GNN-only fallback is identified by `selectedEvaluation=fallback-only`.
`gnnFallbackPoint` records the initial trained choice for action comparisons.
No GNN score is added to canonical territory value or interpreted as multiplayer
win probability. Fixed-rollout improvement is not a proof of true playing
strength, minimax-optimal play, or lossless pruning.

Full-action paranoid minimax with alpha-beta remains the frozen training
teacher and the Hard search for custom board shapes. It discards incomplete
depths and never treats its heuristic as the displayed score. Both searches
poll canonical scoring through an isolated coordinate index while retaining
the native scorer's exact pruning. A partial territory is never used as an
exact result.
An indivisible rule operation can still overrun a check, so this is not a
universal one-second bound across all hardware.
Multiplayer model loading has a separate 15-second watchdog and displays
"Loading AI". After the Worker loads and verifies the requested model, it sends
one identity-bound READY message. Only a matching current request, engine,
revision, player, rules and model can switch the UI to "AI thinking" and start
the 2-second decision watchdog. Duplicate or stale READY messages cannot reset
either deadline, and RESULT cannot bypass READY. Either timeout preserves the
saved game for explicit retry. Legacy strategies keep their previous protocol
and timeout. Multiplayer removes the old artificial 400 ms delay.

`worker-ready-v1.json` exercises the actual Worker module in native Node Workers
with real model assets and a deliberate 2.3-second loading delay; loading then
completes before the separate decision timer. The controlled app regression in
`worker-ready-ui-v1.json` covers invalid/stale/duplicate READY, both timeout
phases, cancellation, saved identities and retry. Browser receipts still measure
the entire interval from COMPUTE to RESULT and optionally report READY elapsed
time separately; network/loading time is never omitted from end-to-end latency.
The current v4 summarizer requires a valid READY time for every measured row,
checks full versus partial comparison metadata separately, and retains the
strict 112-request or separate 24-fresh-Worker coverage and total one-second gate.

Candidate enumeration uses necessary rule conditions, followed by the real
GameEngine legality check, including Superko history. Shared connected-component
work preserves the previous policy's reach and feature values. Search runs in
an isolated engine; terminal scores use canonical discrete area. Nonterminal
utility is a heuristic, not a learned win probability. Native rollout leaves
include canonical area; the separate minimax teacher uses fast topology terms.

Revision 5 reuses the native legality probe's real post-move board to compute
the exact same 16 policy features. Source nodes and hash order are enumerated
once per unchanged position, and redundant branch snapshots/full `playMove`
bookkeeping are avoided. The helper is exported from `MultiplayerSearch.js`
and shared by linear policies and rollout continuations; Runtime and GameEngine
are unchanged. It checks the full native Superko hash, emits only after the
native legal result, restores the private hash descriptor on every exit, and
fails closed if the native probe contract changes. No candidate, depth,
scoring rule, ordering or time budget is reduced.

## Training contract

The first dataset contains 110 trajectories: 2–6 players × every size 5–15 ×
train/validation. Behavior mixes minimax, the existing lightweight policy and
exploration. It contains 3,323 placement samples; 17 games ended naturally and
93 reached the 32-action generation limit. Truncated games provide policy
imitation targets only. They do not provide invented terminal rewards.

The initial frozen teacher is the placement-only minimax revision. The current runtime
also considers voluntary pass; all three training stages supervise distributions
conditioned on legal placements and do not train a pass policy.
The whole trajectory is the split unit; starting positions can still occur in
both splits. Reduced validation cross entropy is not a win-rate claim.

GNN weights are initialized from the selected transferable two-player parent.
An additional common-opponent screen and finalist round robin covers all 17
two-player models (108 completed games). SAC leads that development comparison
and supplies an additional two-player policy teacher in a separate continuation;
the GNN architecture and initial weights remain explicitly recorded. This is
not a claim that SAC dominates every size or inference budget.

The second-stage overlay preserves every original state, legal mask, action,
basic-policy target and whole-trajectory split. Its 592 two-player targets mix
65% minimax with 35% of the selected SAC model's legal-placement probabilities;
the 88 multiplayer trajectory files remain byte-identical at that stage.

The third stage selects the midpoint and final existing sample from each of
those 88 multiplayer trajectories: 176 unique serialized states, with no arena
or performance-fixture positions added. A frozen 24-ply selfish-policy teacher
uses canonical area and compares all legal roots plus PASS within a 650 ms
budget. Only complete root comparisons supply rollout-value softmax labels.
There are 28 complete labels and 148 explicitly recorded Medium fallbacks;
most large boards fall in the latter group. One teacher first choice is PASS;
its probability is discarded and the remaining placement probabilities are
renormalized, with the discarded mass recorded. The original 3,323 samples,
including all SAC labels, are retained. Each new label appears eight times as
an explicit loss weight: 1,408 additional entries, not independent new states.
Training and validation inherit the original whole-trajectory split; the
original 177 serialized states shared across splits are not erased by this
overlay.

| Stage | Executed updates | Selected updates | Initialization |
| --- | ---: | ---: | --- |
| Minimax distillation | 300 | 300 | Verified transferable two-player topology GNN |
| SAC-assisted refinement | 100 | 100 | Verified first-stage GNN weights |
| Rollout/Medium refinement | 100 | 75 | Verified second-stage GNN weights |

The later stages reset optimizers and RNG when starting the new experiment;
resuming that same experiment restores their exact checkpointed state. Total
executed updates are 500; the final selected ancestry is 475. Final assembly
takes the simple policy unchanged from stage one and the GNN from stage three,
excluding both refinement stages' linear-policy byproducts. The independent
chain audit is `assembly-independent-v3.json`; final local candidate weights
are `34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a`.

On the third stage's fixed mixed validation targets, policy cross entropy is
2.155418821 before training and 2.137471967 at the selected checkpoint. Measured
separately on the 88 new unique validation states without repetition weights,
it is 2.641220786 versus 2.592635350. The 17 complete-rollout validation labels
and 71 fallback labels are reported separately in `rollout-unique-label-fit-v1.json`.
Final Python/JS parity covers 88 real states across 3–6 players and every size
5–15, with maximum probability error 1.722452677e-7 and actual legal masks
verified. These are fitting and numerical checks, not the playing-strength gate.
See `training-rollout-notes.md` for source-bound receipts and limitations.

All opponents are pooled into opponent channels and logical edges; their
individual identities are not represented. The inherited value/pass head
parameters are frozen, but backbone updates can change their outputs. Runtime
uses placement priors only and does not interpret the inherited value as a
multiplayer win probability.

Training saves model, both optimizers and Python/CPU/CUDA RNG state atomically.
Data and match evaluation save validated progress incrementally. Detached
supervision checks source/config identity, prevents duplicate workers, limits
restarts, refuses corrupted evidence and supports per-run PAUSE/STOP files.
Recovery tests must pass before the corresponding long run is launched. Raw
trajectories, checkpoints and logs stay under local_artifacts; compact receipts
and reproducible tools/configuration are retained with the source.

## Verification entry points

From the repository root:

```powershell
node web/web前端/tests/verify-multiplayer-search.mjs
node web/web前端/tests/verify-multiplayer-independent-audit.mjs
node web/web前端/tests/verify-multiplayer-ui-session.mjs
node web/web前端/tests/benchmark-multiplayer-latency.mjs <new-report-name.json>
node web/tools/multiplayer-browser-server.mjs
```

The final command serves the local UI and real Worker test page at
`http://127.0.0.1:8782/tests/multiplayer-browser.html`. The browser receipt binds
source and model hashes and checks request identity, legal actions, unchanged
input and end-to-end elapsed time. Existing receipts are retained when a new
revision is tested.

The application source shares a dirty checkout with other work. Unrelated
engine, rendering, undo and online changes are preserved. No push or production
deployment is part of this local implementation.

## Candidate revisions and limits

The first 32-game runtime pilot failed its predeclared development gate. Its
new nonterminal minimax heuristic was not strong enough; fitting that teacher
did not establish playing strength. The second pilot used canonical rollout
leaves: Ultimate scored 4/8 shares against Medium and 2.5/8 against Hard, but
the 12-ply Hard scored only 1.5/8 against Medium. Its original gate passed,
yet this does not support a complete four-tier strength gradient. Revision 3
therefore extends Hard and tightens the gate to require Hard to exceed the
mean 1/N baseline as well. All older failure and pilot receipts are retained.

Revision 3 failed its tightened development gate. Revision 4 is a new algorithm
hypothesis: trained GNN fallback plus complete-candidate publication. Its
integration receipt checks 48 scheduler configurations against the exact frozen
old scheduler and reviewed isolated experiment, plus 12 runtime fallback cases
covering real trained priors, synthetic empty legal masks and injected exact
ties. Independent default and opt-in checks cover scorer/policy exceptions,
native deadline polling, caller cache isolation and subsequent clean recovery.
These are correctness checks; the new candidate requires a fresh strength gate
and does not authorize enabling Ultimate by itself.

Revision 4 subsequently failed the strengthened 32-game gate; Ultimate remains
disabled. Revision 5 is an exact candidate-generation optimization, with new
source identities and no inherited playing-strength pass. Its frozen-v4
oracle checks 23 positions, 4,464 feature scalars, real attacks, Superko,
default/anytime complete rollout outputs and exception recovery. Seven related
regression groups also pass; `probe-v5-verification-summary-v1.json` binds the
receipts and preserves two obsolete terminal-test loading/routing failures.
The complex terminal assertion suite now calls its intended minimax algorithm
directly; rollout terminal/deadline behavior is covered by the independent
rollout and anytime checks.

Before integration, the isolated implementation cut complete large-board
linear-policy median work by factors 1.09/1.25/1.66/1.78 for 3/4/5/6 players,
and complete same-depth small-board Hard work by 1.01/1.40/1.33/1.31. The small
three-player differences are within plausible noise. On actual 650 ms large
runtime requests, completed leaves and comparisons did not increase; four–six
players still could not complete the first 12-ply anchor. This demonstrates
exact enumeration efficiency, not a new strength result or browser deadline
guarantee. See `probe-candidates-experiment-v1.md` for the bounded methodology.

Before integration, a bounded eight-state size-15 experiment found useful
partial comparisons only in its three-player cases. Four- to six-player
states often could not finish even the first 12-ply anchor, so partial
publication alone did not solve their cost. The v4 GNN fallback gives those
timeouts a trained action instead of inheriting Medium's move; its actual
strength is a separate experimental question. Both complete sweeps and GNN
fallbacks must be counted explicitly rather than inferring strength from a
short response time.

The second browser revision passed 112 real Worker requests, maximum 838.8 ms.
Only 3/28 Hard and 4/28 Ultimate requests completed a full rollout phase;
large complex states often returned Medium's original move. This verifies
responsiveness and state safety, not distinct strength on every board. Its
terminal-threat fixtures did not reach a terminal scoring leaf in a completed
rollout, so terminal scorer cleanup is supported separately by deterministic
deadline/exception tests. No universal one-second or all-board strength claim
is made by these receipts. See RESULTS.md for the latest candidate status.
