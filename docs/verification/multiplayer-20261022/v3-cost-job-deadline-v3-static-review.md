# V3 Job deadline: independent static review

Status: **STATIC_REVIEW_COMPLETE / NO_REMAINING_MUST_FIX / NO EXECUTION**.
Reviewer: `multiplayer_data`. Date: 2026-10-23.

This new review does not change V2 source, protocol, failed receipts or its
accepted independent audit. Only this V3 review document may be edited by the
reviewer. No compiler, fixture, game or model is invoked during static review.

## Evidence that motivates the change

V2 r1 rejected the first normal case before `Guardian.Run`: the original
admission limit was already past. The common error text did not identify
which preparation phase consumed that time. Its failure report closed on
time, but the guardian's held-handle exit time remained null and the failure
cleanup reported `TerminateProcess failed; Win32=0`. Four cases never ran.
The unchanged V2 independent audit is SHA256
`c7d7efde7c6adadf90c7c369b409ba59ece56f2ce9d5e62f7504f123c15ba5a3`.

V3 implements compiling the C# helper once within the original suite envelope,
then starting each guardian as a fresh process that validates and loads the
bound DLL. This changes the measurement boundary. It does not pass or repair
the V2 question, which charged each guardian's source compilation to its case.
The shared build, source checks and build-receipt close consume the unchanged
60-second suite budget. Each case retains its unique original 2/4/5/6-second
schedule; its fresh process startup, full identity checks, DLL load and READY
handshake consume that case budget. No case clock is rebased after load.

"Cold" means a fresh guardian process without a separate warm-up invocation.
It does not mean cold OS disk caches or a freshly booted machine: shared build
and earlier cases may have populated filesystem caches. All observed timing
must use this narrower description.

## Minimal sufficient shared-build receipt contract

The concrete names can follow the implementer's API. The following semantic
fields must be explicit and checked; missing values are unknown, never a
successful implicit default.

| Group | Required binding |
| --- | --- |
| Receipt identity | Schema/version, mechanism-only scope, fresh canonical run, source-manifest SHA256, build id, one allowed source-compilation attempt and no resume/retry |
| Original clock | Original suite QPC origin/frequency and epoch deadline; build start, source-check completion, compilation start/end, output-check completion and receipt-close observations against that unchanged origin |
| Compiler process | The actual compiler host's held PID/creation FILETIME, canonical PowerShell image and SHA256, PowerShell version, process architecture and OS architecture |
| Compiler implementation | In-process Roslyn, not an invented `csc.exe` child; exact loaded `Microsoft.CodeAnalysis`, `Microsoft.CodeAnalysis.CSharp` and `System.Management.Automation` implementation paths/hashes/assembly identities, plus the selected runtime identity |
| Runtime | Declared CLR version/process runtime and architecture, CoreLib identity and six selected compiler/runtime DLL identities; this is not observation of the complete native CLR/JIT or all-loaded-dependency closure |
| Source inputs | Exact C# source canonical path and raw bytes SHA256; frozen builder/checker source and complete source-manifest binding; source decoding remains behavior of the frozen Add-Type implementation |
| Metadata references | Complete explicit reference-input set: canonical path, SHA256 and assembly identity for each reference; distinguish it from an observed internal Roslyn reference collection and bind the compiler implementation responsible for any implicit handling |
| Effective options | Exact explicit output kind, target platform/architecture, language, optimization, unsafe/nullable/determinism and other supplied options; any remaining defaults are implementation-derived from the frozen compiler, not falsely reported as internally observed values |
| Output | Fresh canonical DLL path, raw SHA256 and byte size, assembly/module identity, compiler return/diagnostics, then readable output verification and identity-matched load; the durable receipt closes before BUILD_CLOSED |
| Closure verification | The actual source/compiler/reference identities used before compilation, post-build revalidation, exact generated-output identity, and a receipt-close event; the outer layer retains independent suite deadline/exit authority |

For `Add-Type`, recording command arguments alone does not establish an
observed internal reference collection or effective compiler-option object.
The selected minimal interface supplies every DLL from the frozen PowerShell
`ref` directory explicitly and binds the six selected compiler/runtime DLLs,
including the Add-Type implementation. Its
`internalCompilationReferencesObserved=false` is a required evidence boundary.
This is a reproducible explicit-input/compiler binding, not instrumentation
of Roslyn's internal collection. It must not claim an external compiler
executable was used when compilation ran inside PowerShell. No SDK version
should be invented when the embedded compiler, rather than an SDK process,
did the work. A second compilation is not required merely to inspect internals.

The compiled helper must not run another source compilation in each guardian.
Every guardian verifies the frozen build receipt and corresponding source,
compiler/runtime/reference/output identities required by the protocol, then
loads the exact output. Hash and load are distinct observable phases. Failure
or elapsed admission time must stop before root creation, without replacing
expected hashes or silently compiling a substitute DLL.

## Failure evidence and timing requirements

1. Capture the original `TerminateProcess` error immediately after that
   native call returns false, before any further wait or P/Invoke. Distinguish
   already signaled, native termination accepted, native failure followed by
   observed exit, and native failure with an unexited or unknown target.
   A later wait error must not replace the original termination error.
2. Return an immutable result for the particular termination call, including
   requested exit code, call/observation QPC, original error and signaled
   observations. A shared `LastTermination` read after a boolean call can race
   with the timer or cleanup thread; a detailed per-call return or equivalent
   call identity is needed for reliable attribution.
3. Failure cleanup uses retained exact handles. Before Dispose, perform a
   bounded wait charged to the original deadline, persist its result and
   observation time, and record exit code only after signaled. A timeout or
   wait failure remains explicitly unknown/failed. Closing a handle or later
   listing zero relevant PIDs is not a substitute for an exit observation.
4. Store every attempted cleanup and result before losing its handle. The
   observer timer and explicit failure cleanup are separate causes. A case
   requiring unplanned observer cleanup cannot become a mechanism PASS.
5. Record start/end/failure phase markers for guardian script entry, each
   relevant source/hash group, build-receipt validation, DLL verification,
   DLL load, admission and READY. Include original origin, emitter QPC and
   phase identity; retain the external receive timestamp separately. An
   absent end marker is an incomplete phase, not zero duration.
6. Markers, journal writes, identity checks and report serialization must
   remain outside the dedicated deadline thread and cannot hold its locks.
   The observer fallback must be armed before slow audit/output handling.
   The fixed Job tree remains independently bound before host-death tests.

## Completed implementation review

The reviewer read the six implementation files and the V3 protocol below.
This was manual static inspection plus raw file hashes only: no syntax-parser
invocation against these sources, compilation, fixture, model, game or test
execution. This document is the only file changed by the reviewer during this
V3 review. The implementation owners made the corrections described below.

| Reviewed implementation | SHA256 |
| --- | --- |
| `web/tools/experiments/prepare-v3-cost-job-deadline-v3.ps1` | `8b618997974af29d050a4742af7726250ec98ff33ff9a3d6b0554ed6a0d2676a` |
| `web/tools/experiments/run-v3-cost-job-deadline-gate-v3.ps1` | `88c1e9e764d2ae233b5dc58324422bdb83745e1c888e1cc5b42be9d7d8f73eb6` |
| `web/tools/experiments/v3-cost-job-controlled-entry-v3.mjs` | `4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a` |
| `web/tools/experiments/verify-v3-cost-job-deadline-v3.ps1` | `37d875030cc0f5a0cf9eeade31cf6905c0c2e62c6be5ffafd4259a6251f2b9d8` |
| `web/tools/experiments/v3-cost-job-guardian-v3.cs` | `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97` |
| `web/tools/experiments/v3-cost-job-guardian-v3.ps1` | `cf81c0afc9121facda32ef7396ca29dcc80720f8c8edf1d2eaf03b9dcece0a5c` |

Protocol reviewed: `v3-cost-job-deadline-v3-protocol.md`, SHA256
`8182afcb46f23fb41fceac8765f46a578b5a3ccccd41d3cbc73e75522a7a6e6e`.
Its pre-execution draft label is not a frozen execution manifest. Root may
freeze its status and exact final bytes with the run manifest; a substantive
change to this contract or the implementation requires a new review.

Resolved findings and verified static bindings:

1. Suite identity and paths agree: manifest run `R`, checker cases `R/cases`,
   build `R/build`, one frozen 64-hex run token, exact running PowerShell image,
   and C# 12.0 options. Preparation reads metadata and hashes; it never compiles.
2. The checker has one Add-Type call. `addTypeInvoked` and `buildCount` distinguish
   a build task from zero or one actual compiler invocation. Success also
   requires compiler return, matching post-build inputs and DLL load. Outer
   binds the receipt to its held checker PID/creation FILETIME and exact DLL.
3. Preparation, compiler call/return, post-build input checks, output checks and
   output load have separate QPC phase records. Guardian hash checks use group
   markers while retaining every item check. Unpersisted in-memory progress
   after a forced kill remains unknown. Markers do not run on the Job deadline
   thread, and fallback is armed before observer journal/output work.
4. Request, manifest, build receipt and DLL read-sharing leases remain open
   through guardian Run. A fresh guardian validates and loads the current
   build and never compiles a substitute. Per-case original clocks and native
   admission/Job/observer limits remain unchanged.
5. TerminateObserved captures the original native error before a later wait,
   returns a distinct immutable result, and distinguishes precheck wait failure.
   The checker persists the returned call result. Timer Fired is not used as
   proof of no attempt: successful cases also reject any native fallback attempt
   or fallback error. Post-entry exceptions retain known created/resumed state.
6. Failure cleanup persists bounded held-handle exit or UNKNOWN observations.
   It does not dispose unknown guardian or member witnesses or cancel the only
   pending fallback. A remaining UNKNOWN stops later cases, leaves the failed
   case unchanged, and holds the checker for the original outer +55-second
   fail-safe. Late cleanup cannot count as a below-six-second case success.
7. After CASE_CLOSED, further cleanup goes to `suite-cleanup.ndjson`, linked to
   the already sealed case journal hash. The closed result and case chain are
   not appended or rewritten. A later observed exit cannot upgrade that FAIL.
8. Each admission-negative row requires its specific cause; an elapsed-time
   rejection cannot satisfy source-hash, token or existing-output negatives.
   The synthetic controlled entry contains no game/model import.

No remaining must-fix was identified in these reviewed bytes. This conclusion
allows root alone to perform the already scoped one fresh, frozen synthetic
V3 gate under the original 60-second envelope. It is not a compile check,
Windows ABI check, timing result, process-exit proof or mechanism PASS. Missing
receipts, partial cases, native failures, admission overruns or outer fallback
must remain explicit failures, without retry or changing the frozen evidence.

Even a future V3 mechanism PASS does not admit a real cost probe, sixteen
continuation units, training, strength claims or production changes. V1/V2
results remain unchanged and cannot be combined with unexecuted V3 cases.
