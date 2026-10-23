# V3 Job deadline mechanism v2 r1: failed first-case result

Status: **FAIL_MECHANISM / ONE EXECUTION / NO RETRY / REAL COST NOT ADMITTED**.

The sole authorized v2 r1 suite stopped at `01-normal`. The guardian rejected
setup because the original 2,000 ms admission threshold had already elapsed.
It did not call `Guardian.Run`, create a run Job Object, create or Resume the
controlled Node root, or write a counter step. The remaining four cases did
not run. This is a preserved cold-entry admission failure, not a successful
Job lifecycle test or a measured failure of `PROC_THREAD_ATTRIBUTE_JOB_LIST`.

This document adds a result beside the frozen protocol and source snapshot.
It does not edit or replace their bytes. No compilation, retry, cost probe,
calibration continuation, training update or product change was performed
while preparing this report.

## Frozen scope and execution

The frozen manifest is
`docs/verification/multiplayer-20261022/v3-cost-job-deadline-v2-r1-manifest.json`,
SHA256 `95fc3959e57559ff5f65264abc916d221d726f4ee5eb0fd6651e25df1c63c6c0`.
The protocol retains the historical `draft` filename; its frozen SHA256 is
`6aca015ec686a4068b336a2c6f99caa8d2ff03f1b8a65bc57fa95d02f55634e2`.

The approved limits were unchanged: one 60,000 ms outer envelope, external
checker termination target at 55,000 ms, each case strictly below 6,000 ms,
admission STOP at 2,000 ms, Job termination target at 4,000 ms with accepted
invocation interval `[4000, 5000)` ms, guardian fallback target at 5,000 ms,
and a 3,000 ms final-suite reserve. Retries and resume were forbidden.

The recorded environment was Windows `10.0.26200`, PowerShell `7.6.5`,
`.NET 10.0.11`, and Node `v22.22.3`. The exact invocation, transcribed from
the executor's command and return by the root task, was:

```powershell
& 'C:\Users\zcz\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe' -NoLogo -NoProfile -NonInteractive -File 'C:\coding\py\line game\web\tools\experiments\run-v3-cost-job-deadline-gate-v2.ps1' -RunRoot 'C:\coding\py\line game\local_artifacts\multiplayer-20261023\v3-cost-job-deadline-v2-r1' -Out 'C:\coding\py\line game\docs\verification\multiplayer-20261022\v3-cost-job-deadline-v2-r1-outer.json' -Manifest 'C:\coding\py\line game\docs\verification\multiplayer-20261022\v3-cost-job-deadline-v2-r1-manifest.json' -ExpectedManifestSha256 '95fc3959e57559ff5f65264abc916d221d726f4ee5eb0fd6651e25df1c63c6c0'
```

Executor session `17506` returned exit code `1`. This command is an execution
record, not authorization to run it again. The run directory already contains
an immutable envelope and cannot be reused for another attempt.

## Observed sequence and timing

The outer origin was epoch `1792744619243`; its original deadline was
`1792744679243`. The checker origin was QPC `3524028569369`, and the case
origin was QPC `3524064142163`, at frequency `10000000`. The 3,557.2794 ms
between checker entry and the case origin includes several preparation
operations. It is not a separately measured compilation time.

| Observation | Recorded time and scope |
| --- | --- |
| Guardian process bound by the observer | Case +121.3918 ms journal entry; PID `35636`, creation FILETIME `134372182242870762`; exact PowerShell image bound by a held witness |
| Guardian setup rejection | Guardian event elapsed 2,887.3429 ms; observer received it at case +2,960.5162 ms |
| Rejection reason | `Original STOP threshold reached before dispatch; no budget extension` |
| Dispatch fields | `rootCreated=false`, `entryResumed=false`, `stopSent=false`, `duplicate=false`, `realCostAdmitted=false` |
| Observer cleanup attempt | Case +3,106.7856 ms; exact guardian handle targeted; this was failure cleanup, not the scheduled five-second fallback |
| Cleanup error | `Exception calling "Terminate" with "1" argument(s): "TerminateProcess failed; Win32=0"` |
| Case result closed | Checker-reported post-close time 3,350.6607 ms |
| Case close externally received | Outer QPC `3524098429108`; `(3524098429108 - 3524064142163) / 10000000 * 1000 = 3428.6945` ms after the original case origin |
| Suite close externally received | Outer +8,560.0374 ms; checker status `FAIL_MECHANISM` |
| Checker exit externally observed | Outer +8,829.9316 ms; PID `94848`, creation FILETIME `134372182199802095`, exit code `1` |
| Outer report before write | 9,207.1714 ms in the outer receipt |
| Outer report after close | `OUTER_CLOSED` reported 9,349.9955 ms in the executor return, later transcribed into the execution-observation receipt |

The case's failure report arrived inside six seconds and the outer failure
returned well inside its 60-second envelope. Those facts do not convert the
failed normal-lifecycle case into PASS. In particular, the required guardian
exit observation is absent: `guardians[0].exitObservedMs=null`, and there is
no `guardian-exit-observed` journal row. The timer reports
`fallbackFired=false`; this does not certify successful forced termination.

The journal contains exactly three rows: `guardian-spawn-bound`,
`guardian-event`, and `forced-cleanup-attempt`. It contains no root binding,
Resume, member binding, Job accounting, fixture step or guardian final report.

The outer post-close time comes from the tool return, not an independent raw
logger or a second native held-handle observer of outer exit. It should not
be described as independent proof of the outer process's exact exit time.

## What this execution actually covered

| Layer | Evidence from r1 | Boundary |
| --- | --- | --- |
| Frozen source and manifest checks | Outer reports `sourcesUnchanged=true`; checker records the complete source map; original source copies remain under `run/sources` | These are source-identity observations, not Job runtime acceptance |
| Checker-side C# load | The checker reached `HandleWitness.OpenVerified` and armed its guardian timer after its own `Add-Type` | The frozen C# was compiled/loaded sufficiently for those observer APIs; no separate compiler duration or compiler log was captured |
| Guardian PowerShell entry | Its setup rejection event was received; `enteredGuardian` was still false on that frozen code path | The guardian process and admission logic ran |
| Guardian-side `Add-Type` | Unknown whether reached, started, or completed | Several preflight calls use the same `Assert-BeforeStop` error, before/during source hashing and before/after `Add-Type`; there are no phase markers |
| Controlled Node dispatch | Zero controlled root creation, zero Resume, no fixture directory or counter evidence | The failure occurred before `Guardian.Run`; it is not a Node/game decision failure |
| Run Job Object and atomic membership | Not reached | No runtime evidence for Job creation, limits, JOB_LIST atomic membership, handle inheritance, or root/descendant admission |
| Four-second Job termination | Not reached | No Job existed and the stress case did not run |
| Five-second observer fallback | Armed; not fired | Its actual termination behavior and timing remain untested |
| Failure cleanup | One held-handle `Terminate` attempt, which reported an error | No successful termination result and no durable held-handle exit acknowledgement; cause of the `Win32=0` error is not established here |
| Independent process observation | Checker exit observed by outer; guardian witness was initially bound | Initial binding is not the missing guardian-exit proof |
| Case and suite failure reporting | Closed acknowledgements received under the unchanged deadlines | This supports timely failure reporting for this attempt, not successful normal or forced lifecycle behavior |

Because the guardian reports `GUARDIAN_SETUP_REJECTED`, the frozen PowerShell
catch branch was entered before `$enteredGuardian = $true` and before
`Guardian.Run`. All run-Job/native-create work is inside `Guardian.Run`.
This supports **not reached** for those actions rather than assuming they
ran successfully without emitting events. It does not identify which earlier
preparation operation used the admission budget. There is no evidence here
that CIM, file hashing, PowerShell startup or guardian compilation was the
dominant cause.

## Case and process accounting

| Frozen case | Result |
| --- | --- |
| `01-normal` | FAIL: cold-entry setup exceeded the original admission threshold; zero fixture dispatch |
| `02-stress` | NOT RUN; no blocked-handler isolation, fixed detached tree, active-duplicate or Job-kill evidence |
| `03-host-before-resume` | NOT RUN; no suspended-root last-job-handle-close evidence |
| `04-host-after-resume` | NOT RUN; no running-tree host-death evidence |
| `05-admission-rejections` | NOT RUN; the observed time rejection is not evidence for the planned source/token/existing-output negative cases |

The suite field `completedCases=1` counts one finalized **failed case report**;
it does not mean one passed test. Passed cases: `0/5`. Attempted cases: `1/5`.

The later root-task snapshot at `2026-10-23T08:47:09.2955482+00:00` showed
only the pre-existing browser server PID `41680` among the listed relevant
processes. That server was not terminated. This later snapshot is distinct
from held-handle exit proof and cannot supply the missing guardian exit
record or prove cleanup occurred by a particular earlier deadline.

The execution observation records unchanged hashes for `GameEngine.js`,
`AIEngine.js` and `MultiplayerSearch.js`, matching the frozen manifest. Its
scope remains a post-run source/process observation. No product change,
real cost probe, 16-unit continuation run, training update, playing-strength
evaluation or release was performed in this mechanism attempt.

## Evidence identities

Compact receipts are under `docs/verification/multiplayer-20261022/`.
Execution trees and logs stay local under
`local_artifacts/multiplayer-20261023/v3-cost-job-deadline-v2-r1/`.

| Artifact | SHA256 |
| --- | --- |
| Frozen protocol `v3-cost-job-deadline-v2-protocol-draft.md` | `6aca015ec686a4068b336a2c6f99caa8d2ff03f1b8a65bc57fa95d02f55634e2` |
| Frozen r1 manifest | `95fc3959e57559ff5f65264abc916d221d726f4ee5eb0fd6651e25df1c63c6c0` |
| r1 outer receipt | `d6be0286492b26aa7561d6527831bab11820d358ea0e7f9d51603f57e4fe3ac1` |
| r1 execution-observation receipt | `d7020ae3dc99b8bb6285ef6a88676bef6acdbcbc83a6ac0feda4c0257db1e2b7` |
| Local `gate-result.json` | `a011c87df339da31e846a30ff44686a4a85f43c4ca46b455e49bca601f34aa54` |
| Local `gate-envelope.json` | `5e3273aca72c6b4d11075498150a6f07f9c8be37079a4c53f5da05816da9514a` |
| Local `cases/01-normal/result.json` | `c19d747458b36e401da655db7dae3584bdb909ce804e877d9d8d64d672aa8155` |
| Local `cases/01-normal/journal.ndjson` | `ba35c6895738935a782fd78ca1d9d4c53d1ffb0ab8068f239d0bc9da0a3b810c` |
| Local `cases/01-normal/run/request.json` | `6b301b2ebae31b27ac519620692e48aaebfe083d2db1893125cc693a7673e337` |

The journal's final record seal is
`52b1bd0f0f48064466c5396abefa849c57304b69afa6f3d079f5d3feaa8910a4`.
It is distinct from the whole-file SHA256 above.

| Frozen implementation | SHA256 |
| --- | --- |
| `v3-cost-job-guardian-v2.cs` | `89891883a80f532a80f700340b3a8d9c879ce9afd8f74317fce26d1d2b1c846b` |
| `v3-cost-job-guardian-v2.ps1` | `8d362604b8f35e87b02f9219647dbf345ba796ae2b4b8937fdcf9e9956ee2463` |
| `v3-cost-job-controlled-entry-v2.mjs` | `2af4cae5d22f57705479fb4490a980e4e8336a8f87fae93cd09a1732b9f48584` |
| `verify-v3-cost-job-deadline-v2.ps1` | `01059c70e900eb53382459d5676f5321fc0fa53a0990b06beb944d06a70925fe` |
| `run-v3-cost-job-deadline-gate-v2.ps1` | `f4eb7c214adb8fbcdc18bdd42f8a95e9e6218c1e340bd638fab66f9e3f76d2e7` |
| `v3-cost-job-deadline-v2-implementation-static-review.md` | `44d97ee373b247807a7b4f82577e34ffb229dd201827bf55db1cd8d9ee1a8685` |

Runtime executable hashes, product hashes and seven source-copy mappings are
retained in the manifest rather than duplicated as a second authority here.
The artifact hashes above were read from the saved files while preparing this
report. Journal-chain verification and independent diagnosis are separate
review activities; writing this report does not itself certify their results.

## Minimal next decision; no new execution authorized

The immediate blocker is cold admission before the run Job mechanism was
entered. The mechanism cannot yet be accepted or rejected on atomic Job
creation, forced termination, or host-death cleanup performance. Increasing
the 2/4/5/6-second targets, silently warming a helper, rebasing a case clock,
or retrying r1 until it succeeds would change the frozen question and is not
an admissible interpretation of this result.

Before proposing a separately versioned gate, statically settle two narrow
issues: provide distinguishable phase evidence around startup/hash/compile
and admission; and preserve an observed guardian exit or an explicit unknown
state after setup rejection, including any failed termination attempt. Any
proposal to use a prebuilt, source-bound guardian must be explicit in a new
build/launch manifest, with cold launch and all measured work still charged
to the original prescribed clocks. This report neither builds that artifact
nor decides that it would pass.

The existing v1 admission continues rejecting v2 receipts. The v1 r2's 14
successful business-recovery subchecks and the separate real-core short
recovery PASS retain their original scopes; they do not fill the four
unexecuted v2 cases or the missing normal-lifecycle proof. Real cost admission
remains **false**, and all new training and promotion remain **not run**.
