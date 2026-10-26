# V3 Job deadline v3 r1: independent static failure analysis

Status: **FAIL retained; read-only execution-evidence analysis**. The unique run
is `local_artifacts/multiplayer-20261023/v3-cost-job-deadline-v3-r1`. This review
reads its receipts, journal and frozen sources; it does not execute, import,
compile, time, retry, resume or modify the mechanism. Only this new document is
written. Eight frozen source/protocol/review copies and their current originals
matched the manifest hashes during the review.

## Result and execution boundary

One shared compilation succeeded inside the suite. The separate `01-normal`
guardian then exhausted its original two-second admission window during its
source-identity sweep, after completing 156 of 183 entries. It rejected the
invocation before loading the guardian assembly or calling `Guardian.Run`.
The failed case closed; the remaining four cases were not attempted. The
original 2/4/5/6-second schedule was not extended.

The build receipt records `buildCount: 1`, `addTypeCompleted: true`,
`assemblyLoaded: true`, `buildSucceeded: true`, no warning/error, and a 37,888-byte
DLL. The outer receipt records one `BUILD_CLOSED`,
`actualCompilationInvocations: 1`, and the same source/DLL/build identities.
The in-process builder was checker PID 85868, creation FILETIME
`134372226669933539`. The outer independently observed that checker exit with
code 1 at outer +8751.3531 ms. This closes the recorded builder identity; no
separate compiler process exit is invented.

Compilation and loading occurred in the checker. They did **not** occur in
the independent guardian process. The checker did execute the compiled
`HandleWitness` path, including failure cleanup. Saying that no native code
ran anywhere would therefore be inaccurate. The unexecuted portion was the
guardian's native Job/root lifecycle under `Guardian.Run`.

## Recorded case phases

The original case QPC is `3568542492866`, frequency 10,000,000. Times below are
relative to that origin. Guardian event timestamps, observer receipt times and
journal append times are different measurements.

| Guardian phase/event | Guardian timestamp, ms | Observer receipt, ms | Supported interpretation |
| --- | ---: | ---: | --- |
| First `script-startup/end` marker | 737.7671 | 1009.6777 | First script-side timestamp; it is sampled before this marker is serialized/flushed. |
| `preflight/start` | 984.2745 | 1023.2158 | Preflight starts after the first marker call has returned. |
| `preflight/end` | 1138.6996 | 1143.8465 | This phase's validation and mutex path completed. |
| `request/start` | 1139.5422 | 1149.6485 | Request phase entered. |
| `request/end` | 1239.6036 | 1248.5549 | Locked request read/hash and request bindings completed. |
| `build-receipt/start` | 1240.3937 | 1255.3802 | Build-receipt phase entered. |
| `build-receipt/end` | 1300.2273 | 1307.6381 | Receipt hash, run/build identity and chronology checks completed. |
| `manifest/start` | 1301.2632 | 1315.7059 | Manifest phase entered. |
| `manifest/end` | 1352.8101 | 1363.5152 | Manifest read/bindings and source-map structure checks completed. |
| `source-hash/start` | 1353.4161 | 1369.2667 | The 183-entry sweep began; zero entries were completed at this marker. |
| `GUARDIAN_SETUP_REJECTED`, `source-hash/item-end` | 2021.0369 | 2035.8004 | The post-item admission check rejected after entry 156 completed. |

The spawn/identity/timer binding was journaled separately at case +93.6849 ms.
That is after the checker obtained the guardian's verified process handle and
armed the fallback; it is not a precise native spawn timestamp.

The first marker is not a dedicated measurement of PowerShell initialization.
The origin-to-marker interval includes the checker's launch setup, process
startup, script parsing/initialization and reaching the timestamp call. The
246.5074 ms between that marker's timestamp and `preflight/start` includes the
first marker's object construction, JSON serialization, stdout write/flush,
the following function invocation and scheduling. The sources do not subdivide
these operations, so neither interval can be attributed wholly to one runtime
component, disk I/O, JIT compilation, or pipe blocking.

Similarly, the marker differences of 154.4251 ms for preflight, 100.0614 ms for
request, 59.8336 ms for the build receipt and 51.5469 ms for the manifest are
phase intervals. They include their start-marker handling and surrounding
script execution; they are not isolated primitive benchmarks. By the
`source-hash/start` timestamp, only about 646.6 ms remained until STOP, with
additional identity/load/entry work still required afterward.

## Exact source-sweep stopping point

The saved rejection contains:

- `phase: source-hash`, `edge: item-end`, `completed: 156`, `total: 183`.
- Last completed path ending in `powershell/ref/System.Threading.Overlapped.dll`.
- Current item start QPC `3568562486390` and finish QPC `3568562494724`.
- Sweep progress `elapsedMs: 646.8992`.
- Largest completed item interval: `C:\Program Files\nodejs\node.exe`,
  `maxItemMs: 234.1194`.
- Error: `Original STOP threshold reached before dispatch; phase=source-hash;
  edge=item-end; ...; no budget extension`.

The frozen guardian PS source increments `completed` only after path/format,
manifest-value and actual file-hash checks succeed (lines 152-165). It then sets
`item-end` and checks the unchanged deadline (lines 166-167). Thus entry 156
passed those checks; this was not a hash mismatch. Its recorded finish converts
to case +2000.1858 ms and its start to +1999.3524 ms, an item interval of
0.8334 ms. The post-item check then threw, with the catch timestamp taken at
+2021.0369 ms. There is no `source-hash/end`, and 27 entries remained unchecked
by this guardian invocation. Those 27 cannot be counted as validated merely
because the checker or preparation had validated their identities earlier.

The 646.8992 ms sweep interval is measured from `$hashOrigin` before the group
marker to the last completed item timestamp. It includes marker serialization
and output, loop/control overhead, path normalization, expected-hash checks,
file opening/reading, SHA-256 work, progress bookkeeping, deadline checks and
scheduling between operations. It is **not pure hashing time**. The 234.1194 ms
Node item maximum similarly includes the item's validation and file-read path;
it is the maximum among the 156 completed entries, not among all 183. The final
DLL's short item interval does not establish that this DLL itself caused the
overall preparation overrun.

Unlike a guardian killed in the middle of the sweep, this guardian emitted a
rejection snapshot. Its current item and count are therefore available. That
does not remove the protocol's general limit: a future abrupt death before a
snapshot would leave only the last persisted group marker.

## What did not execute, and what cleanup did prove

The source sweep precedes `build-identity`, runtime-file identity checks,
`assembly-hash`, `assembly-load`, `entry`, and the call at guardian PS line 216.
None of those later phase markers appears. `GUARDIAN_SETUP_REJECTED` means
`$enteredGuardian` remained false. The event explicitly records
`rootCreated: false`, `entryResumed: false`, `noDispatch: true` and
`stopSent: false`. The case has `members: []`, `fixtureEvidence: null`, no
guardian report and no fixture directory. The inspected cases tree contains
only the first case's request, journal and failed result.

Consequently, r1 does not exercise native Job creation, atomic suspended-root
assignment, READY/root/tree acknowledgements, Resume, normal fixture execution,
Job-empty cleanup, blocked auxiliary handlers, active duplicate rejection,
host-death scenarios, the admission-rejection table, or the +4/+5-second
deadline mechanisms. The outer `processDispatched: true` refers to launching the
checker, not a Node fixture.

The failure cleanup is now evidenced for this path. The checker attempted
termination at case +2073.1009 ms and recorded
`TERMINATE_REQUEST_ACCEPTED`, `NativeCallAttempted: true`,
`NativeCallSucceeded: true`, `OriginalWin32Error: null`. It then independently
observed the same guardian handle signaled, with exit code 3758096390. The
case's `exitObservedMs` is 2132.2006; the first durable exit-proof row was
appended at +2135.8029 ms, followed by a second successful observation before
disposal. These records support forced failure cleanup of this exact guardian.
They do not show natural exit, a fallback timer firing, or success of the
`TerminateProcess` failure/error-preservation branches; the native termination
call succeeded in this run.

The failed case result closed at +2236.7400 ms and the outer received
`CASE_CLOSED` at +2278.0925 ms relative to the same case QPC. Timely failure
reporting does not convert the normal lifecycle case to PASS. The outer
`elapsedBeforeReportWriteMs: 9539.9271` is a before-write value and is not
presented here as its final report-close measurement.

## One bounded direction for a future protocol

The single supported direction is a **fresh compiled guardian host** that
performs the same per-case identity checks and calls the existing Job core,
instead of starting PowerShell to interpret that sequence in every case. The
current evidence motivates removing that interpreted startup/control path:
`preflight/start` was already at +984.2745 ms, and the source sweep also executes
many script-level validations. It does not prove a compiled host would meet
STOP or quantify the time it would save; runtime initialization, file reads,
identity work and scheduling would remain.

This would require a new source/binary/host/runtime/compiler closure and a new
frozen protocol and execution ID. Its build and validation would still count
inside the original suite envelope. Each independent host process would retain
its original case origin before spawn, every one of the 183 identity checks
would remain required, and the 2/4/5/6-second thresholds, ownership rules,
acknowledgements and fail-closed behavior would remain unchanged. The cost is
an additional executable/bootstrap and packaging/runtime contract to build,
review and bind, plus equivalent phase and failure evidence in that host. It
must not introduce an unrecorded warm process or remove checks to obtain a
favorable sample. It changes V3's PowerShell cold-start path and cannot repair,
resume or relabel this r1 result. No such implementation or timing trial is
part of this review.

Even a future complete mechanism PASS would still require a separately
reviewed connection to the real cost worker. This run performed no real
game/model/teacher work and no interrupted real-worker continuation. It does
not verify durable recovery of a killed real cost computation, successful
calibration continuation, teacher qualification, training completion, AI
strength or production promotion. The earlier business/short-core evidence
retains its original limited scope and cannot fill those missing lifecycle
observations.

## Identity and review record

The review compares each manifest `sourceCopies[].path` and `.original` with
its `.sha256` using read-only file hashes. All eight pairs match. The relevant
frozen guardian hashes are:

- C#: `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97`.
- PowerShell: `cf81c0afc9121facda32ef7396ca29dcc80720f8c8edf1d2eaf03b9dcece0a5c`.

Saved evidence identities:

| Artifact | SHA-256 |
| --- | --- |
| Manifest | `da87184aa3040488a5a9e2aee7a738033a3cd404da34d0adcb843187f814d0c0` |
| Build receipt | `7bf80a9386d04263d9502d1bcf0416a18c8635acbec5ddde73f6951d001e8f3e` |
| Built DLL | `3c16a09bae8e10f860757de25cf6d683db469741eec274cc8b29804c424322dc` |
| Normal-case result | `4f6d4ce0d78c6067d597d901620a898b0b41d8c13c54c2da9f7f7cfeffefa394` |
| Journal file | `d3c4999437d9aa592c9c8357dff5af4a04f7492f530f870715493d77b6ade5fa` |
| Checker result | `ac40199463212daa46daf6ee7fe1adcfa38364fdf6e96adaa79344fa3bc285ca` |
| Outer result | `9b1453232f783b7afc17ce34f2ffb057da80b7b6df83038595174b9158a03064` |

The journal's last saved chain value is
`4b4f7fca1809c66579f666ce10ace3cc028b4f274bc09f49f0eac820f224a7bc`
(16 rows); it is not the whole-file hash. This review does not replay or rerun
the chain verifier. All timing arithmetic above uses already recorded
timestamps and the frozen source's measurement locations; no new timed work
was performed.
