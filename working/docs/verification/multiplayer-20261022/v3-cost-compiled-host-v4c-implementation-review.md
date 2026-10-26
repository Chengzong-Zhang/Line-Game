# V4c explicit module filename: independent static review

Status: **STATIC_REVIEW_COMPLETE / NO_REMAINING_MUST_FIX / NOT_EXECUTION_ADMISSION**.
Reviewer: `multiplayer_data`. Date: 2026-10-23.
Independent cross-check: `multiplayer_ui` reviewed outer ownership, clocks,
failure-receipt retention and single-Emit accounting with no must-fix finding.

This review covers the concrete delta from closed V4b r1 to the separately
versioned V4c candidate. It used whole-file textual diffs, bounded source reads,
JSON provenance reads, raw SHA-256/length checks and an in-memory path-set
calculation. No preparer, candidate syntax parser, constructor, compiler API,
display API, target host, fixture, game or training was executed. The reviewer
only added this document; frozen sources and old evidence were not edited.

## Exact reviewed bytes

The first three paths are relative to `web/tools/experiments/`; the protocol
path is relative to this document's directory. Each new file is UTF-8 without
BOM and uses LF, verified from raw bytes before this review was finalized.

| File | Bytes | SHA256 |
| --- | ---: | --- |
| `prepare-v3-cost-compiled-host-v4c.ps1` | 18173 | `c905c75e37d76d79a8767e1139cd34a4fc9f416072570007606464ae01c788a0` |
| `run-v3-cost-compiled-host-gate-v4c.ps1` | 26288 | `342a9f49af1d05629d728730450864934c243894e6e84a808cbb1688925e28c0` |
| `verify-v3-cost-compiled-host-v4c.ps1` | 96671 | `69d218d17abbe5a18d8b74db696b4948b38734cb43d228ee6cc72ca046bd0e2b` |
| `v3-cost-compiled-host-v4c-protocol.md` | 6541 | `5a8fe0d14f94f655a9346909a1e1547e8ea7c19d6311fdf082907e4f69ab8f15` |

Shared executable inputs remain byte-identical:

| File under `web/tools/experiments/` | Bytes | SHA256 |
| --- | ---: | --- |
| `v3-cost-compiled-host-v4.cs` | 45490 | `57c5e2a601ecfb8b00b79aace13c0f182234c4153e9c5913ee1158b8e3fe30ce` |
| `v3-cost-compiled-host-v4.runtimeconfig.json` | 198 | `fee8ef7fcb8eb5d7fab9c6ad012678afd7cb5cc7612a7b976ce24e1173c88ce8` |
| `v3-cost-job-guardian-v3.cs` | 41278 | `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97` |
| `v3-cost-job-controlled-entry-v3.mjs` | 3961 | `4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a` |

Supporting identities, relative to this document's directory:

| File | Bytes | SHA256 |
| --- | ---: | --- |
| `v3-cost-compiled-host-v4b-r1-manifest.json` | 415602 | `696ff637de5caffab152c385f134b3ddbe39fce62063ae254903cecaf7928173` |
| `v3-cost-compiled-host-v4b-r1-failure-static-analysis.md` | 14955 | `45456ff7513a9fc7e77b9f96f451975587a3a50fac202ad4270b9af82fe62c6d` |

Identity checks used `Get-FileHash -LiteralPath <file> -Algorithm SHA256` and
`(Get-Item -LiteralPath <file>).Length`. The three complete deltas were read
with `git diff --no-index -- <frozen-v4b-file> <new-v4c-file>`; its ordinary
exit code 1 means differing text. The constructor check extracted its source
text and verified exact equality after replacing only argument 3. This is a
text check, not syntax parsing or execution.

The initial new script copies used CRLF. They were normalized to LF before
the final hashes above were measured; no behavior changed during normalization.
These hashes identify the reviewed bytes. Any later byte change requires
review before freezing.

## Constructor repair and actual observations

Checker lines 209-218 read the module filename from the frozen
`buildSpec.assemblyFileName`, require its actual type to be string and its
value to equal `guardian-v4.dll`, and pass it as the third argument of the
existing single 27-argument `CSharpCompilationOptions` constructor. The
remaining 26 arguments are textually unchanged, including both null key-string
arguments, the public-key array, signing flags, platform, optimization and
nullable settings. There is no `WithModuleName` fallback, constructor retry or
general null-normalization change.

The checker initializes `compilationOptionsObservation` to null at line 152.
After successful construction, line 223 creates the observation container
with a timestamp, an empty values map, an error slot and stage
`reading-constructed-options`. Lines 225-244 assign 20 actual object
properties individually. The five string properties are ModuleName,
MainTypeName, ScriptClassName, CryptoKeyContainer and CryptoKeyFile. They are
assigned directly without a string cast, coalescing or replacement; JSON null
and an empty string therefore remain distinct in the data being serialized.

The remaining observations cover output kind, platform, optimization,
determinism, unsafe/nullable settings, PublicSign, nullable DelaySign,
CryptoPublicKey length, overflow checking, concurrency, suppressed-diagnostic
reporting, warning level, general diagnostic option and metadata import option.
Enum properties are recorded as their names. None of these observed values
is copied from the intended compiler specification.

The container is created before the first property read, and each successful
assignment remains in its values map if a later getter fails. The protected
block advances to `validating-module-name` before checking the constructed
ModuleName against the frozen filename, and to
`before-unique-compilation-create` only after that assertion succeeds.
Its catch records the exception and rethrows.

The stages support these distinct interpretations:

| Record | Static meaning |
| --- | --- |
| Null observation with build error | Failure before the observation container was created; no constructed-property observation is established |
| Reading stage, partial values, error | A property observation failed; already assigned values remain |
| Validating stage, values, error | Property reads completed but the module-name assertion failed |
| Before-Create stage, values, null observation error | Observation and module assertion completed; later compilation or Emit may still fail |

A completed observation is not evidence that Compilation.Create or Emit
succeeded. An observation error and the enclosing build error are separate.
The implementation does not infer or overwrite other key/signing values and
does not repair another mismatch in the same run.

## Failure receipts and unchanged compiler accounting

Checker lines 369-391 retain the original outer build catch and receipt path.
The build catch saves the exception; the receipt is then constructed with
`compilationOptionsObservation` regardless of build success. It is written,
hashed and announced by BUILD_CLOSED before the final build-success assertion.
Thus an observation assertion or subsequent Emit failure follows the existing
failed receipt path rather than discarding the observation. An unconstructed
case legitimately retains null. This static control-flow finding does not
promise a receipt after abrupt process termination or an external I/O failure.

The outer's added observation check at lines 194-196 is inside
`if ($build.buildSucceeded)`. It requires the before-Create stage, no
observation error, a values dictionary and the matching module name for a
successful build. It does not demand a complete snapshot from a failed build
or reject the raw failed receipt merely because its snapshot is null/partial.
The failure receipt still passes through the existing path/hash binding and
in-process builder identity checks.

Text inspection confirms exactly one constructor call, one
Compilation.Create call and one GetEntryPoint call. The successful V4b
ISymbol MethodInfo dispatch, its method identity and attempt/actual/return
accounting remain unchanged, as do the single Emit MethodInfo invocation,
attempt/actual/completion counts, entry-point checks, reference observations,
postbuild hashes, PE checks and helper-loading path. No alternate compiler,
warmup, repeated query or fallback was added.

## Parent union and unchanged Main compatibility

The preparer retains the original V3 183-entry baseline, verifies the exact
closed V4b manifest hash, imports all 386 parent source hashes and copies each
parent role array. Existing conflicting identities are rejected. The new
union adds exactly seven paths: that parent manifest, the V4b failure analysis,
and the three V4c scripts plus V4c protocol and this review. An independent
in-memory union of the actual parent's paths and these seven paths gives
**393** distinct entries. This is a static derivation, not an observed
preparer result. The preparer computes the actual map and requires 393 source
and role entries before writing; the direct source-copy set remains nine.

The outer verifies the parent identity, full 386-entry maps and retained
hashes/roles. The checker additionally requires the exact parent path, ID,
hash and source count, obtains the existing suite file lease, strictly parses
the parent JSON, checks all parent hashes/roles and requires the 393-entry
union. The full current source map remains subject to existing hash checks.
Provenance retention does not exempt an old dependency from validation.

The new execution ID is `v3-cost-compiled-host-v4c-r1` and mechanismRevision
is `module-name-v4c`. New script paths and protocol/review dependencies are
explicitly bound. Outer, envelope, case, suite and success labels distinguish
V4c. The manifest and build keep their inner V4 schemas, generated filenames
remain the original V4 filenames, and retainedBaseline remains V3/183.

The unchanged Main requires those V4 schemas and original V3 baseline at
lines 247, 262 and 279-285. Its compiler/build-spec comparisons at line 269
still compare the same manifest/receipt objects. The new observation is an
additional build-receipt field, so it does not replace or weaken those
comparisons. The original source/reference/role and runtime checks remain.
Schema compatibility does not allow reuse of another run's manifest, request,
receipt, token or artifact.

## Ownership, clocks and preserved acceptance

Complete deltas confirm that the original run-derived mutex key and
`Local\LifelineV4CompiledHostGate-` prefix are unchanged. The outer still
retains the checker Process and observes its exit, matching PID, creation
FILETIME and image identity to the in-process builder. The held native
handles, exact exit identities, duplicate/negative paths, UNKNOWN handling,
cleanup journals, source checks and all five cases are unchanged.

Outer clock/epoch construction, the original +55-second forced cleanup and
60-second total, case +2/+4/+5/+6-second boundaries and the three-second final
reserve remain unchanged. Each case origin still precedes the first
per-case bootstrap operation. Build closure must still be independently
received before case origins. The success gate still requires one successful
closed build, all five closed passing cases, exact-handle exits, unchanged
sources and the original deadlines. Failure still closes the unique run.

The independent outer-focused cross-check reached the same conclusions about
the success-only observation check, failed receipt preservation, unchanged
Process/handle ownership, mutex, clocks and Emit accounting.

## Conclusion and non-claims

No remaining must-fix issue was found in the exact candidate bytes above.
This document supplies a static review for the parent's separate freezing and
execution decision. It does not authorize preparation, compilation, a host
launch, a rerun or a changed deadline.

The source now explicitly supplies a legal nonempty module filename and
records actual options before the sole Compilation.Create. It has not been
executed by this review. Constructor binding, observation reads, successful
Emit, valid PE creation, helper loading, target native modules, guardian
startup, bootstrap admission, all lifecycle cases and timing behavior remain
unproved for V4c.

V4b r1 remains a closed failure with one completed unsuccessful Emit and a
real zero-byte DLL. Its CS7087 diagnosis does not prove the old null-conversion
root cause, the correctness of all target C# source, or the success of V4c.
Any separate authorized run must preserve its exact outcome and partial
artifacts and close on failure without a same-code retry.

Neither this review nor a future synthetic mechanism PASS establishes
real-cost recovery, teacher qualification, calibration continuation, training
completion, stronger AI, product promotion or a universal one-second response.
