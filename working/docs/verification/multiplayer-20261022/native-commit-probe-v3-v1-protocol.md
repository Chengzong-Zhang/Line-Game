# Native V3 move precheck: one bounded potential screen

**PREPARED / NOT RUN.** Execute only after root explicitly grants the window.
This is a small engineering-potential screen, not performance acceptance or a
product change. The only new executable is
`web/tools/experiments/diagnose-native-commit-probe-v3-v1.mjs`.

The current AI-result path in `OnlineApp.js:3249` calls `_evaluateMove` before
`controller._applyMove`; `GameController.js:675` then calls native `playMove`.
The probe and commit each call `_addNode`. For multiplayer,
`GameController.js:119–123` enables deferred territory updates, while native
`playMove` still performs automatic skips and returns the full snapshot,
including its legal-move enumeration. Neither measured side disables that work.

Use only the already generated V3 size-15/turn-128 snapshots for 4/5/6 players
from `metrics-loop-v3-fixtures-v2-r1.json`. Do not generate trajectories or
search for new moves. Fix the old full-candidate-list first items from the
frozen `policy-enumeration-current-v1-r1.json` raw evidence: `[16,0]`, `[25,14]`,
`[22,8]`, respectively. These are frozen enumeration first legal actions, not model-best
actions or moves selected using timing. The native V3 replay receipt binds
their complete physical/history states to the original V2 inputs. Native
legality is checked again on a separate untimed engine before each fixture.

Each fixture gets exactly three pairs. A is `_evaluateMove` then native
`playMove`; B is `_captureReplayState` then native `playMove`. B removes the
preliminary trial but retains native commit; no intermediate trial state is
reused. Capture cost remains in B's total even though this success-path test
does not need to roll back. Orders are AB/BA/AB for 4 and 6 players, BA/AB/BA
for 5. Use independent freshly restored native engines for every side/pair,
without warmups, search adapters, geometry overrides or batch mode. Construction
and assertions stay outside timing. Record the prerequisite and complete
commit intervals and their sum without nested high-frequency instrumentation.
Compare complete returned snapshots, rule state, histories, revisions,
territory caches, snapshot legal cache and mode flags after each paired action.
Pure derived geometry/hash/scratch caches need not be byte-identical. Every
timed engine is newly constructed and asserts `_snapshotLegalCache` is absent;
do not call `getSnapshot` before measurement or reuse post-commit engines.

Serialized fixtures omit historical territory polygons. Before a fixture's
timed pairs, compute its real root cache using native `_updateTerritories` and
capture that full root state. Restore this same complete cache into every fresh
A/B engine. Record root scoring/setup times, per-player areas/polygon vertex
counts and root state SHA. Thus capture includes the actual root polygons.
This setup remains inside the 20-second total limit: if native scoring takes
too long, terminate and preserve an incomplete preparation result; never use
placeholder caches or extend the limit. Full native terminal scoring after the
move also remains included. A's probe can naturally warm native internal caches
used by its commit; retain independent instances and all pairs, and disclose
that effect rather than equating the paired difference with pure probe cost.

Freeze native `GameEngine.js`, `AIStateProtocol.js`, the Controller/OnlineApp
source defining these semantics, both input receipts and every used raw input
by SHA-256. The harness and this protocol are hashed before and after. Import
only the native engine and state protocol; do not bind or import unrelated
AIEngine/search/training modules. Reject source or input drift. A single worker
keeps the native call killable; this is a Node proxy for main-thread code, not
a browser main-thread or end-to-end latency measurement.

Internal limit: **20 seconds**, including input checks and report finalization;
worker termination starts 1.5 seconds before that boundary. External limit:
**25 seconds**. Persist all nine pair observations incrementally to a fresh
local journal. Fixed scope is 18 commits, nine probes, nine captures, plus three
untimed legality probes, plus three real root territory computations. Existing
full enumeration observations put a single large-state enumeration near
45–100 ms, so the measured commit portion plausibly takes a few seconds; root
territory scoring, successor enumeration and terminal work remain uncertain.
The 20-second cap takes precedence over finishing the diagnostic. Timeout is an
incomplete failed attempt, never a reason to extend the budget or omit a state.

**Predeclared investment screen:** median of the nine paired
`baselineTotal - candidateTotal` values must be **at least 5 ms**, and each
player count's three-pair median must be **at least zero**. Report each probe,
capture and native commit time; include probe/complete-submit percentages and
the prerequisite-only difference as descriptive quantities. Those percentages
do not replace the paired screen. If the gate fails, this fixed sample does not
justify implementing the direction; it does not exclude benefits on every
attack move. Do not repeat the same code to select a faster result. Passing only permits
reviewing a product implementation plan. It does not authorize removing the
product precheck or prove a generally faster or stronger AI.

Invalid moves, Superko rejection, exception atomicity/rollback, stale Worker
results, real Controller/rendering and UI integration remain untested. They
would require separate implementation review if the screen passes.

Future command, with fresh paths and the independent 25-second outer guard:

```text
node web/tools/experiments/diagnose-native-commit-probe-v3-v1.mjs docs/verification/multiplayer-20261022/native-commit-probe-v3-v1-r1.json local_artifacts/multiplayer-20261023/native-commit-probe-v3-v1-r1.jsonl
```
