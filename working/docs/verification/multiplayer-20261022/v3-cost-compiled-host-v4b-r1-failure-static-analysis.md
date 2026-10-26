# V4b r1: completed Emit rejected an invalid module-name option

Date: 2026-10-23. Scope: read-only analysis of the already closed
`v3-cost-compiled-host-v4b-r1` failure. This report does not change the frozen
checker, target C# sources, fixture, manifest, budgets or earlier evidence. No
new parse, Compilation, GetEntryPoint, Emit, binding probe, host launch or case
execution was performed for this analysis.

## Result and evidence boundary

The V4b display repair actually ran successfully: the selected public
`Microsoft.CodeAnalysis.ISymbol.ToDisplayString(SymbolDisplayFormat)` method
was attempted once, invoked once and returned
`Lifeline.V3CompiledHostV4.Program`. The resulting observed entry-point name
was `Lifeline.V3CompiledHostV4.Program.Main`, with the recorded static
`System.Int32` return and one `System.String[]` parameter.

The unique Emit was then attempted once, actually invoked once and returned.
It reported `Success=false` and exactly this persisted diagnostic:

```text
error CS7087: Invalid module name: Name cannot be empty.
```

This is a compilation-configuration diagnostic. It is not evidence of an
error in the target C# source. Conversely, this early failed build does not
establish that the target sources are otherwise error-free or that changing
one option would make compilation succeed.

The existing receipt contains the intended `compilerSpec`, source/reference
identities, entry-point observations and Emit result. It does **not** contain
a snapshot of the actual constructed `CSharpCompilationOptions` properties.
In particular, the actual `ModuleName`, `CryptoKeyContainer`, `CryptoKeyFile`
and other option values were not persisted. Intended arguments must not be
reported as observations of every constructed field.

| Observation | Existing evidence |
| --- | --- |
| Display repair | `attemptCount=1`, `actualInvocationCount=1`, `returned=true`; method token `100669752`; no display error/failure stage |
| Unique Emit | `emitAttemptCount=1`, `emitInvoked=true`, `emitCompleted=true`, `actualEmitCount=1`, `actualEmitInvocations=1`, `emitSucceeded=false` |
| Build result | `buildSucceeded=false`, `assemblyLoaded=false`, `assemblyIdentity=null` |
| Output file | `build/guardian-v4.dll` exists and is **0 bytes**, with the SHA-256 of empty content; this is not a usable compiled assembly |
| Runtime config | No generated runtimeconfig file; its receipt identity/hash is null |
| References/input checks | 168 observed compilation references, 177 pre-build input hashes, 0 post-build input hashes |
| Gate | `FAIL_MECHANISM`, `completedCases=0`, empty `cases` array/directory, `gameDispatchCount=0`, `trainingExecuted=false` |
| Failure closure | `unresolvedGuardian=false`, `failSafeHoldRequired=false`; neither flag demonstrates a successful guardian lifecycle |

The source opens the output file before calling Emit. Its assertion of
`emitSucceeded` at checker line 304 fails before runtimeconfig creation,
post-build input hashing, PE identity validation or helper assembly loading.
This explains the empty file without claiming that no output path was created.

## Static mapping from the third constructor argument to CS7087

The frozen checker at lines 210-215 supplies all 27 constructor arguments:

```powershell
$options=[Microsoft.CodeAnalysis.CSharp.CSharpCompilationOptions]::new(
    [Microsoft.CodeAnalysis.OutputKind]::ConsoleApplication,$false,$null,$spec.mainTypeName,'Script',$null,
    [Microsoft.CodeAnalysis.OptimizationLevel]::Release,$false,$false,$null,$null,[Collections.Immutable.ImmutableArray[byte]]::Empty,$null,
    [Microsoft.CodeAnalysis.Platform]::X64,[Microsoft.CodeAnalysis.ReportDiagnostic]::Default,4,$null,$true,$true,
    $null,$null,$null,$null,$null,$false,[Microsoft.CodeAnalysis.MetadataImportOptions]::Public,[Microsoft.CodeAnalysis.NullableContextOptions]::Disable)
```

There is no later `WithModuleName` call in V4b. The installed compiler DLLs
were read as PE/metadata/IL bytes, without invoking Roslyn constructors or
compiler methods. Their identities match the compiler identities in the run:

| Installed DLL | Assembly version | MVID | SHA-256 |
| --- | --- | --- | --- |
| `Microsoft.CodeAnalysis.dll` | `5.0.0.0` | `bc961ed5-3be6-478b-adaf-34d3f75b70ec` | `a11461236d71889c0d7e440e9b08cb2e381f59a16a845648c3809855b6305dcd` |
| `Microsoft.CodeAnalysis.CSharp.dll` | `5.0.0.0` | `a39e195a-baba-49cd-a757-3f6c39a6df15` | `a1cbb3e005e5f91cbed130ef7eeaa79204e6bb10e05c54ce4c384a81a7646627` |

Both are under
`C:\Users\zcz\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell`.

The static chain is:

1. The public 27-parameter `CSharpCompilationOptions` constructor, RVA
   `10233884`, identifies parameter 3 as `System.String moduleName`. It forwards
   this argument unchanged to the internal 32-parameter constructor (RVA
   `10234108`). The latter forwards it to the base `CompilationOptions`
   constructor (RVA `3932692`). This is not a shifted argument slot or an
   omitted C# optional-argument default.
2. The base constructor at IL `000D`-`000F` loads argument 3 and calls
   `set_ModuleName`. That setter (RVA `3932144`) simply writes the backing
   field. This path does not convert an empty string into null or choose an
   output filename.
3. `CSharpCompilationOptions.ValidateOptions` (RVA `10235848`) reads
   `ModuleName` at IL `00BB`-`00BC`; `brfalse.s IL_00D9` skips the name check
   only for a null reference. For a non-null string, IL `00C3`-`00D4` calls
   `MetadataHelpers.CheckAssemblyOrModuleName` with diagnostic code **7087**.
   A non-null empty string does not take the null-reference branch.
4. `MetadataHelpers.CheckAssemblyOrModuleName` calls
   `GetAssemblyOrModuleNameErrorArgumentResourceName`. The latter (RVA
   `3992940`) returns `NameCannotBeNull` for null. For non-null input, IL
   `0009`-`0016` checks `String.Length` and returns `NameCannotBeEmpty` when it
   is zero. The diagnostic builder uses that resource argument and the
   supplied diagnostic code.

Thus the persisted error matches the exact option-validation path for a
non-null, zero-length module name. **If this diagnostic came through the
mapped validation path, the checked ModuleName was non-null and empty.** This
is a static implication combined with the diagnostic, not a saved property
observation from r1.

The most consistent explanation is that PowerShell's direct typed constructor
binding converted the supplied third-argument `$null` into an empty string.
The run did not persist argument conversion or the resulting option, and this
analysis intentionally did not run a binder experiment. The conversion itself
therefore remains an inference. The static IL does establish that Roslyn would
preserve and reject such an empty module name, while a true null would bypass
this particular options-validation branch.

## Other nullable string slots have different semantics

The exact 27-argument signature has five string slots. They should not be
treated as one uniform null-handling rule:

| Position / option | Frozen source argument | Static behavior and remaining boundary |
| --- | --- | --- |
| 3 / `moduleName` | `$null` | Stored as supplied; non-null value is name-validated with CS7087. Empty is invalid. Actual r1 property not recorded. |
| 4 / `mainTypeName` | `$spec.mainTypeName`, constrained by the checker to `Lifeline.V3CompiledHostV4.Program` | Explicit nonempty input, not a `$null` slot. Stored as supplied. C# validates a non-null value as a CLR type name; an invalid value uses CS7088. The matching observed entry name is evidence about GetEntryPoint/display, not a snapshot of this property. |
| 5 / `scriptClassName` | `'Script'` | Explicit nonempty input. Base ctor substitutes `Script` only for null, not empty; C# rejects a null/invalid CLR type name via CS7088. No current evidence of this failure. |
| 10 / `cryptoKeyContainer` | `$null` | Base ctor and setter preserve the supplied reference. It does not normalize empty to null in the inspected constructor path. Actual r1 value not recorded. |
| 11 / `cryptoKeyFile` | `$null` | Base ctor IL `0035`-`0044` calls `String.IsNullOrEmpty`, then stores null for either null or empty. It does not share the module-name empty-string rejection behavior. |

The base `CompilationOptions.ValidateOptions(builder, messageProvider)` at
RVA `3933484` also shows why the key-container risk is conditional. With a
nonempty public key, a non-null `CryptoKeyContainer` can trigger mutually
exclusive-option diagnostics; with `PublicSign=true`, a non-null container
can likewise conflict with public signing. These branches use reference-null
checks, so an empty but non-null container would count as present there.

The frozen source intends an empty public-key array and `publicSign=false`.
The current receipt did not persist the actual signing option values. The
only recorded diagnostic is CS7087: there is no evidence that a key-container
conflict occurred in r1. Nor does this bounded inspection establish that an
empty container is safe in every later signing path. Do not change key fields
as part of the narrowly supported module-name repair.

## Minimal recommendation for a separately frozen revision

Keep V4b r1 intact. In a new version, supply an explicit, nonempty legal module
filename in the **third argument of the same single constructor**, using the
frozen `buildSpec.assemblyFileName` (`guardian-v4.dll`). Check its type/value
before construction, then assert the constructed `options.ModuleName` is
exactly that value before the unique `Compilation.Create`. This is smaller
than replacing the complete constructor binding mechanism and avoids relying
on null-to-string conversion for the offending argument.

Before that one `Compilation.Create`, persist an observation of the actual
constructed option values, separately from `compilerSpec`. Include at least
all five string slots with JSON null distinct from `""`, plus the existing
output/platform/optimization/determinism/unsafe/nullable settings and signing
flags/public-key length. Read properties from the constructed object; do not
populate an `observed` record by copying the intended spec. Save the snapshot
through the failure receipt even if a following assertion or Emit fails.

Do not normalize or otherwise alter `CryptoKeyContainer`/`CryptoKeyFile` in
this repair. If the new observation exposes a separate contract mismatch,
record that mismatch without guessing that it is this run's cause. A more
general exact-ConstructorInfo/null-preserving argument redesign is outside
the minimal proposal and has not been tested here.

Retain the display MethodInfo identity and single-call counts, the entry-point
signature/name checks, exact reference and source identities, one
Compilation/GetEntryPoint/Emit path, Emit attempt/entry/return accounting,
runtime identities, existing budgets and every lifecycle requirement. Do not
add an alternate compiler, speculative Emit, retry, warmup or automatic
fallback. This recommendation is neither an implemented fix nor evidence of
a successful next build; no V4c was created or run in this analysis.

## Timing and what remains untested

Existing checker timestamps use QPC frequency 10,000,000 and origin
`3626792815420`. The build receipt records start `3626825373383` and finish
`3626867860737`. Its phase log reports:

| Recorded phase | Elapsed from checker origin |
| --- | ---: |
| `BEFORE_UNIQUE_ROSLYN_EMIT` | 6822.3057 ms |
| `AFTER_UNIQUE_ROSLYN_EMIT` | 7478.0276 ms |
| `BUILD_CLOSED` | 7597.675 ms |
| `SUITE_CLOSED` | 7655.6768 ms |

The interval between phase events includes surrounding operations; it is not
a measurement of pure compiler execution time. The outer observer identified
checker PID `98556`, creation FILETIME `134372284963063008`, and independently
observed exit code 1 at outer Stopwatch `11134.043 ms`. It recorded
`FAIL_V4B_COMPILED_HOST_OUTER`, `checkerExited=true`, `forcedStop=false`,
`sourcesUnchanged=true` and one build-close event. This proves the failed
checker exited; the outer's self-receipt alone does not prove the outer
process's own exit. Its unchanged 60-second total/55-second forced-stop
configuration is not evidence of successful host or deadline cases.

No usable console assembly or runtimeconfig was produced; no helper assembly
was loaded and no guardian/case ran. The selected target hostfxr, hostpolicy,
CoreCLR, target CoreLib and C# Main execution remain unobserved in a child.
Bootstrap admission, Job termination, fallback, closure/exit, duplicate,
negative and guardian-death behaviors were not exercised. Real-cost admission,
recovery, training, AI strength and product promotion remain untested by this
run. The pre-build reference observations do not substitute for the unexecuted
post-build check or these later gates.

## Original-byte evidence identities and read-only method

Paths below are repository-relative. Hashes were recomputed from original
bytes; no existing JSON receipt was reserialized or replaced.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `web/tools/experiments/verify-v3-cost-compiled-host-v4b.ps1` | 93354 | `1338951599a250ae16b42ea04286cef07f2b44836e1ee40fad94d6c389a563ae` |
| `docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4b-r1-manifest.json` | 415602 | `696ff637de5caffab152c385f134b3ddbe39fce62063ae254903cecaf7928173` |
| `docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4b-r1-outer.json` | 6212 | `3f57053800b1d39a658d2e5ed9db1432742ce41f2fe558427b2afd230feb6e40` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4b-r1/build/build-receipt.json` | 211264 | `32da01e969eafb332cdeb421c642dc916cd9388b17814d075ee272e23ada60ba` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4b-r1/gate-result.json` | 73270 | `271397511688e4129868b03d894f4eafad21c8a9a0aeb7ed4f3d0bf06cd57b50` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4b-r1/gate.stdout.log` | 2845 | `4e1d27da2888199a3d1039151b7a027f14329df071819c06b59c7ba69d78b0c2` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4b-r1/gate-envelope.json` | 302 | `de530df80756066f4fd3559665946b7a300a44f3e288a81942a8418893aa0ac3` |

Inspection used bounded source/JSON reads, directory listings, SHA-256 and
`File.OpenRead` / `PEReader` / `MetadataReader`. IL bytes were obtained with
`PEReaderExtensions.GetMethodBody(pe, rva).GetILBytes()` and decoded in memory;
member/string tokens were resolved against the same DLL's metadata. Abstract
methods have RVA 0 and no method body. No Roslyn method represented by the IL
was invoked, and no decoder helper file was created. The method RVAs, IL
offsets and DLL hashes above identify the exact static evidence.

Independent read-only review concurred that constructor conversion remains
inferred, key options must be distinguished, and one configuration diagnostic
does not demonstrate source correctness or future host success.
