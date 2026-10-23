# V4 compiled guardian host: independent design review

Status: **SUFFICIENT_FOR_SCOPED_IMPLEMENTATION / NO_REMAINING_DESIGN_MUST_FIX / NOT EXECUTION ADMISSION**.
Reviewer: `multiplayer_data`. Date: 2026-10-23.

The reviewed design is `v3-cost-compiled-host-v4-design-draft.md`, SHA256
`4331d42eb4efc018ca2736cb1bdb54922e08ab3a5cbbddf9d5ed35d10929f017`.
It is sufficiently concrete to implement new V4 files within the stated
ownership boundaries. This review does not authorize preparation execution,
compilation, source syntax checks, fixtures, models, games, cost probes or
training. New implementation bytes require their own final static review
before freezing any separately authorized unique gate.

## Reviewed evidence and unchanged inputs

The reviewer read the frozen V3 guardian/checker contract and the new design,
coordinated the startup-trust and field contracts with the owners, and read
the final corrections. No candidate host or compiler was launched. Selected
host availability is supported by the team's read-only local inventory, not
an observed successful process startup or target-runtime load.

| Bound input | SHA256 |
| --- | --- |
| Unchanged `v3-cost-job-guardian-v3.cs` | `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97` |
| Unchanged `v3-cost-job-controlled-entry-v3.mjs` | `4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a` |
| Frozen `v3-cost-job-deadline-v3-protocol.md` | `8eaddc2aeff6b305e030f3dfa23fe16c450b97f108c84479ff6679f1184153fc` |
| V3 r1 manifest, defining the retained 183-input baseline | `da87184aa3040488a5a9e2aee7a738033a3cd404da34d0adcb843187f814d0c0` |
| V3 r1 independent evidence audit | `77ef3057fc9d5c87b9afdae4097b389fe1ced54a2d4bc1271918f1f3b9a7c34f` |

V3 r1 remains a failed first-case admission: the fresh PowerShell guardian
stopped during its source sweep, after 156 of 183 identities, before its DLL
load or native Job lifecycle. One successful shared build and successful
failed-case termination do not establish any passed lifecycle case. V4 is a
new measurement contract; it cannot retroactively change that evidence.

## Why original core reuse is supported

The existing core can be compiled from its unchanged source together with a
new C# Main into one console DLL. `GuardianOptions.AssemblyPath` can identify
that DLL while preserving the core's existing assembly-location check. Its
namespace, fixed V3 Node entry path, native declarations, Job creation, clocks,
ACK protocol and report serialization remain unchanged. The Node fixture also
remains byte-identical. There is no need to rename or rewrite native code for
this migration.

The new manifest/build/host binding is V4, whereas the embedded fixture request
and core report retain their V3 schemas. A V4 checker must require the complete
current V4 manifest/build/request tuple before accepting an embedded report.
Keeping the inner schema does not permit accepting an old V3 run receipt.

The console assembly already contains the core type before Main's checks.
The design correctly withdraws V3's separate cold DLL-load/type-not-present
claim. The supported replacement is a fresh managed OS process, parent-verified
execution artifacts, a pinned entry point, and no call to `Guardian.Run` until
admission succeeds. The checker may load helper types without invoking Main
or guardian preflight. The new Main must have no effectful module or static
initializer that silently acts as a warm-up or dispatch path.

## Startup trust and host selection

The proposed local host is the absolute installed `dotnet.exe`, selected
hostfxr 8.0.21 and framework `Microsoft.NETCore.App` 8.0.21. The known installed
version lists also contain 6.0.16. Fixed `net8.0`, version 8.0.21,
`rollForward=Disable` and `applyPatches=false` constrain framework selection;
they do not by themselves prove hostfxr selection. The design additionally
freezes the selection inventory, selected host files, runtime files and
effective resolver environment, then records actual selected modules before
controlled Node admission.

Crucially, trust in the compiled entry comes from the already bound parent.
The parent starts the case clock, opens required execution files with read
leases, hashes those same held streams, validates their current-run build
bindings, and only then spawns the exact host. It holds leases through the
independently observed guardian exit. Hashing a path and acquiring a lease
later would leave the wrong ordering and is not this design. A Main self-hash
or loaded-module check is only a subsequent consistency check; it cannot
authorize code that has already executed.

This is the declared local, non-hostile-update drift boundary. It does not
claim a complete Windows/native dependency universe or protection against
arbitrary concurrent installation or filesystem attacks. The selected target
directory's 184 files and the 168 managed implementation assemblies used as
references are distinct sets. The latter are not an SDK reference pack, and
their optional facade references do not prove an entirely installed runtime
dependency graph.

Compiler and observer runtime remain separate .NET 10 roles; the target is
.NET 8. The compiler/observer process image remains the frozen PowerShell
image, while the guardian witness must verify the frozen dotnet image.
Actual target CoreLib is compared with the target descriptor, not the
retained compiler CoreLib. The environment contract must explicitly state
allowed resolver settings and exclude unapproved startup hooks, additional
dependencies, shared stores, profiler injection and resolver overrides.

## Identity and build contracts that implementation must preserve

All 183 old paths and hashes remain mandatory. New active sources, host files
and target-runtime identities are added to the union. Classification as
retained provenance does not exempt any old path from per-case hashing.
Progress counts must describe the full union; checking the baseline alone is
not completion. Every source-map value must match both the frozen manifest and
the actual file bytes, with original admission checks before and after each
item. No earlier case or parent result substitutes for the new process's
complete check.

The manifest's `hostSpecJson` has one producer: preparation. Its original UTF-8
string bytes determine `hostSpecSha256`. Consumers strictly parse that string,
reject duplicate keys, missing fields or wrong types, and compare it
structurally with `hostSpec`; array order and scalar types remain significant.
Consumers must not reserialize objects to calculate the hash. Build/request
bindings carry that same hash with the current manifest SHA and run token.

Direct Roslyn emission is a new build method. The fixed core and new Main form
two source inputs to one console-assembly Emit, with explicit options,
references, assembly name and entry-point selection. Receipts distinguish
`emitInvoked`, `emitCompleted`, `actualEmitCount` and build success. They must
not report Add-Type use or invent a separate compiler process. Actual observed
Roslyn references and entry point must be distinguished from declarations.
Fresh DLL/config bytes, identities, diagnostics and pre/post input hashes bind
the build; no second compilation is hidden in helper initialization.

The parent may bind the request's raw bytes, but deliberately invalid request
semantics and active-duplicate ownership must still reach Main. Moving those
rejections to the parent would change the five-case coverage. Main retains
the exact-run mutex before time rejection, specific negative causes,
zero-dispatch rejection and unchanged existing-output bytes.

## Clocks, native lifecycle and failure evidence

The new parent bootstrap checks occur after the original case origin, not
outside its measured window. The suite remains 60 seconds with its original
55-second outer cleanup; each case keeps 2/4/5/6 seconds and the suite's
three-second final reserve. No build/load/ACK rebases a clock. The outer checks
the actual BUILD_CLOSED reception QPC against case origin; it does not invent
a build ACK protocol.

The unchanged native core retains atomic suspended root creation in the Job,
the sole noninheritable KILL_ON_JOB_CLOSE handle, no breakaway, stdio handle
allowlist, exact process identities and ACK_READY/ROOT/TREE ordering. Deadline
work remains isolated from validation, hashing, journals and output. A syscall
returning after admission closes remains an explicit late-return failure.

The final design repairs two ambiguities found during this review:

1. UNKNOWN exit does not permit disposing timers, witnesses or execution-file
   leases after merely recording FAIL. The original bounded wait through case
   +5500 ms, still-armed +5000 ms fallback and FAIL_SAFE_HOLD remain. The
   original outer +55000 ms handles final cleanup. Late observations go to a
   separate suite journal without rewriting sealed case evidence.
2. BUILD_CLOSED has an independently received timestamp, not an additional
   unimplemented acknowledgement. A receipt closure or producer timestamp
   alone does not prove the outer received it before the next case started.

Per-call termination observations preserve native attempts, acceptance,
original errors and later held-handle exits separately. Forced cleanup cannot
be called natural completion, and no later PID snapshot repairs UNKNOWN.

## Decision and remaining evidence boundary

There are no remaining design must-fix items in the reviewed draft. Root may
coordinate implementation of the listed new preparer, outer, checker, Main
and config template. The final implementation review must verify the concrete
field schemas, exact host/environment selection, lease ordering, role-specific
process checks, unchanged original core bytes, negative coverage and retained
failure paths before any manifest is frozen.

Successful ConsoleApplication Emit, actual hostfxr/framework selection,
net10-observer loading of the net8-targeted helper, complete five-case native
coverage and timing are all still unverified. The design gives no speedup,
two-second admission, universal deadline or mechanism-PASS claim. Real cost,
continuation units, calibration, teacher qualification, training and product
promotion remain outside this design admission.
