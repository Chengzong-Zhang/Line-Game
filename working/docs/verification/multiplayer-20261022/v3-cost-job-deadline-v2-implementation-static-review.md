# V2 Job deadline: independent implementation static review

Date: 2026-10-23. Reviewer: `multiplayer_data`.

Status: **NO_STATIC_MUST_FIX_FOR_FIRST_SYNTHETIC_MECHANISM_RUN**.
This is a source review, not a mechanism PASS. No compilation, syntax test,
fixture invocation, game, model, training or recovery execution was performed
by this reviewer. Source reading and SHA256 calculation were the only code
inspection operations. The earlier design-only review is retained unchanged.

## Reviewed implementation identity

Paths below are relative to `web/tools/experiments/`.

| Source | SHA256 |
| --- | --- |
| `v3-cost-job-guardian-v2.cs` | `89891883a80f532a80f700340b3a8d9c879ce9afd8f74317fce26d1d2b1c846b` |
| `v3-cost-job-guardian-v2.ps1` | `8d362604b8f35e87b02f9219647dbf345ba796ae2b4b8937fdcf9e9956ee2463` |
| `v3-cost-job-controlled-entry-v2.mjs` | `2af4cae5d22f57705479fb4490a980e4e8336a8f87fae93cd09a1732b9f48584` |
| `verify-v3-cost-job-deadline-v2.ps1` | `01059c70e900eb53382459d5676f5321fc0fa53a0990b06beb944d06a70925fe` |
| `run-v3-cost-job-deadline-gate-v2.ps1` | `f4eb7c214adb8fbcdc18bdd42f8a95e9e6218c1e340bd638fab66f9e3f76d2e7` |

The final protocol and exact Node/PowerShell executable identities belong in
the execution manifest. This review deliberately does not freeze a concurrent
protocol draft. Any implementation changes after these hashes require a
targeted review before their execution is attributed to this review.

## Source-level findings

1. The controlled Node root is created suspended with a Windows Job list
   attribute. No create-then-assign fallback was found. The Job has
   `KILL_ON_JOB_CLOSE`, excludes both breakaway flags, is non-inheritable and
   is absent from the explicit child stdio handle list. The guardian is the
   only persistent Job-handle owner. Windows ABI support and actual nested
   Job behavior remain untested until the bounded fixture is run.
2. The deadline thread uses the original QPC origin, kernel/event waits and
   `TerminateJobObject`; filesystem work, hashing, protocol output, process
   discovery and synthetic slow handlers are outside that thread. The
   external observer timer holds an identity-verified guardian process
   handle and uses the original +5000 ms target. The outer wrapper retains
   its checker process handle and targets its owned tree at +55000 ms.
3. The post-compilation `ACK_READY` handshake prevents a disconnected
   observer that died during compilation from admitting a child afterward.
   This supersedes the earlier draft's proposed pre-compilation EOF reader.
   It does not prove immediate guardian exit while compilation is blocked.
   The original admission time is checked after compilation and around
   native create/resume calls. A native call already in flight may cross a
   boundary; the implementation records actual Resume separately from
   accepted Resume, aborts late returns and fails the case. It does not
   establish a wall-clock-atomic user-mode check plus native syscall.
4. Root acknowledgement precedes Resume. The checker opens and verifies
   each fixed-tree process handle using PID, creation FILETIME and image,
   then retains that handle for waiting/termination. Host-death injection
   after Resume waits for all three ready records, all independent handles,
   `ACK_TREE`, and `TREE_OBSERVED`. Both host-death injections now require a
   successful held-handle termination call. Root exit alone cannot satisfy
   the fixed-tree exit checks.
5. Normal/stress reports require Job active count zero, matched held-handle
   exits, successful sole Job-handle close, on-time report close and guardian
   exit. Stress additionally requires actual audit/STOP-handler start
   markers, both delays still incomplete, and a successful Job-termination
   call in `[4000, 5000)` ms. The fixed Node workers use synchronous
   `Atomics.wait`, not CPU-saturation loops; the auxiliary delays are
   simulated sleeps, not measured filesystem faults.
6. A concurrent same-run guardian is rejected by the run mutex without
   ownership, child creation, STOP or an owned-run receipt. Its own fallback
   must remain unused. The negative table matches the exact expected source,
   token or existing-output rejection; an expired admission time cannot
   substitute for the intended negative test. Existing-output evidence is
   hash-checked for preservation. Any observer forced-cleanup action changes
   an otherwise passing case to FAIL.
7. The checker requires PowerShell 7.3+ so reserialized sealed JSON retains
   input property order. Synthetic prefix records, raw-file hash links and
   checkpoints are checked. Every case keeps one unchanged origin, including
   the three negative invocations; there are no retries or refunded budgets.
8. The outer wrapper requires the eight implementation/protocol/executable
   source dependencies, rehashes before/after, binds the sole SUITE_CLOSED
   event to the final receipt, and requires exactly five unique PASS case
   references matching close events, hashes and original QPC identities.
   Its stdout drain checks the +55000 ms boundary. Each external CASE_CLOSED
   observation must be before the original case +6000 ms deadline. Checker
   exit and final outer close/exit still require actual execution evidence.

## Findings resolved during this review

- Positive post-compilation admission handshake replaced an unproven
  assumption that starting an EOF-reader thread meant it was already armed.
- Late native create/resume returns, synthetic audit entry and Job close
  outcomes became explicit instead of being inferred from the selected mode.
- Outer source closure and exact case/receipt bindings were made mandatory;
  an empty event list can no longer pass case-close validation.
- Negative causes, active-duplicate fallback, injected termination return
  values and observer forced cleanup are now checked explicitly.
- The minimum checker PowerShell version now matches ordered JSON parsing.

## Conditions on the next step

The reviewed source has no remaining static must-fix identified for one first
synthetic-only mechanism attempt under the frozen 60-second suite envelope.
The coordinating root agent is the sole executor. Freeze and verify the
manifest before dispatch; preserve a cold-start failure without warm-up,
automatic retry, deadline extension or editing the failed observation.

Afterward, independently inspect the persisted manifest, event times, case
receipts, exact-handle evidence, sealed prefixes, source hashes, outer close
marker and process exit. Do not rerun the suite merely to obtain an audit.
Compilation success alone, eventual cleanup, a self-reported PASS before
report close, or prior V1 business subchecks cannot supply missing evidence.

V1 r1/r2 remain overall FAIL and unchanged. This review admits no real cost
probe, sixteen continuation units, new training, AI strength claim, latency
guarantee, production promotion or arbitrary descendant-tree guarantee.
Even an eventual V2 mechanism PASS requires a separate integration decision
before the existing real-cost admission can change.
