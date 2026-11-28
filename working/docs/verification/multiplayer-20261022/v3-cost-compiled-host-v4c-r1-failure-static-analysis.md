# V4c r1: build succeeded; the native host rejected the runtime configuration

Date: 2026-10-23. Scope: read-only analysis of the closed
`v3-cost-compiled-host-v4c-r1` run. Only this report is new. No frozen source,
template, manifest, receipt or source copy was changed. No dotnet command,
configuration probe, target-source parsing/Compilation/Emit trial, host or fixture was run
for this analysis, and no V4d implementation or execution was created.

## Observed result

V4c resolved the previous build blocker in this run. The build receipt records
one attempted, invoked, completed and successful Emit, no compiler diagnostics,
`buildSucceeded=true`, and `assemblyLoaded=true`. The output assembly is
77,312 bytes, SHA-256
`28a9d8ad3b885695f2ce1b013595176019624bf49f676c1071b95a0013f00d40`,
with MVID `d76db2ae-9edd-4f9d-bbfd-e56157b9680a`. All 177 pre/post build input
hashes and 168 observed compilation references were recorded. The existing
ISymbol display path again returned successfully once.

This helper load occurred in the PowerShell checker/observer's **.NET
10.0.11** process. The load phase explicitly records
`purpose=observer-witness-only-no-Main-call` and `entryInvoked=false`. It does
not demonstrate that the separate .NET 8 child entered Main or loaded the
selected target CoreCLR/CoreLib.

The first `01-normal` case completed all **191/191** bootstrap checks. Its
spawn record binds `C:\Program Files\dotnet\dotnet.exe` to PID `22792`, creation
FILETIME `134372308107771482`, the current assembly and runtimeconfig. The
child's captured stderr is:

```text
It's invalid to use both `rollForward` and one of `rollForwardOnNoCandidateFx` or `applyPatches` in the same runtime config.
Invalid runtimeconfig.json [C:\coding\py\line game\local_artifacts\multiplayer-20261023\v3-cost-compiled-host-v4c-r1\build\guardian-v4.runtimeconfig.json] [C:\coding\py\line game\local_artifacts\multiplayer-20261023\v3-cost-compiled-host-v4c-r1\build\guardian-v4.runtimeconfig.dev.json]
```

The exact held-process witness observed exit code `2147516563` (`0x80008093`).
The case has no child events or members, no guardian report, no fixture
evidence, and null `hostIdentityObserved` / `independentNativeModules`. It
closed **FAIL**, with `Cold preparation failed with zero fixture dispatch`.
`completedCases=1` therefore counts one closed failed case, not a passed case;
the remaining four cases did not run.

The gate closed `FAIL_MECHANISM`; the outer closed
`FAIL_V4C_COMPILED_HOST_OUTER`. `trainingExecuted=false` and
`gameDispatchCount=0` remain explicit. A native dotnet process was successfully
spawned and subsequently exited. There is no recorded Main startup, managed
guardian admission or Node fixture dispatch. The host message identifies an
early runtime-configuration rejection; selected hostfxr/hostpolicy/CoreCLR
and target CoreLib loading were not independently observed in this child.
Do not equate bootstrap file checks or the observer helper load with those
missing child observations.

The second filename in stderr is a diagnostic candidate path. The existing
build directory contains only the DLL, build receipt and runtimeconfig; it
does not contain `guardian-v4.runtimeconfig.dev.json`. The message alone is
not evidence that a development configuration file existed or was loaded.

## Actual configuration and the conflict

The generated runtimeconfig is exactly 198 bytes, with SHA-256
`fee8ef7fcb8eb5d7fab9c6ad012678afd7cb5cc7612a7b976ce24e1173c88ce8`.
That equals the frozen template and the build receipt's runtimeconfig hash.
Its contents are:

```json
{
  "runtimeOptions": {
    "tfm": "net8.0",
    "framework": {
      "name": "Microsoft.NETCore.App",
      "version": "8.0.21"
    },
    "rollForward": "Disable",
    "applyPatches": false
  }
}
```

The template, manifest `targetRuntime.configContract`, build receipt and
generated file agree with each other. They agree on an incompatible pair:
both the modern `rollForward` setting and legacy `applyPatches` setting are
present. The native host explicitly rejects their coexistence, even though
`applyPatches` is false and both settings were intended to prevent version
fallback. This is an application runtime-configuration failure after a
successful build, not a renewed CS7087/Emit failure or a target C# compiler
diagnostic.

The recorded resolver environment includes `DOTNET_ROLL_FORWARD=Disable`,
the frozen dotnet roots and other approved settings. The primary file already
contains both options named in the diagnostic; there is no need to invent an
unobserved external override as the cause. This analysis does not claim a
runtime experiment proving the proposed replacement configuration.

## Where the four-field contract is enforced

The checks are not identical across components. In particular, the frozen
Main does **not** hard-code `applyPatches`, `rollForward`, `runtimeOptions` or
an independent four-field runtimeOptions condition.

| Component and source location | Actual frozen constraint |
| --- | --- |
| `v3-cost-compiled-host-v4.runtimeconfig.json`, lines 2-9 | Contains four runtimeOptions fields, including the conflicting pair. |
| `prepare-v3-cost-compiled-host-v4c.ps1`, lines 145-152 | Parses the template, rejects duplicate keys, requires one root field, exactly four runtimeOptions fields, typed `tfm=net8.0`, two-field `framework` with `Microsoft.NETCore.App` / `8.0.21`, string `rollForward=Disable`, and Boolean `applyPatches=false`. Copies that object into `targetRuntime.configContract`. |
| `verify-v3-cost-compiled-host-v4c.ps1`, lines 872-873 | Constructs the same four-field `$expectedConfig` and compares the manifest contract with it. |
| Same checker, lines 342-347 | Copies the leased frozen template bytes to the generated output; checks contract equality and exact template/output hash. |
| `run-v3-cost-compiled-host-gate-v4c.ps1`, lines 202-203 | Requires the generated output's hash to match the build event, receipt and frozen template, and compares the build/manifest configuration contracts. It does not independently prescribe four runtimeOptions keys. |
| `v3-cost-compiled-host-v4.cs`, lines 269, 380, 451-457 | Compares build/manifest objects, actual config/target contract, and template/output hashes. `Equivalent` at lines 159-177 recursively compares object field counts, names, JSON kinds and values; the count is relative to the frozen contract, not a literal four. |

Main additionally fixes the **generated output slot**
`build/guardian-v4.runtimeconfig.json` (line 235 and build output contract at
line 350). This is distinct from the **source template's filename**:
`buildSpec.runtimeConfigTemplate` is checked through `VerifyIdentity` against
the complete source map at line 351, then read and hash-compared at lines
456-457. No constant fixes that template source to the old filename.

Main does fix its own source path to `v3-cost-compiled-host-v4.cs`, the original
core source path, V4 assembly/entry names and output slots. Those can all stay
unchanged for a config-template-only repair. Merely deleting a key from the
old template would fail both frozen hashes and the preparer/checker's current
four-field expectations; it is not a valid way to continue V4c r1.

## Actual compiler options are now evidence, scoped to V4c

The build receipt contains 20 values read from the constructed options object
before the sole Compilation.Create. Observation stage is
`before-unique-compilation-create`, timestamp `3649893713484`, error null.

| Property/group | Direct V4c r1 observation |
| --- | --- |
| `moduleName` | `guardian-v4.dll` |
| `mainTypeName` | `Lifeline.V3CompiledHostV4.Program` |
| `scriptClassName` | `Script` |
| `cryptoKeyContainer` | Empty string `""` |
| `cryptoKeyFile` | JSON null |
| Output/platform/optimization | `ConsoleApplication` / `X64` / `Release` |
| Deterministic/unsafe/nullable | true / false / `Disable` |
| Signing | `publicSign=false`, `delaySign=null`, `cryptoPublicKeyLength=0` |
| Other captured options | `checkOverflow=false`, `concurrentBuild=true`, `reportSuppressedDiagnostics=false`, `warningLevel=4`, `generalDiagnosticOption=Default`, `metadataImportOptions=Public` |

The key-container/file difference is now directly observed for V4c r1. It
agrees with the preceding static distinction between their handling, but does
not retrospectively populate V4b r1's missing ModuleName or other properties.
Keep the old null-to-empty explanation labeled as inference in the old report.
There is no reason in this run's evidence to alter signing arguments while
repairing the separately rejected runtimeconfig.

## Minimal separately versioned recommendation

Create no replacement in the closed V4c run. A future independent revision
should add a **new source template**, for example a separately named
`v3-cost-compiled-host-v4d.runtimeconfig.json`, with this proposed content:

```json
{
  "runtimeOptions": {
    "tfm": "net8.0",
    "framework": {
      "name": "Microsoft.NETCore.App",
      "version": "8.0.21"
    },
    "rollForward": "Disable"
  }
}
```

This removes only the legacy option explicitly named in the conflict. Keep
the requested framework version `8.0.21` and the `Disable` roll-forward policy;
do not replace them with a permissive version-selection setting. The proposal
is not a successful host test, and subsequent errors remain possible.

In new versioned preparer/checker/outer scripts, bind the new template identity
and its exact **three-field** typed contract. Retain root/framework cardinality,
duplicate-key rejection, full object equality, leased input hashes, byte-exact
output/template matching and independent outer checks. Update the preparer's
explicit cardinality and the checker's expected object to the new contract;
do not remove the checks or accept both old/new forms as a fallback. Preserve
the complete 393-entry V4c parent source/role map and original V3 183-entry
baseline, then measure the fresh union with separately named new evidence.

The smallest statically consistent repair can **reuse the existing Main
unchanged**. Keep its generated names `guardian-v4.dll`,
`guardian-v4.runtimeconfig.json` and `build-receipt.json`, V4 inner schemas,
assembly identity/entry name and source path. Point only the new revision's
`buildSpec.runtimeConfigTemplate` at the new source template. Main's existing
general identity and equality checks then bind the new config contract just
as strictly, without requiring an independent four-field rule. Independent
read-only review confirmed this source-level distinction. This compatibility
finding does not prove that the child will launch or pass its later checks.

If a later design instead changes Main, its source/output naming or other
managed behavior, create an explicitly new Main source and update its full
identity contract in that separate revision. Do not edit or relabel the
already frozen V4 Main to make the old manifest appear valid. Such a Main
change is unnecessary for the minimal configuration repair described here.

Preserve Main's actual `.NET 8.0.21` framework/runtime checks, loaded CoreLib
identity/MVID/path checks, selected target-directory inventory and native
hostfxr/hostpolicy/CoreCLR observations (lines 397-399 and 429-439), plus the
approved resolver environment. Keep all single-constructor/Compilation/
GetEntryPoint/Emit and display counters, the explicit module-name repair and
actual options record. Keep the original cross-version mutex, held-handle
exit/ownership checks, 191-file per-case bootstrap, five cases, and unchanged
2/4/5/6-second case boundaries, 55/60-second outer boundaries and 3-second
final reserve. No prewarming, extra configuration trial, retry, resume,
alternate compiler/runtime or relaxed admission is part of this proposal.

## Closure timings and remaining evidence

The checker origin is `3649840265461`, with QPC frequency 10,000,000.
`BUILD_CLOSED` was logged at checker elapsed `8266.2183 ms`, and the outer
received that event at QPC `3649923133736`. The case origin
`3649923838609` follows that receipt. Bootstrap records span case elapsed
`4.8884` to `559.8897 ms`; the journal's spawn-bound row is at `650.4261 ms`.
The final repeated held-handle exit observation is at `770.4203 ms`; it is
another observation of the same process, not another launch. The failed case
closed at `980.9771 ms` and the suite at checker elapsed `9549.2766 ms`.

The outer independently observed checker PID `92696`, creation FILETIME
`134372308010079385`, exit code 1 at its own elapsed `13130.199 ms`. It records
one build-close event, `builderExitIndependentlyObserved=true`,
`sourcesUnchanged=true`, `checkerExited=true` and `forcedStop=false`. These are
failed-run closure facts. The outer self-receipt does not alone establish its
own process exit, and event intervals are not pure compiler/host timing.

No successful normal/stress/guardian-death/negative/duplicate scenario was
established. The short configuration-rejection path cannot support a
successful admission latency, recovery guarantee or AI response-time claim.
No real-cost admission, teacher qualification, continuation, training or
product promotion follows from the successful build alone.

## Original-byte identities

Repository-relative paths below were hashed as existing bytes. No existing
receipt was reserialized or replaced. Source reads, JSON reads, directory
listing, text searches and hashing were the only analysis operations.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `web/tools/experiments/prepare-v3-cost-compiled-host-v4c.ps1` | 18173 | `c905c75e37d76d79a8767e1139cd34a4fc9f416072570007606464ae01c788a0` |
| `web/tools/experiments/run-v3-cost-compiled-host-gate-v4c.ps1` | 26288 | `342a9f49af1d05629d728730450864934c243894e6e84a808cbb1688925e28c0` |
| `web/tools/experiments/verify-v3-cost-compiled-host-v4c.ps1` | 96671 | `69d218d17abbe5a18d8b74db696b4948b38734cb43d228ee6cc72ca046bd0e2b` |
| `web/tools/experiments/v3-cost-compiled-host-v4.cs` | 45490 | `57c5e2a601ecfb8b00b79aace13c0f182234c4153e9c5913ee1158b8e3fe30ce` |
| `web/tools/experiments/v3-cost-compiled-host-v4.runtimeconfig.json` | 198 | `fee8ef7fcb8eb5d7fab9c6ad012678afd7cb5cc7612a7b976ce24e1173c88ce8` |
| `docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4c-r1-manifest.json` | 417970 | `12e274e253ae1bf6f71bd0358ac4f293b10cb694d1589ecd42d2b008e79bd865` |
| `docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4c-r1-outer.json` | 10714 | `ab61d29b9da599143286b182ed9ee2f50ad2d438ff372aa7b5f45840608707eb` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4c-r1/build/build-receipt.json` | 241472 | `fe01f59455c44cc2de5146ac61cb5b7a1d3d689126f17fa0bb56395ab9511ee8` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4c-r1/build/guardian-v4.dll` | 77312 | `28a9d8ad3b885695f2ce1b013595176019624bf49f676c1071b95a0013f00d40` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4c-r1/build/guardian-v4.runtimeconfig.json` | 198 | `fee8ef7fcb8eb5d7fab9c6ad012678afd7cb5cc7612a7b976ce24e1173c88ce8` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4c-r1/gate-result.json` | 77061 | `739e4213183c40e29a6172841f27482c65a6cd693e32557f2e4a3f9586ba1357` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4c-r1/cases/01-normal/result.json` | 5076 | `a929d79d2e29627fc208713909698a78015be42f2dde86af72118eee19f86146` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4c-r1/cases/01-normal/journal.ndjson` | 2901 | `86d3c2651923a120de4b182d4a851aa7bc1938931b8cf537455a1171ce20fc67` |
| `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4c-r1/gate.stdout.log` | 5538 | `3ad2a60c35d35bc3bb4383c6b9ff39bb7586717c65972c464464dcd0516b727d` |
