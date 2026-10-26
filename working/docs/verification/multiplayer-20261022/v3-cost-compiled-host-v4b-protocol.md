# V4b: explicit ISymbol display dispatch

Scope: a new, bounded revision of the V4 synthetic mechanism gate. This is not
a rerun or resume of closed `v3-cost-compiled-host-v4-r1`. The only behavioral
repair is the recorded PowerShell/Roslyn symbol-display binding failure.

## Immutable parent and unchanged behavior

The parent manifest is `v3-cost-compiled-host-v4-r1-manifest.json`, SHA256
`f04b9f8fe604c5112312f35edf5f0a58026a94981faa10b0a8157d7512f8874f`.
Retain its complete 379-entry source map and roles without removing an identity.
The new `parentRevision` contains that manifest path/hash, mechanism name and
source count. The original `retainedBaseline` still names the V3 183-entry map,
as required by the unchanged Main. New source identities add to this union;
the actual resulting count is computed, not assumed.

The parent design, design review and implementation review retain their
historical scope. The V4b implementation review covers the concrete delta.
No old receipt, source, source copy or expected hash may be edited to fit V4b.

Reuse unchanged:

- Main `v3-cost-compiled-host-v4.cs`, SHA256
  `57c5e2a601ecfb8b00b79aace13c0f182234c4153e9c5913ee1158b8e3fe30ce`.
- Config template `v3-cost-compiled-host-v4.runtimeconfig.json`, SHA256
  `fee8ef7fcb8eb5d7fab9c6ad012678afd7cb5cc7612a7b976ce24e1173c88ce8`.
- Native core `v3-cost-job-guardian-v3.cs`, SHA256
  `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97`.
- Node fixture `v3-cost-job-controlled-entry-v3.mjs`, SHA256
  `4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a`.

Do not change the compiler/runtime/reference configuration, candidate C# source,
Main or native lifecycle. Keep all source hashes, typed/duplicate-key checks,
host observations, bootstrap leases, exact-handle exits, five cases, negative
rejection causes, UNKNOWN hold and ownership behavior. Keep original case
2/4/5/6 seconds, suite 55-second cleanup/60-second total and 3-second final
reserve. No warmup, alternate compiler, second Compilation/GetEntryPoint,
second display call, second Emit, hidden retry or budget extension is allowed.

## Narrow repair and evidence

The failed V4 expression calls `ContainingType.ToDisplayString(format)` through
PowerShell's dynamic receiver. Installed Roslyn metadata shows the one-argument
ISymbol member and its explicit private implementation. V4b selects exactly
the public ISymbol MethodInfo with one SymbolDisplayFormat parameter and invokes
it once on the already obtained ContainingType. It asserts the interface,
parameter and return types before the call. The returned type name plus the
existing entry symbol's name must equal the same frozen Main entry point.

The build receipt adds `entryPointDisplay`: selected method identity (declaring
type/name/metadata token/parameter types/return type/assembly path/hash/MVID),
attemptCount, actualInvocationCount, returned, result, error and failureStage.
An attempted reflection binding is not automatically an actual method call.
Only a return or a TargetInvocationException in the caught exception chain
establishes entry. Success requires counts 1/1, returned true, the matching
entry name and no error. On failure, persist the stage and original exception;
do not substitute a guessed name or repeat any prior compiler operation.
The existing independent single-Emit counters remain unchanged.

## Version and launch identity

New executable scripts:

- `prepare-v3-cost-compiled-host-v4b.ps1`
- `run-v3-cost-compiled-host-gate-v4b.ps1`
- `verify-v3-cost-compiled-host-v4b.ps1`

Fresh execution ID: `v3-cost-compiled-host-v4b-r1`, under the existing local
20261023 artifact directory. Fresh compact manifest/receipts use that prefix.
The manifest and build retain their inner V4 schemas for the unchanged Main;
both additionally require `mechanismRevision="isymbol-display-v4b"` in the
new outer/checker. Their source, run token, request and manifest hashes bind
the new revision. The outer/envelope/case/suite schemas and success labels
distinguish V4b. Generated assembly/config filenames remain guardian-v4.dll
and guardian-v4.runtimeconfig.json as required by unchanged Main.

Metadata-only preparation may freeze reviewed sources but may not execute
candidate parsing, compilation, Main or fixtures. After independent static
review and fresh source/process coordination, the parent may authorize one
new gate under the user's existing local scope. Compilation and all associated
preparation remain inside the independent outer's unchanged 60-second clock;
each case origin still precedes every per-case bootstrap operation. A failure
closes this revision's run; preserve all partial evidence and do not retry it.

## Acceptance and non-claims

Acceptance still requires one successful build, independently received build
closure before case origins, all five cases passed/closed, exact-handle exits,
unchanged sources and original deadlines. A binding fix or a successful Emit
alone is not mechanism PASS. A mechanism PASS cannot admit real cost, V3
teacher qualification, continuations or training without their separate real
kill/proposal/continuation recovery evidence. No product, model, strength,
browser speed or universal one-second claim follows from this gate.
