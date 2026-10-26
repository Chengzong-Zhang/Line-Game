# V4 fresh compiled guardian host: design draft

Status: **DESIGN ONLY — NOT IMPLEMENTED, NOT FROZEN, NOT EXECUTED**.
This is a new mechanism contract, not a repair or retry of either failed r1.
The only file written for this design task is this document. No source,
assembly, runtime configuration, manifest or run has been produced by it.

## Minimum change and selected static candidate

Move the V3 guardian PowerShell entry's per-case validation, leases and phase
output into one C# `Main`, then call the existing native guardian core. Keep
the outer/checker independent. Its journal and held-handle exit authority do
not move into the guardian. A new OS process is spawned for every invocation;
there is no resident guardian, pool, warmed Main, retry or shared case clock.

The root selected the following candidate after the team's read-only host
inventory. Selection is a design decision, not successful startup evidence:

- Existing executable: `C:\Program Files\dotnet\dotnet.exe`, x64.
- Existing shared target: `Microsoft.NETCore.App` 8.0.21 and installed hostfxr
  8.0.21. The installed set also contains 6.0.16; the selection must be bound.
- Existing PowerShell/Roslyn 5 compiler remains inside the suite's checker
  process. That process currently uses the separate .NET 10.0.11 runtime.
- No usable SDK, reference pack or apphost template was found in the inspected
  standard locations. Do not describe the build as `dotnet build`/SDK publish.
- Direct `CSharpCompilation` emits one console DLL from the frozen V3 core
  source and the new Main source. The explicit active reference set is the
  inventoried 168 managed implementation DLLs from .NET 8.0.21, sorted by
  ordinal absolute path. They are **implementation assemblies, not a reference
  pack**. Their recorded size is 57,572,856 bytes. Static inspection found the
  required Roslyn APIs and the new entry's relevant BCL references; it did not
  establish successful compilation or execution. Optional zero-version facade
  references are not claimed to form a completely installed dependency graph.
- The selected .NET 8 target directory identity set contains 184 files. Freeze
  every member of that selected directory, separately from the 168 managed
  DLLs actually supplied as compiler references. Neither set is described as
  the entire Windows/native CLR dependency universe.

The proposed fresh launch is the exact frozen dotnet executable, with argument
elements `exec`, `--runtimeconfig`, the generated config path, the generated
DLL path, then the fixed application arguments below. No shell or PATH lookup
selects an executable. The application runtime configuration has `tfm=net8.0`,
framework `Microsoft.NETCore.App` version `8.0.21`, `rollForward=Disable`, and
`applyPatches=false`. It is generated from a frozen application template; the
PowerShell/runtime's own configuration is not copied as an application config.
No app `.deps.json` or external package dependency is planned for this BCL-only
entry. That assumption remains a validation requirement, not observed success.

The checker may load this same console DLL solely to obtain `HandleWitness`
and `ObserverKillTimer`. It must not invoke Main, `Guardian.Run`, or entry
preflight. The new Main has no module initializer or static initializer with
side effects. Loading a net8-targeted result into the net10 checker remains
unverified until a separately authorized gate observes the actual load. No
second helper assembly compilation is hidden inside a claim of one build.

## Fixed names and source reuse

| Role | Path/name |
| --- | --- |
| New entry source | `web/tools/experiments/v3-cost-compiled-host-v4.cs` |
| New config template | `web/tools/experiments/v3-cost-compiled-host-v4.runtimeconfig.json` |
| New checker | `web/tools/experiments/verify-v3-cost-compiled-host-v4.ps1` |
| New preparation tool | `web/tools/experiments/prepare-v3-cost-compiled-host-v4.ps1` |
| New outer wrapper | `web/tools/experiments/run-v3-cost-compiled-host-gate-v4.ps1` |
| Proposed fresh suite R | `local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4-r1` |
| Generated assembly | `R/build/guardian-v4.dll` |
| Generated config | `R/build/guardian-v4.runtimeconfig.json` |
| Generated build receipt | `R/build/build-receipt.json` |
| Assembly / new Main namespace | `Lifeline.V3CompiledHostV4` |
| Entry point | `Lifeline.V3CompiledHostV4.Program.Main(string[] args)` |

Compile these existing inputs **without changing their bytes**:

- `v3-cost-job-guardian-v3.cs`, SHA-256
  `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97`.
- The controlled Node entry remains `v3-cost-job-controlled-entry-v3.mjs`,
  SHA-256 `4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a`.

The original core namespace `Lifeline.V3JobV3`, hardcoded V3 Node entry path,
native clock/ACK paths and core report schema stay intact. The new entry adapts
validated data into `GuardianOptions` and calls `Guardian.Run`. Its
`AssemblyPath` is the generated console DLL, so the unchanged core's own
assembly-location condition remains meaningful.

The core type exists in the executing console assembly before Main checks it.
V3's separate `assembly-load` and “guardian type not already loaded” conditions
therefore cannot be reused or reported as passed. V4 replaces that contract
with a fresh OS process, trusted parent verification before spawn, the pinned
entry point, and current executing-assembly identity before `Guardian.Run`.
Any later native-core change requires a separate explicit review; it is not
part of this migration.

## Clock, ownership and bootstrap trust

The outer starts its original monotonic 60-second envelope before its first
precheck, compiler preparation or build. Its exact checker process handle is
retained; +55-second forced cleanup and the final reserve remain unchanged.
Every build operation, output validation and receipt close consumes that
envelope. A case starts only with its entire six seconds plus the fixed
three-second final reserve available. A failed case ends the suite; no resume
or automatic retry is introduced.

For each guardian invocation the checker must use this order:

1. Set the original case origin **before the first per-case bootstrap check**.
   The process has not yet been spawned. All following checks consume its
   unchanged 2/4/5/6-second window; they cannot be charged only to preparation.
2. Use the already trusted frozen manifest and this suite's verified build
   receipt to identify the exact dotnet executable, selected host/runtime
   files, generated DLL/config and optional dependency policy. Open each
   required execution artifact with read access and `FileShare.Read`, then
   compute its hash through that same held stream. Never hash a path first and
   obtain its replacement-preventing lease afterward.
3. Validate the complete expected identity/argv/environment tuple. Keep these
   leases while spawning the exact dotnet process and through its independently
   observed exit. The generated DLL/config hashes come from the closed build
   receipt; a prebuild manifest cannot self-reference unknown output hashes.
   Bind the request's exact raw bytes here, but do not acquire the run mutex or
   preempt the entry's semantic negative cases. A deliberately wrong source-map
   value, launch-token mismatch or existing output must reach Main and reject
   for its original exact cause. An active duplicate likewise reaches Main's
   exact-run mutex before its STOP rejection. Parent bootstrap rejects changed
   execution artifacts, not these deliberately invalid request semantics.
4. Retain the spawn handle; bind PID, creation FILETIME and exact dotnet image
   using an independent witness, and arm original case +5000 ms before reading
   stdout, inspecting reports or appending event evidence. If binding fails,
   only the retained spawn handle authorizes cleanup. No saved-PID discovery.
5. The compiled entry independently rechecks the same request/build/source
   identities and its actual host/assembly/runtime. This is a consistency
   check, not the origin of trust in code that has already started executing.
   No Node root is permitted until all admission checks and ACKs complete.

Hostfxr selection and framework selection are different decisions. A runtime
config naming framework 8.0.21 alone does not prove which hostfxr the muxer
loaded. Freeze the selected hostfxr/hostpolicy files, the inspected installation
selection inventory and effective resolver environment; reject changed
inventory before launch and unexpected loaded identities before Node admission.
Record actual runtime/corelib and selected native-host module paths when
available through the current process/held-process context. Missing observation
remains unverified. This selected file/inventory contract does not claim to
bind every Windows or native CLR/JIT dependency or defeat arbitrary concurrent
OS installation changes.

The child environment is a frozen explicit contract. In particular, unapproved
startup hooks, additional deps/shared stores, profiler injection and resolver
overrides must not flow from ambient `DOTNET_*`, `CORECLR_*` or `COR_*` values.
The implementation must declare its exact allowed values and excluded names,
including DOTNET_ROOT, roll-forward and host tracing; the receipt records the
effective non-secret resolver settings. This is part of selecting the code
executed before Main, not a post-hoc self-hash assertion.

At original case +2000 ms admission closes permanently. The Job termination
target stays +4000 ms, with actual invocation accepted only in `[4000,5000)`.
The observer fallback stays +5000 ms and process-exit/report close stays
strictly before +6000 ms. No load, retry, ACK or native call rebases origin.
Native call-straddling flags and fail-closed late-return handling stay intact.

## Manifest v4 and identity roles

Proposed schema: `lifeline-v3-cost-compiled-host-manifest-v4`. Mandatory fields:

| Field group | Required content |
| --- | --- |
| Run | `id`, `scope=mechanism-only`, `fixture=true`, `realCostAdmitted=false`, absolute `repoRoot`, `runRoot`, top-level `nodePath` and `pwshPath`, fresh 64-hex `runToken`, fresh output locations |
| Clocks | `suiteTotalMs=60000`, `suiteKillAtMs=55000`, `caseTotalMs=6000`, `stopAtMs=2000`, `jobKillAtMs=4000`, `observerKillAtMs=5000`, `finalReserveMs=3000`, retries 0, resume forbidden |
| Baseline | `retainedBaseline.manifestPath`, `manifestSha256=da87184aa3040488a5a9e2aee7a738033a3cd404da34d0adcb843187f814d0c0`, exact 183-entry baseline map |
| Full maps | `sourceHashes` is the union of all 183 baseline identities and new active source/compiler/host/runtime inputs; `identityRoles` classifies each path; missing baseline paths or changed baseline values reject |
| Build source | `buildSpec.sources` contains unchanged core plus new Main; exact template/tool/protocol source identities; selected assembly name/entry point |
| Compiler | `compilerSpec` identifies actual Roslyn/SMA binaries, options, language version, emitted target, complete explicitly ordered reference identities, and any other declared compiler inputs |
| Runtime roles | Separate `compilerRuntime`, `observerRuntime`, `targetRuntime` descriptors; no equality between net10 compiler runtime and net8 target is implied |
| Host | `hostSpec` includes exact dotnet image, hostfxr/hostpolicy selection, all 184 selected target-directory identities, config contract, argv order, environment policy and observation requirements; `hostSpecJson` and `hostSpecSha256` bind the exact preparation-time serialization as specified below |
| Outputs | Fixed generated output slots/roles/paths; actual DLL/config hashes are bound later by the build receipt |
| Wire versions | `hostProtocolVersion=4`, `coreNamespace=Lifeline.V3JobV3`, `fixtureRequestSchema=lifeline-v3-cost-job-mechanism-request-v3`, `coreReportSchema=lifeline-v3-cost-job-guardian-v3` |

The preparer generates `hostSpecJson` once as a compact JSON text string and
sets `hostSpecSha256=SHA256(UTF8(hostSpecJson))`, with no BOM. Every consumer
parses that string using the same strict duplicate-key/type rules as other
JSON, checks its complete structure and values for semantic equivalence with
the manifest's `hostSpec` object, then hashes the original string's UTF-8
bytes. Object property order is irrelevant to the equivalence comparison;
array order, scalar types and values are significant. Consumers must not
serialize their local object representation again to obtain this hash.
The build receipt and request bind that same `hostSpecSha256`. This avoids
PowerShell/C# serialization differences without omitting any identity check.

Every guardian must still rehash all 183 old paths against the unchanged
baseline and the current request/manifest, then all added paths. The full count
will exceed 183. The old unused PowerShell guardian/checker/preparer and net10
reference files are retained provenance, not falsely advertised as current
entry source or net8 compile references. Some old inputs remain active as
well, such as the core, Node entry and compiler binaries. A path may have both
roles; no role classification exempts it from per-case hashing.

Compiler and runtime identity entries carry absolute canonical path, SHA-256,
assembly version/MVID where applicable, architecture and size as relevant.
Current target CoreLib is compared against `targetRuntime`; retained net10
CoreLib is still hashed and belongs to compiler/observer evidence. The
PowerShell-version and SMA loaded-identity checks belong to the compiler and
observer, not to a fresh process that deliberately does not load PowerShell.
That relocation is explicit, with role-specific actual observations recorded.

## Unique build and closed receipt

Proposed schema: `lifeline-v3-cost-compiled-host-build-v4`.

One build task directly invokes the frozen Roslyn API once with
`OutputKind.ConsoleApplication`, language C# 12, X64, release optimization,
deterministic output, unsafe disabled and nullable disabled. Exact parse and
compilation options, metadata references, source bytes and entry-point
selection are frozen. A fresh output directory is mandatory. The selected
168 net8 implementation references remain distinct from the 183 baseline
checks. The actual `Compilation.References` set and chosen entry point should
be recorded from this Roslyn API and matched to the frozen intended set;
declarations alone must not be called observed compiler references.

The receipt includes `buildMethod="roslyn-direct-emit"`, `buildTaskCount`,
`emitInvoked`, `emitCompleted`, `actualEmitCount` (0 if rejected before Emit,
1 if invoked), `buildSucceeded`, errors
and diagnostics, `buildInProcess=true`, builder PID/creation FILETIME/image,
manifest SHA/run token, suite origin, per-phase QPCs, input hashes before/after,
compiler/observer/target role descriptors, and outputs:

These fields count the direct Roslyn Emit operation; this build does not use
`Add-Type`, and no `addTypeCompleted` field or implied Add-Type claim applies.

- `assembly`: path, SHA-256, byte count, name/version/MVID, entry-point metadata.
- `runtimeConfig`: path, SHA-256, byte count and fixed semantic contract.
- Explicit `depsPolicy` and any generated dependency artifact if the reviewed
  design later requires one; it cannot appear silently.

The checker loads the artifact only for the helper types and records actual
loaded identity. A build receipt may state that its in-process builder is
still running; it cannot claim a nonexistent separate compiler exit. The outer
later binds `BUILD_CLOSED`, the output hashes and the same checker identity to
its independent checker exit. The receipt is created fresh, flushed, closed
and hashed before a case starts. The outer records its `BUILD_CLOSED` receive
QPC and verifies that it precedes the first case origin; there is no additional
ACK handshake and no claim that the checker received an ACK. Compiler/API or
output failure ends the suite without selecting another build strategy.

## Per-case request and C# entry contract

Keep the V3 fixture request schema and fields used by the unchanged Node entry:
`fixture`, `mode`, `runRoot`, `repoRoot`, `entryPath`, `nodePath`, `launchToken`,
`sourceHashes`, `expectedMembers`, and `createdEpochMs`. Keep the existing
suite/build bindings `suiteRunRoot`, `manifestPath`, `manifestSha256`,
`runToken`, `assemblyPath`, `buildReceiptPath`, `buildReceiptSha256`,
`suiteOriginTimestamp`, `checkerPid` and `checkerCreationFileTime`.

Append `hostBinding` with schema
`lifeline-v3-cost-compiled-host-binding-v4`, `hostSpecSha256`, `runtimeConfigPath`,
`runtimeConfigSha256`, `assemblySha256`, fixed `entryPoint` and
`hostProtocolVersion=4`. The fixture tolerates these extra fields; the new
Main/checker require them. Existing V3 loaders must not accept a V4 manifest
as V3 admission. A V4 checker may parse the embedded V3 core report only when
the full V4 manifest/build/request tuple agrees.

After the dotnet host arguments, preserve the existing fixed application
argument names: `-NodePath`, `-EntryPath`, `-RepoRoot`, `-RunRoot`, `-RequestPath`,
`-LaunchToken`, `-OriginEpochMs`, `-OriginTimestamp`, `-TimestampFrequency`,
`-TotalRemainingMs`, `-TotalMs`, `-Mode`, `-Out`, `-AssemblyPath`,
`-BuildReceiptPath`, `-ExpectedBuildReceiptSha256`. Add
`-ExpectedManifestSha256`, `-ExpectedRequestSha256`, and `-RuntimeConfigPath` as
parent-validated anchors. Reject unknown/duplicate arguments, missing values,
invalid types/hex tokens and ambiguous JSON before dispatch.

The new Main must preserve this admission order and meaning:

1. Parse enough immutable clock/token information for an honest first event;
   record failures with unknown unavailable fields instead of invented zeros.
2. Verify supported Windows/platform/QPC and canonical paths. Acquire the same
   canonical-run mutex before the time-rejection gate so an active duplicate
   gets the specific ownership rejection. Abandoned ownership rejects. A
   duplicate does not create a Job, touch STOP, replace a report or terminate
   the active invocation.
3. Open request, manifest and build receipt with read-sharing leases; hash
   their held bytes; validate full mandatory typed fields and cross-bindings,
   exact run/case/output containment, tokens, builder identity and chronology.
   Reject duplicate JSON keys and missing booleans rather than defaulting them
   to false. Compare identity object values without relying on key order.
4. Hash every entry in the full union, enforcing canonical exact paths and
   both request-to-manifest equality and actual raw-byte SHA equality. Check
   the unchanged STOP before/after each item. No hash cache or earlier checker
   result substitutes for this invocation's check.
5. Verify compiler/observer provenance descriptors and active target host,
   runtime/corelib, executing assembly, config and declared references. Keep
   request/manifest/build/output read leases until completion. Reuse prior
   successful checks only as recorded values inside this same invocation,
   never across cases.
6. Populate unchanged `GuardianOptions`, retain actual progress state, and
   enter `Guardian.Run` only before STOP. The main thread owns all validation,
   file I/O and phase output. No new I/O is added to the deadline executor.

The current executable image is dotnet, whereas the managed entry image is
`guardian-v4.dll`; both are separately verified. C# startup does not depend on
SMA or PowerShell for parsing, hashing or lifecycle. Build-time PowerShell
dependencies still remain in the required identity/provenance maps.

## Evidence, leases and unchanged native lifecycle

Retain `GUARDIAN_PHASE` with original QPC, current QPC, frequency, elapsed,
phase/edge/detail and truthful root/resume/no-dispatch state. Use group-level
source-hash start/end, in-memory completed/current/max-item timing and a failure
snapshot. No per-file durable event flood. If killed before a snapshot, only
the last persisted group is known; source-sweep times are not pure hash times.
The first Main marker is sampled after host/CLR startup and before its own
serialization, so it is not an isolated CLR startup benchmark.

The new host phase sequence replaces separate cold DLL load with
`host-preflight`, `request`, `build-receipt`, `manifest`, `source-hash`,
`identity-roles`, `executing-image`, and `core-entry`. The reused core's own
entry/native-job/deadline/ready/root phases remain as emitted. Wire records
identify host v4 versus embedded core v3; no old load gate is reported passed.

Preserve the sole noninheritable Job handle, KILL_ON_JOB_CLOSE and no breakaway,
atomic `PROC_THREAD_ATTRIBUTE_JOB_LIST` creation of the suspended root, stdio
handle allowlist, ACK_READY/ACK_ROOT/ACK_TREE, fixed-tree member identity and
held-handle proof, one-way admission closure and late syscall abort semantics.
The checker remains outside the Job and receives no Job handle. Closing the
guardian's last handle must retain the same role in abrupt-death cases.

All stdout records are untrusted observations until token/origin/path/schema
checks pass. The independent checker keeps the append-only sequence/previous
hash/record hash journal and flushes durable records. The unchanged core writes
its fresh receipt before REPORT_CLOSED. The checker preserves failure evidence
and writes CASE_CLOSED only after its own result is flushed and closed; the
outer records independent reception and final producer exits.

Before disposing any guardian/member witness or releasing its execution-file
leases, persist bounded Wait/signaled/exit-code evidence. Preserve the existing
wait through original case +5500 ms. An UNKNOWN exit must neither dispose
timer/witness/leases nor cancel the original +5000 ms fallback. If exit remains
unknown at the bounded wait, seal explicit UNKNOWN and FAIL, retain all held
resources in the checker under `FAIL_SAFE_HOLD`, and hand final process cleanup
to the outer's unchanged original +55000 ms deadline. Any later cleanup
observation belongs to a separate suite-journal record; it must not modify the
sealed case. Preserve per-call immutable `TerminateObserved` results, the
original native error captured before subsequent waits, and distinct attempted
versus accepted termination. A natural exit, accepted forced termination and
timer fallback remain different outcomes. Unknown exit cannot be converted
into success or repaired by a later PID snapshot.

## Admission limits, risks and implementation boundary

The five synthetic scenario requirements remain those of the frozen V3
protocol. They have not yet been exercised by this host. A later gate must
separately observe single compilation, actual selected runtime/helper loading,
normal lifecycle, blocked auxiliary work/deadline isolation, active duplicate,
before/after-resume guardian death, rejection-table behavior and all exit/close
boundaries. Preparation or compilation success alone cannot satisfy them.

Removing interpreted entry work might recover time observed in V3 r1, but the
new native host/CLR still starts cold, all 183 old files remain checked, and the
new target closure adds files/bytes. Startup, SHA/file reading and scheduling
may still exceed STOP. No speedup or two-second admission result is claimed.
Additional trusted launch artifacts, role-separated runtime identities and
the net10-checker/net8-artifact interaction are material new obligations.

Implementation starts only after independent design review. Proposed ownership:
this agent writes only the new Main and runtimeconfig template; training writes
the new checker/build/host-spawn path; root writes preparation and outer; the
independent reviewer audits their complete binding. This draft does not
authorize execution. All new files/inputs must be frozen before any separately
authorized unique gate, and failed evidence is never rewritten.

Even a future full synthetic PASS does not admit a real cost probe, the pending
real continuation units, calibration, teacher qualification, new training or
AI/product promotion. Real interrupted-worker/checkpoint continuation still
needs its separately reviewed integration and actual recovery evidence.
