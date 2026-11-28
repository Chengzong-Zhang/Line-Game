# V4b explicit ISymbol dispatch: independent static review

Status: **STATIC_REVIEW_COMPLETE / NO_REMAINING_MUST_FIX / NOT_EXECUTION_ADMISSION**.
Reviewer: `multiplayer_data`. Date: 2026-10-23.

This review covers the concrete delta from the closed V4 r1 sources to the
new V4b sources. It used bounded text reads, whole-file textual diffs and
raw-file hashes. No preparation script, candidate syntax parser, compiler,
display API, target host, fixture, game or training was executed. The reviewer
only added this document; the old sources and evidence were not edited.

## Exact reviewed bytes

The first three paths are relative to `web/tools/experiments/`; the protocol
path is relative to this document's directory.

| File | Bytes | SHA256 |
| --- | ---: | --- |
| `prepare-v3-cost-compiled-host-v4b.ps1` | 17817 | `ebc1672e70524b7037a64afb90506415264b068756ccd7569752fe6a0329bca6` |
| `run-v3-cost-compiled-host-gate-v4b.ps1` | 25608 | `fc6d3324416cff45280fe173310dcea5711cb897ab2cfa181a319c9171d73166` |
| `verify-v3-cost-compiled-host-v4b.ps1` | 93354 | `1338951599a250ae16b42ea04286cef07f2b44836e1ee40fad94d6c389a563ae` |
| `v3-cost-compiled-host-v4b-protocol.md` | 5261 | `5194da78791f4e82e2db2c4ca0fd74908321f238b3254429614b8b51ef3ec11b` |

Shared executable inputs remain byte-identical:

| File under `web/tools/experiments/` | Bytes | SHA256 |
| --- | ---: | --- |
| `v3-cost-compiled-host-v4.cs` | 45490 | `57c5e2a601ecfb8b00b79aace13c0f182234c4153e9c5913ee1158b8e3fe30ce` |
| `v3-cost-compiled-host-v4.runtimeconfig.json` | 198 | `fee8ef7fcb8eb5d7fab9c6ad012678afd7cb5cc7612a7b976ce24e1173c88ce8` |
| `v3-cost-job-guardian-v3.cs` | 41278 | `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97` |
| `v3-cost-job-controlled-entry-v3.mjs` | 3961 | `4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a` |

Reviewed provenance identities, relative to this document's directory:

| File | SHA256 |
| --- | --- |
| `v3-cost-compiled-host-v4-r1-manifest.json` | `f04b9f8fe604c5112312f35edf5f0a58026a94981faa10b0a8157d7512f8874f` |
| `v3-cost-compiled-host-v4-r1-failure-static-analysis.md` | `3bea65824698b99e5c860d29dd4398297781b9ca5cafabe8c9d8c24a492e361e` |
| `v3-cost-compiled-host-v4-implementation-review.md` | `5f17fc5984d59c900d7c6fc52d2912cdc308b808516a1973bb703ecf17e7056f` |

Raw identities were checked with `Get-FileHash -LiteralPath <file> -Algorithm
SHA256` and `(Get-Item -LiteralPath <file>).Length`. Whole-file deltas were read
using `git diff --no-index -- <frozen-v4-file> <new-v4b-file>` for each of the
three scripts. A diff's ordinary exit code 1 denotes differing text, not a
candidate execution or test. Any change to the reviewed bytes requires a new
review before freezing.

## Repair and receipt behavior

The failed V4 receiver expression is replaced by selecting
`ISymbol.ToDisplayString(SymbolDisplayFormat)` through its public interface
MethodInfo. The new code verifies public instance membership, exact declaring
interface, single parameter and string return type. It binds the MethodInfo's
assembly location and MVID to the already frozen and loaded CodeAnalysis
assembly. It checks that the existing `ContainingType` implements that
interface and that the supplied format argument has the expected type.

Exactly one reflection invocation uses the already obtained symbol. The
returned nonempty string plus the existing entry symbol name must equal the
same frozen Main name. There is no guessed fallback name, second display
call, repeated `GetEntryPoint`, new Compilation, alternate compiler or retry.
The previous parse options, explicit 27-argument compilation options,
168-reference set, single-Emit selection and output checks are unchanged.

`entryPointDisplay` records method identity, attempt and actual-entry counts,
return/result, original exception and failure stage. An invocation return or
a caught exception chain containing `TargetInvocationException` sets actual
entry to one. An attempted reflection binding that does not reach the target
retains actual entry zero. Selection and argument-check failures occur before
the attempt counter. Errors are rethrown to the existing failed-build receipt
path. The outer requires counts 1/1, a returned matching name, no error and
the selected interface method identity for a successful build. The independent
Emit attempt/entry/completion counts are unchanged.

This is a source-supported repair of the recorded dispatch route. The metadata
analysis identifies an explicit interface implementation, but neither that
analysis nor this review proves that the new call returns successfully in the
actual checker. No display call was made during this review.

## Parent closure and revision separation

The new preparer first retains the V3 baseline, then reads the exact frozen V4
manifest and retains all 379 source hashes and their roles. It checks current
file hashes before freezing and rejects contradictory identities. The source
union additionally binds the parent manifest, the failure analysis and five
new source/contract files. With these reviewed paths, the expected union is
386 and the new direct source-copy set has nine files. These are counts derived
from the source, not an observed V4b preparer receipt; the preparer computes
its actual counts.

The original `retainedBaseline` remains the 183-entry V3 contract required by
the unchanged Main. `parentRevision` identifies the closed V4 r1 manifest,
its exact hash and its 379 entries. The new outer validates that parent and
each retained hash/role before launching the checker. The new checker also
requires the exact parent path/hash, obtains a suite read lease, hashes the
same stream, strictly parses its JSON and checks all 379 hashes and roles.
The full current source map still passes through the existing source checks.
Retaining a provenance identity does not exempt it from hashing.

The fresh ID is `v3-cost-compiled-host-v4b-r1`, and the revision is
`isymbol-display-v4b`. Preparation fixes the ID and emits the revision; outer
and checker require both the revision and the exact ID/basename. New script
paths are explicitly bound. Manifest and build schemas remain V4 so the
unchanged Main can consume them, while new outer/envelope/case/suite schemas
and success labels distinguish V4b. Main still checks the current manifest,
build and request hashes; preserving its schema does not allow reuse of the
closed parent's receipt or artifact.

## Ownership, clocks and unchanged safeguards

A review issue in the initial V4b outer was corrected before this snapshot:
the exact-run gate mutex retains the original
`Local\LifelineV4CompiledHostGate-` prefix and run-derived key. Renaming it by
revision would have allowed old and new outer wrappers to obtain different
locks for the same run directory. Versioned evidence labels do not require
version-separated ownership locks. This issue is closed in the reviewed hash.

Textual diffs confirm no changes to the parent-before-spawn lease/hash order,
191-file per-invocation bootstrap, resolver policy, independent host-module
observation, original case origins, native guardian calls, fixed five cases,
duplicate ownership, exact negative causes, held-handle exit requirements,
UNKNOWN hold, cleanup journal separation or final source checks. The shared
Main, core, fixture and runtimeconfig hashes were independently rechecked.

The original +2/+4/+5/+6-second case schedule, +55-second outer cleanup,
60-second total and three-second final reserve remain unchanged. Build closure
must still be independently received before case origins, and the original
five-case/close/exit acceptance gate remains. No added warmup, pre-compilation,
budget extension or alternate execution route appears in the new scripts.

## Review conclusion and limits

No remaining must-fix issue was identified in this exact static delta. The
new scripts are ready for the parent's final identity and authorization
decision. This document itself authorizes no preparation, compilation,
target launch or retry.

V4 r1 remains a closed failure before Emit. The new interface call, completed
Emit, .NET 8 artifact loading inside the .NET 10 checker, fresh guardian startup,
native modules, bootstrap duration and all lifecycle cases remain unproved for
V4b. Static review is not a passed runtime or timing check. Any separately
authorized gate must freeze these bytes, preserve its original result and
close on failure without a same-code retry.

No real-cost admission, calibration continuation, teacher qualification,
training completion, AI-strength improvement, product promotion or universal
one-second response claim follows from this review or a symbol-display fix.
