# V3 Job deadline v2 r1: independent static failure analysis

Status: **FAIL retained; static evidence review only**. This review reads the
unique r1 receipts and frozen source copies. It does not run, import, compile,
repair, retry or resume the mechanism. The current implementation and seven
frozen source/protocol copies matched their manifest hashes during this review.

## What the execution established

The independent outer wrapper launched the checker and observed that checker
exit with code 1. The checker launched the `01-normal` PowerShell guardian and
bound its process identity before receiving a setup rejection. The guardian did
not reach `Guardian.Run`, create the fixture Job/root, or resume the controlled
Node entry. The case and suite then closed as failures; cases 02 through 05 were
not attempted. This is a failed cold preparation observation, not a successful
deadline test and not evidence that the native Job mechanism was exercised.

The outer field `processDispatched: true` describes the checker launch
(`run-v3-cost-job-deadline-gate-v2.ps1:73-75`). It does not describe a Node/game
dispatch. The suite's `gameDispatchCount: 0` is a fixed summary field, so the
stronger evidence for no controlled-entry dispatch is the observed setup
rejection together with the frozen guardian control flow below.

### Execution progress and exact limits

All source line references in this document refer to the copies under
`local_artifacts/multiplayer-20261023/v3-cost-job-deadline-v2-r1/sources/`.

| Evidence | Supported progress | Limit |
| --- | --- | --- |
| `guardian-spawn-bound`, journal sequence 1, case +121.3918 ms | Guardian PID 35636, creation FILETIME `134372182242870762`, frozen PowerShell image, independent `OpenVerified` and `ArmKillAt` calls returned; those precede the journal append at checker lines 114-122. | The journal timestamp is after these calls, not a dedicated spawn/verify/timer duration. The timer was armed; its future firing was not exercised. |
| Checker source lines 335-337 followed by the observed guardian launch | The checker's own `Add-Type` returned before this first guardian launch; its `HandleWitness` code was usable. | This says nothing about the separate guardian process's `Add-Type` progress or duration. |
| Guardian `GUARDIAN_SETUP_REJECTED`, self-reported case +2887.3429 ms | The catch block observed `$enteredGuardian = $false`. It emitted `rootCreated: false`, `entryResumed: false`, `stopSent: false`, `duplicate: false`. | There is no phase identifier or stack location. It cannot identify which preparation check threw. |
| Guardian source lines 79-80; C# lines 142 and 172 | `$enteredGuardian` is set immediately before `Guardian.Run`; the native Job is created within that path. The observed pre-entry rejection excludes entry to that path for this invocation. | No inference about native Job creation, atomic assignment, Resume, job termination, or fixture-child exit behavior is supported by r1. |
| Journal sequence 2, observer event time +2960.5162 ms, append time +2966.0493 ms | The checker received the rejection with the correct invocation token. | Guardian-side timestamp, observer receipt, and journal append are different events. |
| Journal sequence 3, cleanup attempt recorded at +3108.4864 ms; action timestamp +3106.7856 ms | The checker attempted exact-handle termination during failure cleanup. | An attempt is not successful termination or exit observation. |
| Case result and `CASE_CLOSED`, +3350.6607 ms | The failed case result was flushed and closed. The outer received that close at +3428.6945 ms relative to the case's QPC origin. | A timely failure receipt does not satisfy the required normal lifecycle or guardian-exit checks. |
| `SUITE_CLOSED`, checker +7102.1475 ms; outer checker exit observation +8829.9316 ms | The failed suite receipt closed and the outer observed the checker exit with code 1. | The checker's exit does not substitute for its guardian's missing held-handle exit record. |
| Outer before-write +9207.1714 ms; captured `OUTER_CLOSED` +9349.9955 ms | The outer failure report closed within the original 60-second envelope. | The latter is captured in `execution-observation.json`, not the outer JSON's before-write field. It is not a PASS or a universal timing guarantee. |

The +3428.6945 ms outer receipt time is calculated from the recorded QPC values:
`(3524098429108 - 3524064142163) * 1000 / 10000000`. The checker's preparation
interval before the case origin was +3557.2794 ms by the same recorded QPC
origins; it includes multiple preparation operations and is not a compiler
duration.

## The preparation phase cannot be localized further

The exact error was `Original STOP threshold reached before dispatch; no budget
extension`. The guardian implements it once at lines 24-26 and calls that check
at four different locations:

1. Line 50, after obtaining the canonical run mutex.
2. Line 67, before each source/executable hash check.
3. Line 72, after the hash loop and request hash, immediately before `Add-Type`.
4. Line 74, immediately after `Add-Type` returns.

Every one of these paths emits the same catch event at lines 85-90. The catch
records only the exception message and elapsed time. No request-read marker,
hash index/completion marker, compiler start/end marker or throwing call site
is persisted. Therefore the evidence does **not** establish that the guardian
started compilation, completed compilation, hashed a specific source, or spent
most of the interval compiling. It also cannot isolate PowerShell startup,
path resolution, mutex acquisition, request parsing, hashing or compilation
cost. The run mutex had been acquired before any of these four throwing checks;
this was not the duplicate-run rejection path.

There are only three journal rows. No `READY`, `ROOT_BOUND`, `ROOT_RESUMED`,
`MEMBER_BOUND`, fixture ready file, counter/checkpoint, guardian receipt or Job
cleanup event was produced. The case has `members: []` and
`fixtureEvidence: null`. The remaining cases have neither case directories nor
results in the inspected run. Missing phase events remain unknown; a plausible
performance explanation must not be promoted into a measured cause. This
analysis likewise makes no causal attribution for the earlier v1 failure.

## Guardian exit evidence is incomplete

The failed case records `exitObservedMs: null`, `reportClosedObservedMs: null`,
`fallbackFired: false`, and the cleanup error
`Exception calling "Terminate" with "1" argument(s): "TerminateProcess failed; Win32=0"`.
No `guardian-exit-observed` journal row exists. The source records guardian exit
inside `Receive-Events` (checker lines 156-158), but the setup rejection throws
from the caller's switch at line 384. Failure cleanup calls `Wait(50)` and
discards its return value at line 270; it does not update `exitObservedMs` or
persist an exit code. Thus that wait cannot supply a missing recorded witness.
`Close-Case` later disposes the timer and process witnesses (lines 299 and
240-245); the suite's final cleanup skips disposed guardians.

These facts establish an **evidence gap**, not that the guardian stayed alive,
nor that it exited successfully. The reported `Win32=0` must be retained as
observed; it does not justify an inferred operating-system error or race cause.
The later process snapshot in `execution-observation.json` is explicitly not
held-handle exit proof and cannot repair this gap. No late PID-based action or
new run was performed during this review.

## Conditional future shared-compilation protocol

A future protocol may explicitly compile a frozen assembly during whole-suite
preparation, before each case's independent guardian process is started. That
can retain the original **numeric** case work envelope: a fresh case origin
immediately before guardian spawn, STOP +2000 ms, Job kill target +4000 ms,
observer guardian kill +5000 ms, and strict report/exit close before +6000 ms.
Assembly loading, per-case identity checks, handshake, native root creation,
execution, cleanup and evidence writing would still consume that original
case clock. There must be no new case origin after loading or verification.

This changes the measured cold-entry contract. R1 expressly charges guardian
compilation to each case (frozen protocol lines 29-36 and case 1 at line 161).
Moving it to suite preparation gives the case a different preparation workload
even if all numeric thresholds remain unchanged. It therefore needs a **new,
separately frozen protocol, source/binary identity and fresh execution ID**.
It cannot be a repair, continuation, retry or relabeling of r1, and a future
result cannot be described as passing r1's cold compilation requirement.

For that future design to retain the whole-suite ceiling, all compilation,
compiler startup/exit, build validation and artifact hashing must be inside
the original 60-second envelope starting before the first precheck/build. The
independent outer watchdog must already protect the builder/checker before
such work begins, including owned compilation processes; suite +55-second
cleanup and the fixed final reporting reserve remain unchanged. Every case
still needs its independent observer armed before it can dispatch a fixture.

The future manifest would need to bind the compiler executable/version,
source closure and hashes, compiler options, architecture, target/runtime,
assembly path and output hash, build identity, loader source, and exact Node
and PowerShell images. A shared artifact must not permit unrecorded reuse from
an earlier successful attempt or hide build time outside the envelope. It also
needs separately identified preparation/load phase events and a durable
held-handle guardian-exit result on failure paths. These are design conditions,
not implementation, compatibility, runtime or timing evidence. No such variant
was implemented or tested in this review.

## Evidence identities and review scope

| Artifact | SHA-256 |
| --- | --- |
| r1 manifest | `95fc3959e57559ff5f65264abc916d221d726f4ee5eb0fd6651e25df1c63c6c0` |
| `cases/01-normal/result.json` | `c19d747458b36e401da655db7dae3584bdb909ce804e877d9d8d64d672aa8155` |
| `cases/01-normal/journal.ndjson` file | `ba35c6895738935a782fd78ca1d9d4c53d1ffb0ab8068f239d0bc9da0a3b810c` |
| `gate-result.json` | `a011c87df339da31e846a30ff44686a4a85f43c4ca46b455e49bca601f34aa54` |
| `v3-cost-job-deadline-v2-r1-outer.json` | `d6be0286492b26aa7561d6527831bab11820d358ea0e7f9d51603f57e4fe3ac1` |
| `v3-cost-job-deadline-v2-r1-execution-observation.json` | `d7020ae3dc99b8bb6285ef6a88676bef6acdbcbc83a6ac0feda4c0257db1e2b7` |

The source-copy comparisons use `Get-FileHash -Algorithm SHA256` on each
manifest `sourceCopies[].path` and `.original`, comparing both to `.sha256`.
All seven pairs matched. Evidence hashes above were recomputed from their saved
bytes. This is a read/hash audit; it does not independently replay or validate
the journal hash-chain serialization. No frozen source or existing evidence
was changed. Only this new analysis document was written. Real cost admission,
calibration continuation, training, teacher qualification, strength claims and
product promotion remain outside this review.
