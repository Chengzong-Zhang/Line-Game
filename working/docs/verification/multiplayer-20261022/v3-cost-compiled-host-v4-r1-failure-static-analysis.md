# V4 r1 failure: Roslyn symbol display API binding

Status: `FAIL_MECHANISM`; this is a post-run static analysis, not a new run.
The unique V4 r1 attempt remains frozen. No checker, Main, template, manifest,
receipt or earlier source was modified for this analysis. No target-source
parse, Compilation creation, GetEntryPoint call, Emit, host launch, test or
retry was performed during this analysis.

## Recorded failure and scope

Run directory:
`local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4-r1`.

The build receipt records this exception:

```text
System.Management.Automation.MethodException: Cannot find an overload for "ToDisplayString" and the argument count: "1".
```

The frozen checker contains one `ToDisplayString` call, at line 225:

```powershell
$entryPoint=$symbol.ContainingType.ToDisplayString([Microsoft.CodeAnalysis.SymbolDisplayFormat]::CSharpErrorMessageFormat)+'.'+$symbol.Name
```

The source identity is
`73927e3a5d9b9d9180a36dd0dd9d52dad2eab69f0ca14b67c4a11dadb9c3b079`
(87,410 bytes). The current file still has those frozen bytes.

This is a PowerShell runtime method-binding failure in the entry-point name
check. It is not an observed C# compiler diagnostic and does not establish a
C# source compilation error. In particular, `diagnostics=[]` is not evidence
that C# diagnostics were checked and all passed: this checker appends Emit
diagnostics only after Emit returns, and that path was not reached.

| Receipt or filesystem observation | Recorded result |
| --- | --- |
| `emitAttempted`, `emitInvoked`, `emitCompleted`, `emitSucceeded` | All `false` |
| `emitAttemptCount`, `actualEmitCount`, `actualEmitInvocations` | All `0` |
| `buildSucceeded`, `assemblyLoaded` | Both `false` |
| Actual `Compilation.References` paths and identities | 168 entries in each recorded array |
| `entryPoint`, `entryPointSignature`, `assemblyEntryPointToken` | All `null` |
| Generated assembly and runtimeconfig hashes | Both `null` |
| Build directory | Only `build-receipt.json`; no console DLL or generated config |
| Completed cases and case result entries | 0 and 0; case directory contains no case |
| Guardian/Node dispatch, game dispatch and training | No case was started; game dispatch 0, training false |
| Final checker / outer status | `FAIL_MECHANISM` / `FAIL_V4_COMPILED_HOST_OUTER` |

The source places syntax-tree creation, Compilation creation, reference
enumeration and entry-point signature assertions before the failing display
call. The 168-entry observation is durable evidence that reference enumeration
was reached. The source ordering and unique matching call locate the failure;
they are not separate, timestamped success receipts for every preceding API.
The concrete runtime type of `ContainingType` was not recorded and is not
invented here. The `BEFORE_UNIQUE_ROSLYN_EMIT` phase was never emitted.

The receipt's build start/end QPCs are `3608624187273` and `3608658400221`,
frequency 10,000,000: a 3,421.2948 ms interval ending in this failure. It is not
Emit time or a completed-build benchmark. The outer independently observed
checker PID 7148, creation FILETIME `134372266766062846`, exit code 1 at outer
Stopwatch +9,549.1528 ms. `forcedStop=false`; the outer recorded unchanged
sources. That is evidence of this failed checker ending, not guardian lifecycle
or deadline success. The outer process's own exit is not proved by its
self-written receipt.

## Static API evidence from the installed, frozen binaries

The analysis opened DLL files with `PEReader` and inspected ECMA-335 type and
method metadata. It did not load a new Roslyn symbol object or invoke any
display method. The assembly versions are 5.0.0.0:

| File | SHA-256 | MVID |
| --- | --- | --- |
| `Microsoft.CodeAnalysis.dll` | `a11461236d71889c0d7e440e9b08cb2e381f59a16a845648c3809855b6305dcd` | `bc961ed5-3be6-478b-adaf-34d3f75b70ec` |
| `Microsoft.CodeAnalysis.CSharp.dll` | `a1cbb3e005e5f91cbed130ef7eeaa79204e6bb10e05c54ce4c384a81a7646627` | `a39e195a-baba-49cd-a757-3f6c39a6df15` |

Both files are under
`C:\Users\zcz\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell`.

The relevant metadata is:

| Declaring type | Method | Visibility / implementation | Parameters | Raw signature bytes |
| --- | --- | --- | --- | --- |
| `Microsoft.CodeAnalysis.ISymbol` | `ToDisplayString` | Public abstract interface method | `SymbolDisplayFormat format` (optional, default present) | `20010E128904` |
| `Microsoft.CodeAnalysis.ITypeSymbol` | `ToDisplayString` | Public abstract interface method | `NullableFlowState topLevelNullability`, `SymbolDisplayFormat format` (second optional) | `20020E118A54128904` |
| `Microsoft.CodeAnalysis.CSharp.Symbols.PublicModel.Symbol` | `Microsoft.CodeAnalysis.ISymbol.ToDisplayString` | Private, final, virtual; explicit interface implementation | `SymbolDisplayFormat format` | `20010E1282D9` |
| `Microsoft.CodeAnalysis.CSharp.Symbols.PublicModel.TypeSymbol` | `Microsoft.CodeAnalysis.ITypeSymbol.ToDisplayString` | Private, final, virtual; explicit interface implementation | `NullableFlowState topLevelNullability`, `SymbolDisplayFormat format` | `20020E1185591282D9` |

The decoded type handles were also checked: CodeAnalysis TypeDef rows 577 and
661 are `SymbolDisplayFormat` and `NullableFlowState`; the CSharp assembly's
TypeRef rows 182 and 342 name those same types.

The one-parameter operation exists on `ISymbol`, but the implementation is
explicit on Roslyn's public-model receiver hierarchy. The frozen expression
asks PowerShell to find a method dynamically on `ContainingType`; it does not
explicitly select the `ISymbol` interface member. The recorded MethodException
shows that this dynamic route did not bind the intended one-argument operation
in r1. The separate two-parameter `ITypeSymbol` operation is a different
signature. Merely observing that a public interface declares a method was
insufficient to establish that this receiver expression would bind it.

## Minimal proposal for a separately reviewed revision

Keep r1 intact. In a new, explicitly versioned checker, replace only this
dynamic display operation with selection of the exact public interface
MethodInfo, then invoke it on the already obtained `ContainingType` symbol.
For example, the proposed replacement shape is:

```powershell
$displayMethod=[Microsoft.CodeAnalysis.ISymbol].GetMethod(
    'ToDisplayString',
    [Type[]]@([Microsoft.CodeAnalysis.SymbolDisplayFormat]))
Assert-True ($null -ne $displayMethod -and
    $displayMethod.DeclaringType -eq [Microsoft.CodeAnalysis.ISymbol] -and
    $displayMethod.ReturnType -eq [string] -and
    $displayMethod.GetParameters().Count -eq 1) 'Exact ISymbol display API required'
Assert-True ($symbol.ContainingType -is [Microsoft.CodeAnalysis.ISymbol]) 'Entry type must implement ISymbol'
$typeName=[string]$displayMethod.Invoke(
    [object]$symbol.ContainingType,
    [object[]]@([Microsoft.CodeAnalysis.SymbolDisplayFormat]::CSharpErrorMessageFormat))
$entryPoint=$typeName+'.'+$symbol.Name
```

This is unexecuted proposal text, not an implemented fix or a passed API probe.
It selects the inventoried one-parameter interface method and uses normal
interface dispatch to the implementation, rather than guessing an additional
argument or relying on the dynamic receiver adapter. A PowerShell type cast
alone should not be advertised as a proven dispatch fix. The exact MethodInfo
identity and invocation failure should remain recorded in a future revision.
Reuse the existing symbol; do not repeat GetEntryPoint or create another
Compilation as an implicit fallback. Preserve the current single-Emit attempt
and actual-entry counters and fail on any display binding/invocation failure.

No budget, source check, target runtime, 183-entry retained provenance map,
active reference set, bootstrap lease, ownership/negative case or native
lifecycle requirement needs to change for this specific repair. Any future
implementation or run needs a fresh source/version freeze and its own separate
authorization; this analysis does not authorize a rerun.

## What remains unobserved

No unique Emit completed, no console artifact was loaded into the .NET 10
observer, and no fresh .NET 8 guardian started. The actual selected hostfxr,
hostpolicy, CoreCLR, target CoreLib and C# entry were not observed in a child.
The 191-file per-case bootstrap, complete child source sweep, two-second
admission, four-second Job kill, five-second fallback, six-second close/exit,
active duplicate, negative table and guardian-death cases were not exercised.
There is no evidence here of faster admission or successful completed
compilation within the original suite envelope. Real-cost admission, recovery,
training, AI strength and product promotion remain outside this failed run.

## Raw evidence identities

Hashes below refer to original files; no JSON was reserialized or copied for
this analysis. Relative paths are rooted at the repository.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4-r1-manifest.json` | 413258 | `f04b9f8fe604c5112312f35edf5f0a58026a94981faa10b0a8157d7512f8874f` |
| `docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4-r1-outer.json` | 4368 | `e100594a8fd50b3146b367a1314152355b75d681a699a9edd69d1641e2a43543` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4-r1/build/build-receipt.json` | 209827 | `056b53d7010692e6779f0276ca807a7f62021f28f6cb9cba319c18385d17be60` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4-r1/gate-result.json` | 71428 | `5e3be1d4ffcc64a51cc6cb4e11cc91b75bf439f0a09cd4bf933b905d82945318` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4-r1/gate.stdout.log` | 1790 | `54859ba5cb3a412d3d9471e72e63fb9879e613b4e27fd46a4b80f2bef63b5902` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4-r1/gate-envelope.json` | 259 | `be6d987a4591b69a42a6503c3ea5917ceecb1ca8bdeca3da4804f9572d932baa` |

Read-only checks used for this analysis: bounded source reads and `rg` for the
single call/phase locations; JSON reads of existing receipts; directory listing
of the existing build/cases folders; SHA-256 of the original bytes; and
`PEReader`/`MetadataReader` enumeration of installed DLL type/method definitions
and signature type handles. These checks did not execute the target sources.
