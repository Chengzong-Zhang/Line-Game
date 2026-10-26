# V3 Job deadline mechanism: one shared build and five bounded cases

Status: **FROZEN FOR UNIQUE V3 R1 SYNTHETIC GATE / PRE-EXECUTION**.
All v1/v2 sources, protocols and receipts remain unchanged. A reviewed new
manifest must freeze this protocol before one separately authorized run.
This document does not authorize compilation, tests, cost probes or training.

## Question and scope

V2 r1 failed its first case before `Guardian.Run` or controlled dispatch.
Its shared admission error did not identify startup/hash/compile progress;
its failed cleanup lacked a saved held-handle exit result. V3 explicitly
changes the workflow to one suite-owned build, then fresh guardian processes
loading that suite's fixed DLL. It does not claim a V2 cold-source-compilation
case has passed. "Cold" refers only to a new process without the guardian
type already loaded, not cold machine, disk or OS caches. No implicit warmup,
old DLL reuse, retry, budget refund or deadline change is permitted.

This is mechanism-only. Even a future PASS does not admit a real cost probe,
the 16 continuation units, training, strength promotion or product changes.
V1 prepare continues rejecting newer receipts; integration is a later,
separately bound decision. The v1 r2's 14 successful business subchecks and
the real-core short-recovery PASS retain their original scope and are not
rerun here. No game/model/teacher/trajectory data is loaded in these cases.

## Immutable suite clock and unique build

The uncompiled outer wrapper starts its monotonic clock before preflight and
checker launch. It retains the checker process handle, terminates its owned
tree at original +55,000 ms if needed, and retains the original 60,000 ms
total limit. Outer intervention always means FAIL. The checker receives the
original absolute deadline; build, source/request preparation and reporting
all consume it. No READY, build return or cleanup rebases any clock.

Static preparation binds fresh top-level run `R`, unique 64-hex `runToken`,
source/compiler maps and build specification. It uses only file/PE metadata
reads, with no compiler, fixture or version subprocess. Checker RunRoot is
exactly `R/cases`; suiteRunRoot is `R`. Build paths are fixed to
`R/build/guardian-v3.dll` and `R/build/build-receipt.json`; that build directory
must not already exist. Existing or incomplete runs cannot be reused.

At most one build invokes `Add-Type -Path <source> -OutputAssembly <fresh DLL>
-OutputType Library -ReferencedAssemblies <explicit list> -CompilerOptions
<fixed options>`. Roslyn runs inside the current checker PowerShell process;
there is no external `csc.exe` or invented compiler-child exit. The receipt
separates `addTypeInvoked`, `addTypeCompleted`, `assemblyLoaded` and actual
invocation `buildCount` (0 or 1). A rejection before the call cannot claim
one completed compilation. Loading the emitted DLL is not another compile.

The contract is Windows X64, C# 12.0, Library, and ordered options
`/optimize+`, `/deterministic+`, `/platform:x64`, `/unsafe-`,
`/langversion:12.0`, `/nullable:disable`. The explicit references are all
`.dll` files in the exact PowerShell `ref` directory, ordinally sorted.
Each reference path, raw SHA256, assembly version and MVID is frozen.
Compiler inputs also include System.Management.Automation, CodeAnalysis,
CodeAnalysis.CSharp, System.Private.CoreLib, System.Reflection.Metadata and
System.Collections.Immutable DLLs. They appear in compilerInputs and the
full sourceHashes map, alongside the exact PowerShell/Node executables.

The selected compiler/runtime files and complete explicit reference inputs
are bound. The gate assumes implementation-derived/default references follow
that frozen SMA/Roslyn implementation and declared runtime; this is not proof
of a complete native CLR/JIT or all-loaded-dependencies closure. Internal Roslyn
`Compilation.References` is not individually observed;
`internalCompilationReferencesObserved=false` is retained. No second compile
is introduced to inspect it. Post-build checks rehash all compiler inputs and
source, then match loaded SMA/Roslyn locations and MVIDs to the manifest.

The build receipt binds source, manifest, run/token, exact compiler/reference
options, runtime/architecture, DLL path/hash/size/name/version/MVID, checker
PID plus creation FILETIME, suite origin, start/end times and diagnostics.
`buildInProcess=true`; builder exitProof is
`same-checker-process-still-running`, with actual checker exit observed later
by the outer wrapper. BUILD_CLOSED follows flush and close. The independent
outer must observe exactly one successful build close before any case starts.
Build failure stops the suite, preserving its evidence without another call.

## Case clocks and unchanged native mechanism

Each case origin is immediately before its first guardian spawn. Startup,
all identity checks, receipt/source/runtime/DLL checks, loading, handshakes,
execution, cleanup and report close consume this original case envelope.

| Boundary | Original case time |
| --- | --- |
| Admission closes; cooperative STOP request | 2,000 ms |
| Dedicated thread starts forced Job termination | target 4,000 ms; observed call in `[4000,5000)` |
| Independent observer fallback on exact live guardian | target 5,000 ms |
| Required exits and externally received case close | strictly below 6,000 ms |

Suite limit remains 60,000 ms with outer kill at 55,000 ms. Starting a case
requires its full six-second window plus a 3,000 ms final-report reserve.
Exactly five cases are planned, with no retries or extensions. No hypothetical
real-mode schedule is implemented or admitted.

Each guardian verifies request/Node/argv/token/path identity, complete source
map, current suite manifest/build receipt, compiler/runtime and DLL identity.
No identity check is removed for speed. Build end precedes case origin;
request binds checker PID/creation identity and suite QPC. Read-sharing
leases protect the request/receipt/DLL during use. The guardian rejects a
preloaded guardian type and never invokes a compiler.

The sole persistent Job handle belongs to the guardian, is non-inheritable,
sets KILL_ON_JOB_CLOSE, and allows no breakaway. Node root creation is
suspended and atomically assigned through STARTUPINFOEX/JOB_LIST; no
create-then-assign fallback exists. Verify exact image, FILETIME, handle and
membership. Only required stdio handles inherit; detached/new-group fixture
descendants remain Job members. No observer or child owns a Job handle.

READY needs ACK_READY; ROOT_BOUND needs an independent verified process
handle before ACK_ROOT and Resume. Every fixed-tree handle and ready record
must be bound before ACK_TREE; host death waits for TREE_OBSERVED. Closing
admission is irreversible. No new Create/Resume call starts afterwards;
an in-flight native call returning late records late-return state, separates
entryResumed from resumeAccepted, aborts the Job and fails. User-mode checks
and syscalls are not claimed wall-clock atomic. The dedicated deadline thread
does no hashing, discovery, file/report work, output/pipe drains or audit locks.

## Failure-safe held-handle evidence

The checker retains exact guardian spawn SafeHandles and independent
HandleWitness objects, plus witnesses for every expected fixture process.
Its independent guardian timer is armed before output/audit work. Wait/kill
operations use held handles, not reopened bare PIDs or final PID snapshots.

Each TerminateObserved call returns a distinct immutable observation:
native attempt/success, original immediately captured Win32 error,
pre-call/post-failure signaled state, wait errors, code and timestamps.
Persist that object without replacing its error with a later wait's result.
Also preserve the timer's full termination observation. Fired=false alone
does not prove no native attempt. Passing primary/duplicate/negative paths
require NativeCallAttempted not true, no timer error and no success flag.

Success and failure paths persist actual wait result, signaled state, exit
code when available, time and error before disposing handles. Setup rejection
cannot skip this. Failed termination followed by observed exit records both
facts. Missing exit evidence is UNKNOWN and always FAIL. Host-death injection
is distinct from failure cleanup; PASS cannot depend on failure-cleanup kills.

On failure retain timers/witnesses and observe within original case +5,500 ms.
Do not cancel the +5-second fallback early after a failed kill. If exit stays
unknown, seal the failed case and unknown proof, start no further cases, and
keep the checker alive with witnesses/timers for the original outer +55-second
owned-tree fail-safe. This is failure cleanup outside case acceptance, not a
new case budget or a six-second PASS. The summary marks the hold explicitly;
the suite's original 60 seconds remains the final limit.

Once a case result closes, its journal chain and result are immutable.
Subsequent cleanup observations go only to a separate suite-cleanup journal,
bound to the closed case's final hash. Later exit cannot replace UNKNOWN in
the closed result or upgrade its FAIL. Timely normal/stress success additionally
requires Job active count zero and all fixed held handles signaled. Completion
messages are hints. Host-death evidence covers only the acknowledged fixed
fixture tree, not arbitrary descendants or universal real-time behavior.

## Five fixed cases

| Case | Required observations |
| --- | --- |
| 01-normal | New guardian loads the unique suite DLL, binds/Resumes one root, saves three sealed counter steps and exits naturally. Require no forced kill, Job empty, all held exits, guardian report/exit and externally received case close below six seconds. |
| 02-stress | Fixed root/child/grandchild with detached groups retains Job membership, saves one prefix and blocks synchronously with Atomics.wait. Audit and STOP-handler threads enter fixed 7,000 ms sleeps and remain incomplete at cleanup. Active duplicate rejects its mutex without ownership/dispatch/STOP. Require full tree ACKs, Job kill call in `[4000,5000)`, Job empty, held exits and timely reports. |
| 03-host-before-resume | Independently bind suspended root after ROOT_BOUND; send no ACK_ROOT. Native guardian termination must actually succeed. Last Job-handle closure ends the suspended root; no ready/counter work, and held exits are recorded. |
| 04-host-after-resume | Bind complete tree/ready records and one prefix; send ACK_TREE, receive TREE_OBSERVED, then actually terminate guardian. All acknowledged handles must exit under the original case limit; no completed outcome is invented. |
| 05-admission-rejections | Three fresh rows inside one unchanged six-second case: request source hash differs from frozen manifest; wrong launch-token argument; existing output. Require exact corresponding reason, zero controlled dispatch/STOP, unchanged existing bytes and independent guardian exit. |

Negative reasons are exactly `Request source hash differs from frozen manifest:
<exact entry path>`, `Controlled request identity differs`, and
`Fresh guardian receipt required`. A generic time rejection cannot substitute.
No synthetic native-capability throw is represented as Windows ABI testing.
The slow-handler sleeps establish logical isolation only, not actual
filesystem faults or every blocking I/O condition.

## Phase records, report observation and admission

Build records mark preparation and the unique Add-Type call/return. Guardian
records distinguish script entry, preflight, request/build receipt, manifest,
source sweep, runtime identity, DLL hash/load and native entry. Script entry
is not OS spawn; external spawn-to-first-marker time is separate. The source
sweep checks every item but emits group-level start/end events; in-memory
current-item/progress details may be included in a caught failure. A forced
kill cannot establish progress never persisted. Phase/audit records stay
outside the deadline thread and cannot extend its clock.

Normal/stress guardian REPORT_CLOSED follows flush/close and is observed
alongside guardian held exit. Host-death cases deliberately lack guardian
final reports. Every observer case result closes before CASE_CLOSED carrying
original QPC; outer receipt must be below original case +6,000 ms. Suite
SUITE_CLOSED and checker exit are observed under the original 60 seconds.
The outer records its own final close separately. Pre-write timestamps,
late postmortem evidence or later snapshots cannot substitute for these gates.

The manifest binds all prepare/outer/checker/guardian/fixture sources,
protocol, static review, source copies, host/compiler identities, build spec,
token, fresh paths and clocks. DLL/build trees remain local; compact receipts
are versionable. Preserve failures and incomplete trailing files. No source,
hash or frozen protocol is edited to accommodate a failed run. Independent
review distinguishes build success, actual native coverage, timing, exit
proof and report closure; static checks, a build or partial case set cannot
become a five-case PASS. Real-cost/training/promotion flags remain false.
