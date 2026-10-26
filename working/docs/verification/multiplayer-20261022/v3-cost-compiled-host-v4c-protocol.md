# V4c: explicit module filename and constructed-options observation

Scope: a separately frozen, bounded revision of the synthetic compiled-host
mechanism. This is not a rerun or resume of closed V4b r1. The only behavioral
repair is the compiler option associated with the observed CS7087 diagnostic.

## Parent evidence and preserved behavior

The immediate parent is `v3-cost-compiled-host-v4b-r1-manifest.json`, SHA256
`696ff637de5caffab152c385f134b3ddbe39fce62063ae254903cecaf7928173`.
Retain all 386 source identities and their roles. Preserve the original V3
183-entry `retainedBaseline` for the unchanged Main. New source identities
add to the parent union; determine the actual count from preparation, rather
than representing an expected count as an observed one.

The directly supporting static analysis is
`v3-cost-compiled-host-v4b-r1-failure-static-analysis.md`, SHA256
`45456ff7513a9fc7e77b9f96f451975587a3a50fac202ad4270b9af82fe62c6d`.
It maps the third constructor argument to module-name validation. The old run
did not persist its actual options, so null-to-empty conversion remains an
inference, not a saved property observation. Do not modify any parent source,
receipt, expected hash or source copy to fit the revision.

Reuse these sources unchanged:

- Main `v3-cost-compiled-host-v4.cs`, SHA256
  `57c5e2a601ecfb8b00b79aace13c0f182234c4153e9c5913ee1158b8e3fe30ce`.
- Config template `v3-cost-compiled-host-v4.runtimeconfig.json`, SHA256
  `fee8ef7fcb8eb5d7fab9c6ad012678afd7cb5cc7612a7b976ce24e1173c88ce8`.
- Native core `v3-cost-job-guardian-v3.cs`, SHA256
  `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97`.
- Node fixture `v3-cost-job-controlled-entry-v3.mjs`, SHA256
  `4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a`.

Compiler/runtime/reference selection and every other constructor argument stay
unchanged. In particular, do not normalize or otherwise alter crypto key-file
or key-container arguments. Keep the successful ISymbol MethodInfo selection,
identity, attempt/actual/return accounting and entry-point signature checks.
Keep the single Compilation/GetEntryPoint/Emit path and Emit accounting.

The complete source identity checks, typed JSON and duplicate-key checks,
bootstrap leases, native host observations, held-process exit evidence,
UNKNOWN hold, ownership, five cases and negative rejection causes remain.
Use the original cross-version mutex prefix `Local\LifelineV4CompiledHostGate-`.
Original STOP/Job/observer/closure boundaries remain 2/4/5/6 seconds; outer
cleanup/total remain 55/60 seconds, with the original 3-second final reserve.
Each case origin still precedes its own bootstrap work. No prewarming, extra
compiler invocation, fallback compiler, retry, resume or deadline extension.

## Minimal option repair and observations

Before the existing single 27-argument constructor, require the frozen
`buildSpec.assemblyFileName` to be the string `guardian-v4.dll`. Pass that
value as argument 3 (`moduleName`) instead of `$null`. Construct once.
Before the unique `Compilation.Create`, read the resulting `ModuleName` and
require exact agreement with that filename.

Persist `compilationOptionsObservation` from the constructed object before
that assertion and Compilation.Create. Record all five string properties
ModuleName, MainTypeName, ScriptClassName, CryptoKeyContainer and CryptoKeyFile;
preserve JSON null distinctly from an empty string, without a string cast.
Record actual output kind, platform, optimization level, deterministic,
unsafe, nullable settings, signing flags and public-key length. Do not copy
the intended specification and label it observed. Include enough stage/error
state to distinguish an unconstructed object, a failed property observation,
a module assertion failure and a completed observation.

On a later assertion or Emit failure, save the observed values through the
existing failed build receipt. Do not repair additional option mismatches
during the run. An observation that another field differs is new evidence,
not permission to change the frozen run or silently retry it.

## Version, preparation and execution

New scripts are `prepare-v3-cost-compiled-host-v4c.ps1`,
`run-v3-cost-compiled-host-gate-v4c.ps1` and
`verify-v3-cost-compiled-host-v4c.ps1`. Use only the new execution identity
`v3-cost-compiled-host-v4c-r1` under the existing local 20261023 artifact
directory, with new compact manifest and receipts carrying the same prefix.

The manifest and build retain inner V4 schemas for unchanged Main. The new
outer/checker require `mechanismRevision="module-name-v4c"`; their
outer/envelope/case/suite schemas and success labels distinguish V4c.
The source maps, run token and manifest hash bind this revision. Keep generated
filenames `guardian-v4.dll`, `guardian-v4.runtimeconfig.json` and
`build-receipt.json`; these are output slots, not a claim that creation succeeds.

After independent static review resolves all must-fix issues, metadata-only
preparation may freeze sources, paths and hashes. It must not execute candidate
parsing, constructors, Compilation, Emit, Main or fixtures. Root then checks
the active processes and coordinates the serial computation window before
one new gate. All actual compiler preparation, compilation and runtime work
remain within the independent outer's original 60-second budget.

Any failure closes this run. Preserve partial files and exact bytes. Do not
repeat the gate, select a new run name, change a frozen expected hash or
continue into real cost. Static diagnosis and archive remain allowed.

## Acceptance and non-claims

Acceptance still requires a successful unique build, independently received
build closure before case origins, all five cases passed/closed, exact-handle
exit evidence, unchanged sources and the original deadlines. A nonempty
observed ModuleName or a successful Emit alone does not pass the mechanism.
Report output-file existence separately from valid assembly/load/entry status.
Keep raw event origins, outer observations and tool transcriptions distinct.

Even a complete synthetic mechanism PASS cannot admit real cost, teacher
qualification, continuations or training: real kill/proposal/continuation
recovery and its binding to the existing real core remain separately required.
V1 prepare continues to reject these mechanism-only receipts. This gate changes
no product, model, search budget, Ultimate qualification or deployed asset and
provides no new AI strength, browser latency or universal one-second result.
