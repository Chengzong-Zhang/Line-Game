# Independent size-15 late-state data protocol v1

Prepared after the v4 development gate failed. This is a new data collection,
not a repeated v4 tournament, a promotion decision, or a strength result. Full
collection is **NOT LAUNCHED** until recovery checks and the parent's explicit
sampling/budget review are complete.

## Fixed schedule and behavior

Use `web/tools/configs/multiplayer-late-data-v1.json`: 3, 4, 5 and 6 players on
native size-15 boards (triangle for three, hexagon otherwise), territory-v2.
Each count has four train, one validation and one heldout trajectory: 24 seeds
total. Schedule replica first, then player count, so the first four trajectories
cover all counts without changing the fixed split. Seeds are
`2026102301 + 10000 * playerCount + replica`; every trajectory starts from a new
native initial board. No old state or game prefix becomes a starting position.

At every action, draw once from a saved 32-bit LCG: FastMedium 42.5%, trained GNN
placement argmax 42.5%, uniform legal placement 15%. The uniform component draws
one additional random value. Three-player size-15 FastMedium uses the current
v1 linear policy; 4–6 players use the current hex linear policy. Both use the
frozen `FastMultiplayerPolicy`, not a 650 ms search. The GNN uses the exact v4
learned placement head with deterministic prior/y/x ordering. Never use its
value or PASS head. With no legal placement, force PASS and record that reason.
The RNG draw is still consumed, making recovery exact. Other seats use the
same per-action mixture; no challenger/opponent labels are assigned.

Stop each trajectory at natural terminal or 256 committed actions. Capture the
state after exactly 32, 64, 96, 128, 160 and 192 actions and before the next
action. `ply` counts actual committed actions, including PASS; it does not mean
`turnCount`. A natural terminal has no next decision sample. Missing late states
are reported without inventing rewards, adding seeds, moving a trajectory to
another split, or extending the action cap. Maximum workload: 6,144 actions and
144 sample slots. These are at most 24 trajectory units, not 144 independent
games. No policy targets or terminal-reward training labels are produced here.

## Frozen behavior identity

Copy the 28-file `runtime-pilot-v4/frozen` snapshot and its validated index,
never the drifting live tree. Expected GameEngine:
`469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238`;
Runtime: `f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914`;
GNN weight: `34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a`.
This uses the failed candidate solely as a fixed exploration policy, not as an
accepted champion. Hash the config, generator, shared signature code, exclusion
index, preparation receipt and every frozen source/asset. Drift is fatal.

## Blind exclusion and whole-trajectory separation

Before collection build a frozen hash-only negative filter from all 110 old
training trajectories, all completed v1–v4 runtime evaluation games and the v3
hard screen, existing multiplayer latency/medium-stress/browser state fixtures,
the terminal-deadline action fixture, initial browser positions and derived
terminal-threat positions. Record every consumed file/hash and dimension-
disjoint evaluation count. Different-size evaluation games cannot match a
size-15 model input; their identities are still bound. Old data and evaluation
scores, targets, moves and rankings never choose behavior or labels.

`multiplayer-late-data-lib.mjs` defines shared signatures. `stateHash` covers
normalized complete serialized rule state, including history, skips, resigned
players, current player, turn and revision. `stateLegalHash` additionally binds
the sorted legal mask. `modelInputLegalHash` binds the actual 11 channels after
Float32 rounding, the actual adjacency/own/opponent relations and sorted legal
indices. `modelObservationHash` omits the legal mask deliberately: reject even
identical model observations with different histories/legal masks. This is a
conservative over-exclusion, not a claim that histories are irrelevant.

Reject samples whose state or conservative observation matches the external
filter or any previously accepted sample, including another split. Retain the
trajectory's original split; never reassign a state. Record every exclusion
reason and duplicate sample ID. Deduplication does not consume RNG or alter the
behavior action. Audit that train/validation/heldout accepted observations are
pairwise disjoint. Heldout states cannot calibrate, fit, choose a checkpoint or
select teacher/search parameters. Any four-state teacher calibration uses
designated 96+ train states and is separately recorded by the training task.

## Output contract

Local run root: `local_artifacts/multiplayer-20261023/late-data-v1`.
`episodes/<id>.json` is sealed and contains actions, sample slots, accepted
samples, final state, natural-terminal/truncation flags and no invented outcome.
The sample schema is `lifeline-multiplayer-late-state-v1` and includes
trajectory/seed/split, board/rules metadata, action count, actor, full serialized
state, canonical `validPositions`, complete legal indices/mask, 11 features,
relations, 16 candidate features, the four signatures, preceding prefix hash,
and the next behavior action with its policy/model/source identity. `policyTarget`
is null and `labelStatus` is `UNLABELED`. Teachers later create separate overlays
with explicit comparison masks; missing compared actions are never zero targets.

## Reliability and budget

Save every completed step atomically before advancing the checkpoint. Save the
full current state, RNG, prefix hash, accepted-state/observation index and
completed episode hashes. Recover a valid orphan step by verifying its prior
state/RNG/prefix and replaying its committed action, without rerunning inference.
Validate all prefix seals, final checkpoint state and completed episode hashes
on resume. Quarantine incomplete writes and refuse mismatched evidence.

Before launch test crashes after a step but before checkpoint, after checkpoint,
and after episode publication; compare clean/recovered episode bytes. Test
PAUSE/STOP, duplicate exclusion, damaged evidence/config rejection and actual
supervisor recovery. Keep fixtures and real collection in separate directories.
Use the existing independent supervisor, ten-minute segments, bounded failures
and incremental progress. Record the original absolute deadline independently;
the generic supervisor's `--resume` must not extend the effective budget.
The validated original-deadline guard writes STOP ten seconds early for the
existing three-second checkpoint grace. Resume must first restore that guard
with the recorded original deadline, never the supervisor's reset deadline.

The proposed cap is 60 minutes including pauses. Existing size-15 timings give
only a rough planning range; they are not measured throughput on these new
late trajectories. Obtain a bounded calibration and parent review before full
launch. Do not silently change seeds, sample positions, caps, sources or budget
after freezing. A budget stop preserves partial evidence and is not COMPLETE.

Raw state/action/checkpoint files remain local. Keep this protocol, config,
source hashes, compact recovery/coverage reports and independent replay audit
under version control. Data completion, teacher calibration, labels, fitting,
playing strength and browser speed remain separate claims.

## Recovery evidence and entry points

`late-data-recovery-v1.json` records actual frozen GNN/FastMedium fixture
behavior and nine reliability checks, including byte-identical output across
three publication boundaries and an actual supervisor restart after exit 86.
`late-data-recovery-replay-v1.json` independently replays the 16 fixture actions,
checks six full canonical legal sets and the actual model input, and confirms
that two validation samples duplicating train observations are rejected while
four unique samples remain. These are small recovery fixtures, not collection.

Preparation (no trajectories generated):

```powershell
node web/tools/multiplayer-late-data-prepare.mjs --config web/tools/configs/multiplayer-late-data-v1.json --run-root local_artifacts/multiplayer-20261023/late-data-v1
```

Only after the separate budget/launch review:

```powershell
node web/tools/multiplayer-late-data-launch.mjs --config web/tools/configs/multiplayer-late-data-v1.json --run-root local_artifacts/multiplayer-20261023/late-data-v1
```

The launcher persists `absolute-budget.json` before launching its detached
supervisor and original-deadline guard. PAUSE is a marker in this exact run root;
resume a paused/interrupted run through this same launcher with `--resume`.
It restores the guard before the worker and refuses a new budget or an elapsed
original deadline. STOP is terminal for this collection invocation and is never
silently removed. Raw supervisor `--resume` is not the supported entry point.

After COMPLETE, canonical replay and split/input audit:

```powershell
node web/tools/multiplayer-late-data-audit.mjs local_artifacts/multiplayer-20261023/late-data-v1 docs/verification/multiplayer-20261022/late-data-v1-audit.json
```
