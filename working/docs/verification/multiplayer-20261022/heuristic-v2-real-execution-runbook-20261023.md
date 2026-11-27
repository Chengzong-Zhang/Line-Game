# V2 real assembly and cost gates

## Current execution scope: 300-second segments, interval 25

The sections below retain the initial execution proposal and its historical
60/5 limits. They are not the current commands or accepted scope. The producer,
assembly and independent assembly audit have completed; do not rerun them.
The real loader attempts through r4 remain incomplete or failed. The current
next attempt has a new 240-second external limit and a fresh output path. Never
read its changing partial receipt while it runs on Windows.

The new proposal is `multiplayer-heuristic-training-v2-scope300.draft.json`:
CUDA, one thread, batch 2, validation batch 4, 400 updates, validation/export
every 25 updates, 300-second worker segments, 40-second validation reserve.
Per-update optimizer/model/RNG/sampler persistence is unchanged. The total fit
budget is at most 7200 seconds and remains unfrozen until actual costs pass.

`verify-multiplayer-heuristic-scope-v2.py` must first produce a completed,
source-bound proof for the actual 300/25 entry using its 52-update fixture.
The old core proof remains an anchor for its original 60/5 numerical, device
and source scope. `require_proof_bundle` validates the new actual entry scope
separately; the old proof alone cannot admit 300/25.

After loader and new scope recovery pass, run fresh cold-baseline and
candidate-validation cost processes with inner 240-second and outer 270-second
limits. Candidate calibration performs 25 updates plus complete parent and
candidate validation. It measures the core's input stat/control, complete
checkpoint serialization and atomic persistence, progress, and state retention
on every update. Its local cost-only checkpoints are not formal training or
promotable models. Both complete validation and all four segment cost checks
must pass. Final content rehash uses fresh reads and is reported separately.

Then use the zero-update supervised cold probe: 300-second worker,
330-second supervisor, independent 360-second monitor. Its complete host
segment, original deadline, zero updates, no restart and process termination
must pass. Only then freeze a real fitting configuration and launch the
transactional trainer. A launcher acknowledgment is not completed training.
All old attempts and limits remain intact; consult `WORKING_STATUS.md` for
current execution receipts rather than treating this runbook as a PASS.

Prepared statically while the label producer owns the resource window. These
commands have not been run on a completed real v2 union. Start only after its
owner hands off complete producer evidence and confirms all workers have exited.
Use new output paths for a new attempt; preserve partial/failed evidence.

The source remains candidate-only throughout. This sequence does not launch
formal fitting, alter a frozen protocol, or enable Ultimate.

## Assembly, independent audit and loader

From the repository root in PowerShell, define paths after receiving the exact
producer manifest and verification references. The first two values below are
the producer's expected final filenames; verify the handoff before execution.

```powershell
$hv2Python = 'C:/Users/zcz/anaconda3/envs/rl310/python.exe'
$hv2Labels = 'local_artifacts/multiplayer-20261023/heuristic-distillation-unqualified-v2/union-manifest.json'
$hv2Proof = 'local_artifacts/multiplayer-20261023/heuristic-distillation-unqualified-v2/verification.json'
$hv2Work = 'local_artifacts/multiplayer-20261023/heuristic-real-assembly-v2-r1'
$hv2Evidence = 'docs/verification/multiplayer-20261022'
$hv2Audit = "$hv2Work/assembly-audit.json"
$hv2Exclusions = "$hv2Evidence/teacher-cost-exclusions-v1.json"
node web/tools/prepare-multiplayer-heuristic-assembly-config-v2.mjs --label-manifest $hv2Labels --label-verification $hv2Proof --output "$hv2Work/config.json"
node web/tools/assemble-multiplayer-heuristic-v2.mjs "$hv2Work/config.json" "$hv2Work/assembled"
node web/tools/verify-multiplayer-heuristic-assembly-v2.mjs "$hv2Work/assembled" $hv2Audit
& $hv2Python -B web/tools/verify-multiplayer-heuristic-real-loader-v2.py --data-root "$hv2Work/assembled" --assembly-audit $hv2Audit --cost-exclusions $hv2Exclusions --output "$hv2Evidence/heuristic-real-loader-v2-r1.json"
```

Execute each command only after the prior command exits 0 and its exact expected
status is checked. Assembly and audit independently enforce the fixed 109-state
union, original byte inheritance, failure provenance, exclusions, nonempty
train/validation player/phase buckets, exact labels and heldout isolation. The
real loader must return `PASS_REAL_UNQUALIFIED_HEURISTIC_LOADER_V2`. Preserve
the full local assembly audit; compact counts and file hashes may be recorded
under version control without duplicating the raw episode tree.

## Two fresh process costs

Each wrapper starts a separate Python process and kills/reaps it at 90 seconds.
The inner cooperative limit is 75 seconds. These are measurements, not saved
training: the first makes zero updates; the second makes five ephemeral updates.
No model or optimizer is exported. The exact full mixed-size validation is used.

```powershell
& $hv2Python -B web/tools/run-multiplayer-heuristic-real-cost-v2.py --outer-output "$hv2Evidence/heuristic-real-cold-cost-v2-r1-outer.json" -- --phase cold-baseline --data-root "$hv2Work/assembled" --assembly-audit $hv2Audit --cost-exclusions $hv2Exclusions --output "$hv2Evidence/heuristic-real-cold-cost-v2-r1.json"
& $hv2Python -B web/tools/run-multiplayer-heuristic-real-cost-v2.py --outer-output "$hv2Evidence/heuristic-real-candidate-cost-v2-r1-outer.json" -- --phase candidate-validation --data-root "$hv2Work/assembled" --assembly-audit $hv2Audit --cost-exclusions $hv2Exclusions --output "$hv2Evidence/heuristic-real-candidate-cost-v2-r1.json"
```

The measured proposal remains CUDA, one thread, batch 2, validation batch 4,
interval 5 and validation reserve 40 seconds. Both process reports must return
`PASS_REAL_LOADER_AND_VALIDATION_COST_V2` and both outer reports must record
exit 0 without timeout. All four gates must pass:

- Model/optimizer ready elapsed + 40 seconds < 57 seconds.
- Validation-start elapsed + 40 seconds < 57 seconds.
- Complete actual validation < 40 seconds.
- Fresh process through complete validation < 57 seconds.

No fitting budget is inferred solely from the old repeated-631-node proxy. If
these gates fail, preserve the receipts and bring actual phase costs back to
the owner before changing the proposal or recovery scope.

## One complete supervised cold segment

The new short probe uses the existing, source-bound shared supervisor. It hashes
the real inputs at worker-host startup and on every poll, just as the current
training supervisor does. It runs the same complete cold validation under a
single 60-second worker segment and a separate detached 90-second absolute
monitor. No retries or resumption may convert partial cold timing into a pass.
The reused inner cost report starts its timer when the cost module is loaded,
after the wrapper's protocol and stdlib-loader work. Its original process-cost
wording is not a full-process claim in this wrapper; the outer report explicitly
records that narrower scope and uses the complete supervisor interval as the
authoritative measurement. A duplicate launch is rejected without writing a
control marker into or cancelling the original run.

```powershell
$hv2ColdRun = 'local_artifacts/multiplayer-20261023/heuristic-supervised-cold-v2-r1'
node web/tools/multiplayer-heuristic-supervised-cold-v2.mjs --mode prepare --run-root $hv2ColdRun --cold-cost "$hv2Evidence/heuristic-real-cold-cost-v2-r1.json" --candidate-cost "$hv2Evidence/heuristic-real-candidate-cost-v2-r1.json"
node web/tools/multiplayer-heuristic-supervised-cold-v2.mjs --mode launch --run-root $hv2ColdRun
```

The launch only acknowledges an independent monitor. Acceptance requires its
saved `cold-verification.json` status `PASS_SUPERVISED_ZERO_UPDATE_COLD_V2`, one
supervisor attempt, no cancellation, exit 0, all real validation batches, zero
updates and no model export. The complete `WORKER_START` to `WORKER_EXIT`
interval, including host preparation and supervisor finalization, must be under
60 seconds; the whole monitor and post-check must fit its original 90 seconds.
`STOP` or `PAUSE` can cancel this probe, but it cannot resume. A failed probe
is preserved and does not authorize fitting.

This is the first use of the new cold wrapper and monitor. Their syntax,
launch behavior and real results still require execution in the assigned
resource window. Accepted entry/recovery evidence does not automatically cover
this new measurement route. No shared numerical core or supervisor source has
been changed to make the measurement easier.

## Fitting decision and later validation

After all above checks, report actual sample/batch counts, loader/import/model
costs, update median/max, full validation cost, complete supervised segment
time, and a conservative candidate total budget. The draft proposes 400
updates and interval 5, yielding 80 candidate validations; the final budget
and proof hashes must be frozen in a new runnable config only after the parent
agent's decision. The existing accepted `prepare-multiplayer-heuristic-v2.py`
and `multiplayer-heuristic-training-launch-v2.mjs` then provide the actual
transactional, resumable, independently supervised fit. They remain unchanged.

The prepared `verify-multiplayer-heuristic-numerics-v2.py` checks the completed
candidate, exact source/evidence bindings, selected update count, actual backbone
and policy changes, frozen head parameters, Float32 round trip, real validation
metrics and native Node parity. It requires a fresh output directory and external
timeout. Numerical agreement is separate from qualified teacher outcomes,
playing-strength comparisons, browser acceptance and Ultimate promotion.

## Execution continuation after unique-input IO repair

The real producer union, assembly, and independent assembly audit completed in
`heuristic-real-assembly-v2-r1`; do not rerun their mutating commands into the
existing paths. The original real loader r1 was interrupted without acceptance.
Its interruption and the subsequent bounded IO diagnostic remain separate
evidence. The execution adapter now merges overlapping immutable references
before IO while preserving byte hashing and heldout physical-identity checks.

The first narrow IO fixture failed because its phase-report helper was shadowed
by an existing loop variable; `heuristic-loader-unique-io-v2-r1-failure.json`
preserves that failure. The helper was renamed to `emit_phase`. The fixture r2
and phase-tracked real loader r2 require fresh output paths. The latter has an
independent 90-second kill/reap limit and retains its partial phase receipt on
timeout. Neither invocation authorizes fitting.

The loader source changed, so `heuristic-entry-v2-cuda-r1.json` is historical.
After real loader acceptance, rerun the narrow source-bound entry verifier into
`heuristic-entry-v2-cuda-r2.json`, reusing the unchanged CUDA core proof. Every
new cost invocation must explicitly include
`--entry-verification docs/verification/multiplayer-20261022/heuristic-entry-v2-cuda-r2.json`;
the cost tool's default r1 reference must not be used for the new loader.

## Current execution scope: 300 seconds / 25 updates (supersedes earlier commands)

The earlier 60-second/5-update proposal and its 75/90-second cost commands are
historical. Do not run them for the current dataset. The accepted real loader is
`heuristic-real-loader-v2-r5.json` (3,431 samples, 129 episodes); its complete
loader elapsed time was 124.313 seconds. The new scope is CUDA, one thread,
batch 2, validation batch 4, candidate interval 25, worker segment 300 seconds,
and validation reserve 40 seconds. Durable state remains committed every update.

`heuristic-scope-v2-cuda-r1.json` passed 12 actual scope/recovery checks in
151.266 seconds internally, including interruption at the first validation
batch and a committed-step kill/recovery. Its SHA256 is
`75ba8b7b39e988f21cd53980184c3364ad7a44d2e4ba9b9c039db16f66d8b8bf`.
The old core proof is only the unchanged numerical/device/source anchor;
the new entry proof authorizes the actual 300/25 scope separately.

Both complete real cost processes passed their four segment/reserve gates:
`heuristic-real-cold-cost-scope300-v2-r1.json` took 99.719 seconds, while
`heuristic-real-candidate-cost-scope300-v2-r1.json` took 137.516 seconds.
The latter includes a parent baseline, 25 updates with real per-update control
and durable persistence, and all 1,392 candidate validation samples. Median
total step cost was 0.984 seconds, maximum 1.468 seconds; numerical-only update
cost must not be used as throughput. The summary is
`heuristic-scope300-execution-cost-summary-v1.json`. No formal fitting has
started, and these calibration checkpoints cannot resume formal training.

The typed launch/dispatch chain then passed
`heuristic-launch-scope-v2-cuda-r1.json` (14 checks, 52 synthetic updates).
Current supervised cold commands, in a fresh run directory only, are:

```powershell
node web/tools/multiplayer-heuristic-supervised-cold-v2.mjs --mode prepare --run-root local_artifacts/multiplayer-20261023/heuristic-supervised-cold-scope300-v2-r1 --cold-cost docs/verification/multiplayer-20261022/heuristic-real-cold-cost-scope300-v2-r1.json --candidate-cost docs/verification/multiplayer-20261022/heuristic-real-candidate-cost-scope300-v2-r1.json
node web/tools/multiplayer-heuristic-supervised-cold-v2.mjs --mode launch --run-root local_artifacts/multiplayer-20261023/heuristic-supervised-cold-scope300-v2-r1
```

This run was prepared and launched once. Do not relaunch it or reuse its path.
Acceptance requires the saved final `cold-verification.json` to pass, a single
worker attempt, exit 0 and no surviving worker, complete zero-update validation,
the whole worker interval below 300 seconds, and the detached monitor plus final
checks within its original 360-second deadline (supervisor total 330 seconds).
The launch acknowledgement by itself is not acceptance. All source bytes bound
by its protocol remain frozen during the probe.

After that result, freeze the proposed 400-update config with exact proof/input
hashes and an explicitly approved original absolute budget at most 7,200 seconds.
The current scope300 draft still has null budget/proof fields and is not runnable.
Teacher qualification, numerical export, playing strength and production
promotion remain separate gates; the four candidate-only flags remain unchanged.

### Accepted supervised cold result

The one prepared cold run finished with
`PASS_SUPERVISED_ZERO_UPDATE_COLD_V2`. The exact compact copied receipt is
`heuristic-supervised-cold-scope300-v2-r1.json`, SHA256
`7f57f9194112a93b91a990489fb267874942136f653c4db8e1863e20aaecec83`.
The whole worker interval was 119.088 seconds: host preparation 3.773 seconds,
Python process 113.925 seconds, and supervisor finalization 1.390 seconds.
The detached monitor plus verification took 134.425 seconds against the original
360-second deadline. All 1,392 validation samples / 348 batches completed;
full validation took 16.813 seconds. There was one attempt, no abnormal exit,
exit code zero, and the final supervisor worker PID was null. A subsequent
Windows process inventory found no Node/Python process matching this run root.
No fitting updates, checkpoint, candidate export or model promotion occurred.

The real execution gates now support freezing the proposed 400-update fit,
subject to the coordinating agent's explicit config/budget decision. This
receipt does not change the draft or begin fitting by itself.

### Actual fit authorized and launched

The coordinating agent froze `web/tools/configs/multiplayer-heuristic-training-v2-scope300.json`
(SHA256 `5573359073b6da62012ee4404c410cf063d90ccf6e2825f7297520eb19dad09d`)
and the original 7,200-second budget in
`heuristic-training-scope300-budget-decision-v1.md`. A fresh real run was prepared
at `local_artifacts/multiplayer-20261023/heuristic-training-scope300-v2-r1`.
Preparation passed the real data/parent/proof identity gates. Its frozen protocol
SHA256 is `45a64398b8c0db983a627b87121ff8f46d7108c4e4ec5e2fbfe9ed4982a3aa3f`.

The typed launcher exited zero with
`UNQUALIFIED_HEURISTIC_V2_SUPERVISED_WITH_ACTUAL_PROCESS_ACKNOWLEDGEMENT`.
The original budget started at epoch milliseconds `1792720783709` and ends at
`1792727983709`; resume cannot extend it. Training identity is
`d17dbeae3ef0d59aa4348052761572efc9590e8d811c78b791dbb9f7be91cf6e`.
This acknowledgement is launch evidence, not fitting completion or numerical
acceptance. Normal worker segments resume committed states under the unchanged
shared supervisor. `PAUSE` and `STOP` markers inside this exact run root remain
available through the existing typed launch/guard controls.

After actual completion, first run the small stdlib-only numerical rehash-helper
fixture once, then use `run-multiplayer-heuristic-numerics-v2.py` for the real
candidate. The numerical child has a 300-second cooperative budget and a
330-second independent process deadline; cleanup may use at most 10 extra
seconds, so reserve a 350-second resource window. Every numerical phase is
appended durably to a fresh sibling JSONL. The initial and final bound-input
hash passes independently reread complete contents using eight threads and
1 MiB chunks without a cross-pass cache. No numerical operation, candidate
selection, Float32 comparison or Node parity tolerance changed. The pre-change
numerical verifier remains in
`web/tools/experiments/verify-multiplayer-heuristic-numerics-v2_before_parallel_rehash.py`.

### Completion evidence

The real run and numerical export have now completed; see
`heuristic-v2-fit-result-20261023.md` and
`heuristic-training-scope300-v2-r1-summary.json`. Do not rerun any completed
producer, assembly, cost, recovery, training or numerical invocation into its
existing path. The selected package is the saved validation winner at update
325, not the final update-400 state. All candidate-only boundaries remain in
force. The fit had two hard-kill recoveries at committed updates 296 and 400;
the result report includes those events and the simultaneous improvement on
new conditional validation and regression on old full-legal validation.
