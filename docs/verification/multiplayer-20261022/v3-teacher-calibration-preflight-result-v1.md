# V3 teacher calibration preflight result

Status: **REAL CORE SHORT RECOVERY PASS / SYNTHETIC SUPERVISION GATE FAIL**.
The real cost probe remains unlaunched. This work produced no complete V3
calibration, teacher qualification, training update, product change or promotion.

## Executed scope and result

| Check | Preset limit | Observed result |
| --- | --- | --- |
| Real core short recovery, one case each for 3/4/5/6 players | 45 s outer, 5 s cleanup reserve | Four cases PASS; checker 762.4907 ms, outer 4,778.0051 ms; PID 97148 exited 0 and was reaped; no residuals |
| Synthetic supervision r1, first task with 80 counter steps | 60 s gate; task 20 s original budget; guard STOP at 10 s | FAIL at 16,986 ms waiting for completion; crash recovery and pause/resume reached 60 saved steps before the original guard stopped it; nine recorded PIDs exited, no residuals |
| Synthetic supervision r2, first task reduced to 24 steps | Same limits; only four count-related source lines changed | FAIL at 32,591 ms; 14 preceding checks completed, normal outer case passed, forced outer exceeded its own 6 s limit; 21 recorded PIDs exited, no residuals |

The real-core check made 12 actual full-Medium policy calls across four
cases: two uninterrupted control calls and one resumed next call per case.
It checked eight distinct saved actions, native non-batch replay, full
territory and snapshot-legal cache equality, corrupt checkpoint rejection
and binding mismatch rejection. It did not test process-kill recovery,
minimax proposals, continuation recovery, playing strength or move latency.
Those three recovery scope flags remain false in its receipt.

R1 injected exit 86 after durable record 2. The supervisor restarted the
worker, paused at progress 9, and explicitly resumed with byte-identical
original budget evidence. It stopped at progress 60 under the original
guard. The fixture's many synced writes did not fit the working interval;
the failed result and all raw evidence remain intact. R2 was a fresh job,
not a resumed or overwritten r1.

R2 preserved successful subchecks for duplicate exclusion, orphan-record
adoption, unchanged committed prefixes, pause/resume without budget refund,
completed-result reuse, checkpoint corruption, journal holes, frozen-source
drift, expired budget, explicit STOP, and independent termination of a
synchronously blocked worker. The latter retained one step and was killed
before its inner original deadline. These are partial results, not an
overall supervision PASS.

## Outer deadline failure

The same cost outer has a fixed real limit of 60 s, STOP at 50 s and forced
reap at 57 s. Its explicitly synthetic mode uses 6/2/4 s respectively;
there is no adjustable real budget. The normal synthetic case completed
in 2,252.7723 ms, retained three steps and had no residuals. An active
duplicate outer correctly rejected the mutex contention without dispatch,
STOP or ownership of the first invocation's processes.

The forced synthetic case returned
`FAIL_V3_COST_OUTER_TOTAL_BOUNDARY`: 10,883.6256 ms before report writing,
with `Total envelope leaves no time for source verification`. It eventually
reaped all registered processes; the launcher exited 0 with empty stderr.
This did **not** meet the 6-second bound. It was not merely slow final report
writing: the outer began at 06:56:08.072 UTC, the fresh STOP file was created
at about 06:56:15.033, and the supervisor's last RUNNING state was updated
at about outer +9.625 s. The supervisor/guard receipts remained interrupted
RUNNING records, with one durable prefix step and no fabricated outcome.

There are no phase timings that identify the specific blocking operation.
CIM, process inspection and source auditing are possible places to inspect,
but none is an established cause. Eventual zero residuals does not establish
deadline compliance. No third run was attempted and the real cost gate stays
closed.

## Reproducibility

Working directory: `C:\coding\py\line game`; Node `v22.22.3`.
The following are the exact checker commands, not instructions to rerun
their now-existing output paths:

```powershell
node web/tools/experiments/verify-v3-teacher-calibration-core-recovery-v1.mjs --run-root "C:\coding\py\line game\local_artifacts\multiplayer-20261023\v3-real-core-short-recovery-v1-r1-source" --out "C:\coding\py\line game\docs\verification\multiplayer-20261022\v3-real-core-short-recovery-v1-r1-core.json"
node web/tools/experiments/verify-v3-teacher-calibration-probe-recovery-v1.mjs --out docs/verification/multiplayer-20261022/v3-cost-synthetic-recovery-v1-r1.json
node web/tools/experiments/verify-v3-teacher-calibration-probe-recovery-v1.mjs --out docs/verification/multiplayer-20261022/v3-cost-synthetic-recovery-v1-r2.json
```

The first command ran only inside `run-v3-teacher-calibration-core-recovery-v1.ps1`;
its outer receipt records the exact child arguments and 45-second envelope.
The synthetic checker invoked the cost outer with `-Fixture`, an exact
prepared protocol hash and fresh outputs. Full runtime/model and implementation
hash maps are retained in the sealed protocols and receipts.

| Source | SHA256 |
| --- | --- |
| Native V3 core | `feda5c2f2dfc532c432bc136dfba3133c7e3eccedc9326cde9490eecc3c4355d` |
| Real-core checker | `e3e1c80b1e05e064540d2d9d385deda573edf9d89f58e4f70fdd5006739cb1d6` |
| Probe worker and loader | `5980ec7122e3c7c3e9732b8bdcbce38570bbed539db3f522e0edd8945d6a9f9a` |
| Data helper | `339954d3f69b908430ead016b6b6785b71e57526137241ff24e98ea6aa81098c` |
| Synthetic checker r1 | `fd6edced1a71d799fdb22334d66c6c2a59b681d15666c08c282ddad4919359dd` |
| Synthetic checker r2 | `8935788d0bfaca9e3f2b245fea5e4fb02288e482627d83be493ca3996de5e74c` |
| Cost outer, both rounds | `1a6688da695a96f8ac26e27282eb494de18a24c34e5b2ceb9a7e77c91971771c` |

| Receipt, relative to this directory | SHA256 |
| --- | --- |
| `v3-real-core-short-recovery-v1-r1-core.json` | `682bbaae5abf32da2aafc2187e5c660055aadfc0b919ab29c795e2612c777c9e` |
| `v3-real-core-short-recovery-v1-r1-outer.json` | `77d63519212739d4a36030c83a8cd9d93357ec94e1f8117d8007d117d558dcd7` |
| `v3-cost-synthetic-recovery-v1-r1.json` | `77e02a4b8f6a3eaaf82853d6a9902ef92101fad22006fee7b3a3b8d1a48c0a4b` |
| `v3-cost-synthetic-recovery-v1-r2.json` | `97bdeec95942b3f516bc2ba9eb334ec30b679d9a505816b68018cde3bafd8528` |

R1 raw tree: `local_artifacts/multiplayer-20261023/v3-cost-recovery-M2YPtT`.
R2 raw tree: `local_artifacts/multiplayer-20261023/v3-cost-recovery-aJaDQu`.
The r2 `outer-forced.json` SHA256 is
`a87451e6c66c893f4391b1eaea97f76f49a91e0bbc1e2bb573466252be98b59b`.
The first real-core source container also retains the original 14
implementation files under `implementation-sources`; current r2 changes
do not replace that snapshot. Raw prefixes and process logs remain local.

## Next mechanism, static direction only

A separate deadline executor should own the original absolute deadline and
already-verified process identities. Potentially blocking OS discovery,
source verification and report generation must not delay its stop/reap
path. Preserve exact run identity, process-creation identity, duplicate
exclusion, audit evidence, fixed budgets and a separately checked cleanup
result. Do not increase the original 6/60-second limits or disable identity
checks to obtain a PASS. This direction is unimplemented and untested.

For this preflight round: **real cost probes = 0; proposed 16-unit
continuations = 0; training updates = 0; product changes = 0**. No teacher,
strength, latency or Ultimate-admission claim follows from these results.
