# Conditional v2 candidate export and numerical audit

Status: `STATIC_IMPLEMENTED_NOT_RUN`. No real conditional v2 fit or full-model
numerical PASS is claimed. The CPU/CUDA recovery receipts cover only the small
synthetic model and are unchanged by this separate verifier.

The new entry `web/tools/verify-multiplayer-conditional-numerics-v2.py` reads a
completed real v2 checkpoint and its saved selected candidate. It reuses
`neural_posttraining_core.py` for model construction, tensor layout, Float32
loading/export, and the existing independent
`web/web前端/tests/verify-multiplayer-model-parity.mjs` for actual JavaScript
inference and native state/legality checks. It does not add another training or
export implementation and does not change the frozen v2 worker/recovery source.

The verifier checks the exact dataset audit and all training inputs, completed
candidate hashes, parent identity, finite tensors, changed backbone/policy
parameters, and bit-identical unsupervised head parameters. It reexports the
loaded Float32 model and requires exact original bytes. Saved conditional and
full-replay validation metrics are recomputed separately. For each validation
source/player/size bucket it selects the first and last source-bound samples,
requires sizes 5–15 for players 3–6 and late size-15 coverage, and reopens only
those already audited source train/validation files. Heldout bodies stay closed.

With `--device cuda`, the same candidate is compared on CPU and CUDA before the
existing Node verifier checks CPU predictions against the JavaScript model.
Tolerance limits reuse the existing numerical interface: logits/value below
1e-4 and probabilities below 1e-5. The JavaScript verifier also checks observation
and linear feature encoding, native legal moves, and complete caller-state
preservation. Node execution does not establish browser Worker or device timing.
Frozen head parameters do not imply unchanged value/PASS predictions after the
backbone changes.

All output goes to a fresh candidate directory; production asset paths are
rejected. The exported model retains its candidate ID, `strength_verified=false`
and `production_promoted=false`. The numerical receipt is
`PASS_CONDITIONAL_TRAINING_V2_NUMERICS`, deliberately distinct from the legacy
parent-provider acceptance status. The saved training selection is used unless
an explicit already-persisted candidate step is requested. No heldout selection,
strength qualification or promotion occurs here.

Prepared invocation, after actual qualified-data fitting completes and the
parent grants a numerical verification resource window:

```powershell
& C:/Users/zcz/anaconda3/envs/rl310/python.exe -B web/tools/verify-multiplayer-conditional-numerics-v2.py --run-root <completed-v2-run> --data-root <independently-audited-real-assembly> --assembly-audit <real-assembly-audit> --cost-exclusions <frozen-cost-exclusions> --parent-output <accepted-parent-output> --parent-verification <accepted-parent-numerical-report> --output-dir <fresh-local-candidate-package> --device cuda --wall-seconds 180
```

The 180-second internal budget is cooperative: a Torch operation or file read
cannot be interrupted by the Python budget checks. Actual execution therefore
requires an external process timeout (proposed 210 seconds, subject to the resource
window). These limits are not measured full-model runtime estimates. No new long
training/evaluation job is started by this entry.
Launch/pause/resume/absolute-budget testing for the separate conditional launcher
and actual browser acceptance remain outstanding.
