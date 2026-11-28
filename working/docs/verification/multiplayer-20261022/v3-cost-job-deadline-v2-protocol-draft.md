# V3 cost Job Object deadline v2: mechanism admission protocol

Status: **PRE-EXECUTION PROTOCOL FOR ONE SYNTHETIC MECHANISM GATE**.
This document specifies a new, isolated mechanism gate. It does not modify
the frozen v1 worker, launcher, outer, results or real cost admission.
Source paths, hashes and wire-format names must be bound in the reviewed
`v3-cost-job-deadline-v2-r1` manifest before its unique execution. The historical
filename retains `draft`; the manifest freezes the final bytes before execution.
Execution results are recorded separately and never edited into this protocol.

## Objective and retained boundary

V1 eventually cleaned up its forced synthetic case but missed its six-second
outer limit: 10,883.6256 ms before report writing, with the supervisor still
RUNNING at about outer +9.625 s. Its logs do not identify the blocking call.
CIM is not an established cause. V2 must separate deadline enforcement from
operations that may block, while preserving exact process ownership and
independent exit evidence.

This is **mechanism-only** admission. Even a complete v2 PASS, combined with
the earlier 14 successful business-recovery subchecks, does not admit a real
cost probe. The existing v1 `prepare` must continue rejecting a v2 receipt.
Any later integration needs an explicit, separately reviewed binding and
admission decision. Real cost probes, the proposed 16 continuation units,
new training and product changes remain zero in this scope.

## Proposed process and handle interfaces

The external PowerShell 7.3+ suite wrapper starts its monotonic clock before
launching the checker. The checker starts its suite clock before its own
Add-Type, and each case clock before launching the guardian. Compilation, startup, identity
checks, execution, cleanup, audit and final report close all consume the
original budget. Cold compilation may exhaust admission time with **zero
game-process dispatch**; preserve that failed observation rather than
warming up secretly or refunding startup time. Compilation processes are
still owned processes and need exit evidence.

An independently running guardian owns the run Job Object. Its dedicated
deadline thread or executor never performs CIM/process discovery, source
hashing, filesystem writes, report serialization, pipe draining or waits on
an audit/writer lock. A PowerShell event loop or a ThreadPool timer sharing
those operations is not an acceptable substitute. The observer remains
independent of guardian preparation and audit work and can terminate the
exact guardian process through its retained spawn/process handle.

The run Job Object uses `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, no
`BREAKAWAY_OK` or `SILENT_BREAKAWAY_OK`, and a non-inheritable job handle.
The guardian is its sole persistent job-handle owner. Neither the observer,
an exit-proof holder nor a child receives an additional job handle.
`DETACHED_PROCESS` and a new process group must not be treated as permission
to escape the job.

Create the controlled Node root with `CREATE_SUSPENDED` and
`STARTUPINFOEX / PROC_THREAD_ATTRIBUTE_JOB_LIST`, so job membership exists
atomically at process creation. The sequence
`CreateProcess(SUSPENDED) -> AssignProcessToJobObject` alone is insufficient:
a killed parent can leave a suspended child outside the job between those
calls. Unsupported atomic-job creation, assignment errors or unexpected
nesting restrictions fail closed with no resumed root; there is no legacy
fallback for this gate.

Before Resume, verify the exact canonical run, approved Node executable and
argv, returned process handle, creation FILETIME and job membership. Limit
inherited handles to the explicitly required standard I/O handles. Creation,
Resume and deadline expiry share a small one-way admission state: once
closed, it cannot reopen, and no new Create or Resume call may be initiated.
A native call already in flight can return after the user-mode check's
boundary. The guardian records lateCreateReturn or lateResumeReturn,
separates entryResumed from resumeAccepted, immediately aborts the job and
fails that case. The protocol does not claim that a user-mode clock check
and a following native call form a wall-clock-atomic operation. The admission
state must not share a lock with potentially blocking inspection or I/O.
The guardian's exit or abrupt kill closes its last job handle and lets the
kernel terminate assigned processes, including a not-yet-resumed root.

The checker uses `Lifeline.V3JobV2.HandleWitness.OpenVerified` to retain
independent process handles, verifying creation FILETIME and exact image
before acknowledging them. Its own `Process` object also retains the
guardian SafeHandle. The checker receives no job handle. It arms
`ArmKillAt(originalCaseTimestamp, 5000)` before reading protocol messages,
hashing case reports or writing audit results. All wait and kill operations
then use these held handles, without reopening a PID. Root admission needs
`ACK_READY <token>` after READY, then `ACK_ROOT <token>` after ROOT_BOUND.
Root cannot Resume before the latter acknowledgement. For the fixed tree,
all expected descendants must have independent handle acknowledgements and
ready records before `ACK_TREE <token>` and host-death injection. The checker
is outside the run job and is not a dependency of its deadline thread.

An observer that exits before guardian compilation finishes cannot send
ACK_READY afterwards. The guardian checks this mandatory handshake and its
immutable STOP limit before creating a root; EOF permanently closes
admission. This establishes no dispatch after a disconnected observer, not
an immediate guardian-exit guarantee while Add-Type itself is blocked.

After guardian death, exit proof is `WaitForSingleObject`/equivalent on
those retained handles, followed by a recorded exit status. Bare PID polling
or a final PID snapshot is insufficient because PIDs may be reused. While a
guardian remains alive, job active-process count must reach zero before
successful normal cleanup is reported. Completion-port messages are wakeup
hints, not sole exit evidence. After guardian death, the held-handle proof
covers the deliberately fixed, acknowledged fixture tree; it must not be
described as independent verification of arbitrary unknown descendants.

## Fixed clocks and suite budget

| Mode | Request STOP | Guardian terminates job | Observer kills guardian if still live | Report-close deadline |
| --- | --- | --- | --- | --- |
| Synthetic fixture | original t0 + 2 s | t0 + 4 s | t0 + 5 s | t0 + 6 s |
| Future real mode, not admitted here | original t0 + 50 s | t0 + 57 s | t0 + 59 s | t0 + 60 s |

The observer is the wall-time authority. Passing a schedule to a helper,
receiving READY, retrying startup or resuming a worker never rebases t0.
Elapsed compilation/startup shortens the remaining time. If the root has
not been atomically created, verified and admitted before STOP time, it is
not dispatched. STOP is only a cooperative request: a blocked or failed
STOP-file writer cannot delay job termination. The deadline executor may
set a nonblocking flag for the writer; it does not perform the write itself.

The 4-second job-termination time is the target for starting forced cleanup.
The recorded actual call must be in `[4000, 5000)` ms, before the separate
observer fallback. This allows measured scheduler delay without weakening
the strict `<6000` ms process-exit and report-close boundary. Do not describe
the target as a mathematical guarantee of invocation at exactly 4000 ms.

One suite has a single **60-second absolute ceiling**, beginning before its
first compilation or precheck. Each case has its own fixed six-second
envelope inside that ceiling. Shared preparation and final suite reporting
also count toward 60 seconds. A new case starts only with enough remaining
time for its entire six-second envelope and reserved final reporting; the
reserve is fixed at three seconds in the manifest. The external wrapper,
which needs no compilation, retains the checker process handle and terminates
its owned process tree at original suite +55 seconds, preserving five seconds
for failure evidence. That outer intervention makes the suite FAIL. The
checker receives the original absolute deadline; it may not rebase it. There
are no automatic case retries and no deadline extensions. A failed case
ends admission and preserves completed earlier evidence.

For normal and stress cases, PASS requires guardian REPORT_CLOSED sent only
after its report has been flushed and closed, plus held-handle guardian
exit, both observed by the checker inside six seconds. Injected host-death
cases deliberately have no guardian final report. Every case instead writes
a complete observer result and emits CASE_CLOSED only after its flush/close;
the independent outer wrapper records receipt time against that case origin.
The persistent checker exits after the suite, not after every case. Its
SUITE_CLOSED acknowledgement and process exit are observed by the outer
wrapper inside the original 60 seconds. This is the finite observation
boundary; the outer wrapper records its final close separately. A timestamp
taken before writing is not sufficient. A missing or late report is FAIL even if processes
were eventually cleaned up. Postmortem evidence may record a failure later,
but must explicitly mark the late write and cannot convert it into an
on-time result. No universal OS real-time guarantee follows from five cases.

## Five minimal synthetic scenarios

All cases use a deterministic counter fixture and explicitly bound fault
profiles. No game engine, model, teacher inference or trajectory dataset is
loaded. Fault switches are rejected in any non-fixture invocation.

| Case | Procedure and required evidence |
| --- | --- |
| 1. Normal lifecycle, cold entry | Start from the external observer before compilation/preflight. Atomically create and bind the suspended root, acknowledge its independent process handle, Resume, save three counter records and finish. Require exact identity, successful normal exit, job active-process count zero, held handles signaled, and report-close acknowledgement within six seconds. A cold preparation timeout is a recorded failure with zero game dispatch, not a skipped case. |
| 2. Deadline under blocked auxiliary work | Create the fixed root/child/grandchild tree; child and grandchild use detached/new-process-group creation, without breakaway. Acknowledge every expected handle and membership before the ready barrier. Save one prefix and enter permanent synchronous `Atomics.wait` calls, which cannot service cooperative JavaScript timers. Enter fixed 7000 ms synthetic sleeps on the audit and STOP-handler threads outside the deadline executor. A simultaneous second invocation for the same run must fail its run mutex before dispatch and must not write STOP, obtain ownership or terminate the first invocation. Require job-termination invocation in `[4000, 5000)` ms, guardian fallback at the five-second target if needed, all expected handles signaled and report closed before six seconds. |
| 3. Guardian death before Resume | Pause at a test barrier after atomic process creation and independent root-handle acknowledgement, but before Resume. Abruptly kill the exact guardian through its retained handle. Require the suspended root to exit through last-job-handle closure, no counter action and no unowned suspended process. Do not replace this with a cooperative exception or finally block. |
| 4. Guardian death after Resume | Reach the fixed tree's complete membership/handle-ready barrier, save one prefix, send ACK_TREE and observe TREE_OBSERVED, then abruptly kill the guardian. All independently held root/child/grandchild handles must become signaled within the unchanged case envelope. Retain the prefix; no completed outcome is invented. This separately covers the running-tree path. |
| 5. Short admission-rejection table | Use fresh rejection records for an incorrect source hash, a mismatched launch-token argument and an existing output path. Each must have zero game dispatch and no mutation/termination of an existing run. The final aggregate closes inside the same six-second case envelope. These are launcher identity checks, not a rerun of data/checkpoint business tests. No synthetic throw is presented as evidence of actual unsupported Windows ABI behavior. |

The slow-audit and slow-STOP-handler profiles must acknowledge that their
7000 ms sleeps were actually entered before the deadline assertion is
evaluated, and that both remain incomplete at job termination. They establish
logical isolation from these simulated slow handlers; they do not reproduce
a filesystem fault or prove behavior under every real blocking I/O condition. A fault
that blocks the deadline thread itself is an implementation failure, not a
reason to increase the budget. The fixture tree is fixed in advance; missing
ready/handle evidence makes the case incomplete and failed. Do not add
replacement processes or repeat until a convenient timing sample appears.

## Manifest, evidence and reuse

The frozen manifest must bind the observer, guardian/holder source or
binary, build options and compiler identity where applicable, fixture,
protocol, exact Node executable, argv schema, canonical run and fresh output
locations. Each case records the manifest identity, original time origin,
fixed schedule, fault profile, run mutex ownership and all admissions or
rejections. A negative test never updates an expected hash to match a
modified file. Outputs use fresh immutable paths; no v1 artifact is edited.

The per-case evidence needs: exact root/descendant roles; PID plus creation
FILETIME; successful atomic-job creation and membership acknowledgements;
independent held-handle acknowledgements; Resume/admission state; prefix
reference; STOP-request, job-termination and guardian-fallback observations;
held-handle exit results; job count when available; report flush/close and
external acknowledgement/producer-exit times. Missing evidence stays
unknown, not zero. The suite summary separately reports configured kernel
protection, observed cleanup, deadline compliance and report completion.

Reuse the 14 successful subchecks recorded in
`v3-cost-synthetic-recovery-v1-r2.json` (SHA256
`97bdeec95942b3f516bc2ba9eb334ec30b679d9a505816b68018cde3bafd8528`)
only as evidence for their unchanged business mechanisms: duplicate worker
exclusion; durable orphan adoption; pause/resume without budget refund;
committed-prefix and completed-result reuse; checkpoint/journal/source
corruption rejection; expired/STOP no-step behavior; and the old inner
supervisor's bounded blocked-worker case. The receipt remains overall FAIL.
Its successful subset is not a v2 process-lifecycle or hard-deadline proof.

The retained worker/loader is SHA256
`5980ec7122e3c7c3e9732b8bdcbce38570bbed539db3f522e0edd8945d6a9f9a`;
the data helper is
`339954d3f69b908430ead016b6b6785b71e57526137241ff24e98ea6aa81098c`.
The full launcher/supervisor/source identity map is in that receipt and its
preserved implementation snapshot. Reuse requires exact source and semantic
scope equality; a later relevant change needs a targeted new check, not an
automatic full 14-case rerun. The four-player-count real-core short-recovery
PASS also remains separate and is not repeated in this mechanism gate.

After a mechanism-only PASS, independent review must inspect original case
receipts, source/binary binding, process-handle ownership, late/missing
events and the global 60-second measurement. The v1 real-cost admission
stays closed until a later explicit integration protocol is reviewed.
This draft does not implement, execute or approve that integration.
