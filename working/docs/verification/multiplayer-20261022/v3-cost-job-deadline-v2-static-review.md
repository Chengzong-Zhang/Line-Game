# V2 job deadline: independent static review draft

Status: **IMPLEMENTATION_PENDING**. Date: 2026-10-23.

This records design conditions only. No implementation has been admitted by
this review, and no syntax check, lifecycle fixture, game, model or training
run was performed. V1 r1/r2 evidence remains frozen and its supervision gate
remains **FAIL**. This prospective gate concerns the deadline mechanism only;
it does not admit a real cost probe or sixteen continuations.

## Conditions to check when the implementation is ready

1. Create each controlled child suspended and already inside the Job Object
   using `PROC_THREAD_ATTRIBUTE_JOB_LIST`. A separate create-then-assign sequence
   leaves an uncontained suspended child if the guardian dies between calls.
   Fail closed on unsupported job-list/nested-job behavior; never resume an
   uncontained process or fall back to execution outside the job.
2. The external observer starts its monotonic budget before guardian startup,
   compilation and preflight. The fixed envelopes remain 6/60 seconds, with
   STOP at 2/50, job termination at 4/57, and the observer's guardian-handle
   termination fallback at 5/59. There is no budget refund on startup or retry.
   The deadline path must not wait for filesystem writes, hashing, CIM,
   reports, output draining, or locks held by those operations.
3. Hold exclusive ownership of the canonical run before creating children.
   A rejected duplicate must neither write STOP nor terminate the active run.
   A one-way cancellation/deadline gate prevents any later child creation or
   Resume. Use held process handles and verified creation times, not bare PIDs.
4. Enable and verify `KILL_ON_JOB_CLOSE`; exclude both breakaway flags. Keep
   job handles non-inheritable and out of all child handle lists. Explicitly
   whitelist only needed standard-stream handles. Detached processes and new
   process groups must remain inside the same job. If the guardian dies, no
   other process may retain a job handle that delays kill-on-close.
5. A background stdin EOF reader cancels when the external observer exits.
   It must be armed before compilation and gate all later process creation.
   The accepted design limitation is that compilation itself may not return
   promptly after EOF: no worker may be created afterward, but immediate
   guardian cleanup during a blocked compile is not yet established. Do not
   label that untested path a general parent-death cleanup guarantee.
6. Separate termination from verification. Root-process exit alone does not
   establish that detached descendants exited. For a fixed lifecycle fixture,
   use a ready barrier and bind every intended descendant's synchronization
   process handle and creation time before injecting guardian death. Those
   process handles do not keep the process alive and do not retain the job.
   Independently wait for the bound set; incomplete binding or incomplete
   waits must not be reported as zero residuals. Completion-port messages are
   useful wakeups, not the sole evidence of an empty job.

## Evidence required for a mechanism PASS

- Frozen implementation and exact executable/argument/run identities, with
  original-clock timestamps for admission, STOP request, termination request,
  process-handle completion and report completion kept distinct.
- Actual normal, blocked/detached-tree, slow audit/STOP, duplicate, and guardian
  death observations within their unchanged bounds. No source inspection or
  prior V1 subcheck substitutes for a new lifecycle observation.
- Failures and missing records preserved. If post-termination auditing cannot
  finish in the total envelope, report that failure without delaying the
  termination request or claiming that final verification completed.
- Explicit scope: a fixed tested tree is not proof about arbitrary future
  descendants, every Windows scheduling condition, or real-game recovery.

Implementation review will begin only after the root agent declares the
source set ready. This draft contains no execution authorization.
