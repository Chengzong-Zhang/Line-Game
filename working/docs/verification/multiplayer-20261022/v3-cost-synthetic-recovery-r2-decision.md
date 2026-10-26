# V3 cost supervision: r2 fixture correction

Status: **FROZEN DECISION / R2 NOT RUN**. This supplements, and does not edit,
the first cost decision or the failed r1 evidence.

The r1 synthetic gate failed after 16,986 ms while waiting for an 80-step
counting task to complete. Its original 20-second absolute budget and
10-second guard STOP remained effective: attempt 1 exited with injected code
86, attempt 2 paused at durable step 9, and attempt 3 stopped at durable step
60. The original budget bytes were preserved. All nine recorded process IDs
exited; the receipt reported zero residual processes. No later negative or
outer-wrapper case ran, so r1 is not a recovery PASS.

For one fresh r2 run, only the first synthetic task's count target changes
from 80 to 24, with its three matching completion/pause assertions. The task
still injects a crash after durable record 2, checks duplicate exclusion,
pauses after recovered progress, resumes within the same original budget,
and verifies that committed records remain unchanged. This is a smaller
functional fixture, not a measured improvement in filesystem or AI speed.

The 60-second gate ceiling, the first task's 20-second budget and 10-second
guard STOP, all other cases, real cost configuration, worker, launcher,
cost outer, native core and policy/model closure remain unchanged. R1 is
not resumed. No missing r1 case is treated as passed. R2 may fail or stop
within its existing limits; no budget extension or automatic third attempt
is authorized by this decision.

The existing real-core short-recovery receipt remains separately usable
only while its checker, runtime closure, probe loader and data helper hashes
still match. Editing this synthetic checker alone does not change those
dependencies. A real cost probe still requires both recovery gates and a
separately admitted execution window.

R1 receipt: `v3-cost-synthetic-recovery-v1-r1.json`, SHA256
`77e02a4b8f6a3eaaf82853d6a9902ef92101fad22006fee7b3a3b8d1a48c0a4b`.
R1 synthetic checker SHA256:
`fd6edced1a71d799fdb22334d66c6c2a59b681d15666c08c282ddad4919359dd`.
Its original implementation bytes are retained in the first real-core
source container's `implementation-sources` snapshot.
