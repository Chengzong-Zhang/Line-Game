# V2 mixed-provenance training adapter

This is implementation and synthetic verification evidence only. The new
experiment remains `teacherQualified: false`, `strengthVerified: false`,
`productionPromoted: false`, `candidateOnly: true`. No real v2 fitting or
promotion is established by this note. The stopped, incomplete v1 label run is
not treated as a complete dataset or a successful resumed experiment.

The authoritative producer contract is
[`heuristic-distillation-v2-contract.md`](heuristic-distillation-v2-contract.md).
New v2 assembly and independent audit consume `teacherSettings` in v2 protocols
and `config` in original v1/v3 protocols. They preserve original completed cell
and label references, join fresh execution identities to unchanged computation
identities, retain the original failure ledger, and enforce the original fixed
coverage and heldout boundaries. An old completed comparison cannot be silently
recomputed or relabelled. A new exhausted comparison remains an omission.

Every completed cell, including siblings of an omitted comparison, is checked
for its exact source, teacher, candidate, horizon and response; finite scores;
strict terminal kind; and finite nonnegative elapsed wall time no greater than
its original absolute cell budget. Protocol reads are cached within one
assembler invocation by full reference and rehashed before output; the
independent auditor reconstructs provenance separately.

## Accepted synthetic evidence

| Receipt | Result | SHA-256 |
| --- | --- | --- |
| `heuristic-assembly-fixture-v2-r3.json` | 25 checks; 42 samples in 18 episodes; 19.640 seconds inside its 25-second bound | `72c9e47c4b5cbc3d194b0c9fbbb2c8137498219494240fc385dc9d40d9473c8e` |
| `heuristic-loader-v2-r1.json` | 18 checks; 12.109 seconds for the entire test suite | `cb189f8d07f11134dabdd3a66f67d56163ce05215fc3b25bd2cb7f8999dc0309` |

The synthetic positive dataset is
`local_artifacts/multiplayer-20261023/heuristic-assembly-fixture-v2-r3/positive/assembled`.
It contains 16 original trial comparisons, an original complete v1 comparison,
mixed comparisons with exhausted and incomplete v1 provenance, new v2
comparisons, and unchanged early/SAC replay. Tests reject missing or duplicate
cells, source substitution, recomputed old cells, missing/substituted failure
provenance, wrong execution identities, rewritten inherited bytes, invalid
conditional targets, null scores and completed cells beyond their deadline.
They also preserve honest PASS/exhaustion omissions and reject physical heldout
aliases. The auditor independently rejects null scores and over-budget cells
even after the entire outer input/manifest chain is resealed.

The r1 synthetic attempt stopped at a leftover `full.config[name]` access; its
directory remains. R2 passed 20 checks before the stricter cell checks were
added. R2 evidence remains unchanged but is not the current-source gate. R3 is
the accepted source-bound assembly receipt. Loader suite elapsed time includes
multiple loads and rejection paths; it is not a single cold-start benchmark.

## Prepared, not yet executed

The v2 Python dataset/entry adapters and typed preparation/launch/dispatch
scripts are separate files. The numerical training core, conditional sampler,
optimizer transaction logic and accepted device core recovery remain unchanged.
The core SHA-256 remains
`c249e29b36692fd7608731933b5013d9d8ede4c44a4af1da8f4ea59f87f26805`.

New v2 entry recovery and typed launcher verification still need their own
bounded runs. `measure-multiplayer-heuristic-real-cost-v2.py` is prepared to use
the real v2 audit and v2 entry proof. It requires two separate fresh processes:
`cold-baseline` and `candidate-validation`. Each measures full imports, input
checks, loading, model/optimizer construction and complete mixed validation;
the candidate phase adds five ephemeral updates without exporting a model.
Each phase requires the agreed 90-second external hard limit.

The v2 training draft is not runnable: its actual assembly/entry hashes and
absolute total budget remain unset. Its 400 updates, interval 5, CUDA one thread,
batch 2, validation batch 4 and 40-second validation reserve remain a proposal.
Real cost evidence must precede any runnable configuration. Changing the
interval or recovered execution scope requires new corresponding evidence.

The remaining order is complete v2 producer proof, actual assembly, independent
audit, real loader and cost calibration, frozen runnable configuration,
supervised fitting, numerical export verification, then separate strength and
production admission. None of these later stages follows from the synthetic
adapter receipts alone.

The prepared real cost clock begins at the fresh Python process, so a passing
process-only report does not cover worker-host input hashing or the shared
supervisor's repeated input checks. Before fitting, a separate supervised cold
validation with zero formal updates and no model export must measure the whole
60-second segment. The already accepted numerical core is not being changed
preemptively to address that unmeasured cost.

## Subsequent entry and launcher results

The following later results supersede the pending entry/launcher statements
above without changing the earlier receipts or numerical core.

| Receipt | Result | SHA-256 |
| --- | --- | --- |
| `heuristic-entry-v2-cuda-r1.json` | 9 checks; 95.344 seconds internally, 105.546 seconds externally; exit 0, no timeout | `facb4fbbdae7fb8f8d3c897b3d7cdd307c8b3c3dc52d5404c787e147c941709f` |
| `heuristic-launch-v2-cuda-r1.json` | 10 checks; 85.481 seconds internally, 85.594 seconds externally; exit 0, no timeout | `332a93d9af2f6e88e9dd219ae8884b850da494c5fc1dea96e7d01b0a277cbebd` |

The entry checks establish exact new-loader acceptance, reuse of unchanged
numerical helpers, complete validation bucket equivalence, intentional
validation interruption and process-kill recovery with identical model,
optimizer, RNG, sampler and saved candidate bytes. Wrong data and forged
promotion flags are rejected. The launcher checks cover distinct preparation,
actual new process acknowledgement, duplicate refusal, pause/resume with the
original deadline, completed output preservation and corruption refusal, and
stopping a dispatched job when its acknowledgement is lost.

After the launcher run, the main supervisor was `COMPLETE` with no worker and a
completed original-deadline guard; the lost-acknowledgement supervisor was
`STOPPED` with no worker and a terminal guard. A process inventory found zero
matching Python/Node processes. The external execution receipts are stored
alongside the two verification receipts with the `-outer.json` suffix.

Real v2 assembly, cost calibration, the complete supervised cold segment,
fitting and numerical parity remain pending. The v2 numerical verifier is a
new thin adapter around the unchanged Torch export helpers and existing native
Node model-parity verifier; it has not yet run against a real v2 candidate.

## Actual assembly and the first loader bottleneck

The real v2 producer subsequently completed all 109 fixed labels, with 108
eligible placement targets. Its 1,659 inherited cells and 93 old labels were
preserved, and 213 new complete cells produced 16 new labels with zero exhausted
cells. This remains unqualified heuristic development data.

Real assembly and its independent target/provenance audit completed with 3,431
samples in 129 episodes. The dataset identity is
`445388db7ba21aed357f1aff6ceaf046af10decef4aef0bf006f16ad8c87cff9`;
the local immutable outputs are under
`local_artifacts/multiplayer-20261023/heuristic-real-assembly-v2-r1`.
The first real stdlib loader acceptance did not complete: it was explicitly
interrupted after an observation of 205.015 seconds and 20.094 CPU seconds.
The approximately 180-second intervention threshold was applied after slow
progress was observed, so this is not a preregistered timing failure. See
`heuristic-real-loader-v2-r1-interrupted.json`. Assembly/audit outputs were
preserved; no real cost calibration, fitting or model export followed.

A bounded 25-second observation of the unchanged loader recorded 10,855
completed content hashes consuming 17.235 seconds, 10,855 completed canonical
path resolutions consuming 5.469 seconds, 21,708 stat calls consuming 2.000
seconds, and only six sealed-JSON reads consuming 1.157 seconds. It was still
validating input maps. The outer process exited at 25.531 seconds with the
intentional diagnostic exit 75, without reaching its 30-second hard timeout.
See `heuristic-real-loader-io-diagnostic-v2-r1.json` and its `.outer.json`.
Function timings can be nested and are not additive independent components.

The actual maps contain 5,976 audit references, 5,842 manifest input references
and three source references: 11,821 entries but only 5,976 raw unique paths.
This supports eliminating repeated reads; it does not by itself explain all
205 seconds of the first attempt or prove that another bottleneck is absent.

The execution loader now merges expected identities before IO, refuses a
conflicting hash for an original path or canonical/physical alias, and hashes
each unique reference during every loader invocation. Heldout path and physical
alias guards remain before content reads and before canonical reuse. The reuse
key includes the actual device/inode as well as the canonical path, so Windows
case-sensitive files cannot be collapsed solely by case-folding. There is no
cross-invocation timestamp-only hash cache or new concurrent IO layer.

The original loader bytes remain in
`web/tools/experiments/multiplayer_heuristic_dataset_v2_before_unique_io.py`,
SHA-256 `27ec8fd39071d7658e43c3ee29c18df658130ecd7bfe893b3e34f0d40ae9c9e2`.
Neither completed assembly file binds this execution loader. The existing
numerical core and supervisor remain unchanged. The earlier loader/entry
receipts are historical source snapshots; the modified loader needs new
targeted checks and source-bound entry evidence before real cost calibration.

The next real loader acceptance will save partial phase progress, separating
reference verification, each episode's byte hash, sealed JSON processing,
sample validation, sampler checks and final full content rehash. That run is
bounded externally at 90 seconds and is not a single cold-load benchmark.
Actual direct costs and the complete supervised segment still follow it.

The 60-second training segment is a chosen, currently recovered execution scope,
not the user's one-second gameplay-response requirement. If the complete real
hashing and validation cannot fit it, a new explicit configuration and matching
recovery evidence may use a longer training segment while preserving durable
per-update transactions and the unchanged original total deadline. Validation
frequency is also separate from checkpoint durability; neither is being changed
before measuring the real costs.

## Unique-reference serial result and bounded parallel IO

The first narrow fixture failed on a callback-name collision; the second
correctly rejected a bad alias hash but its verifier expected a later conflict
message. Both failure receipts and local trees remain. The corrected serial
fixture r3 passed seven checks in 7.468 seconds, including exact original
manifest/42 rows/files equality, unique-reference hash counts, alias conflicts,
Windows case-fold collision with distinct physical IDs, and fresh-call drift
and missing-file rejection.

The real serial loader r2 was killed and reaped at its original external
90-second limit (outer elapsed 90.031 seconds). Its last sealed partial at
88.219 seconds had checked 5,504 of 5,976 unique references and had not entered
episode processing. This establishes that duplicate elimination alone does
not address the measured real unique-file IO cost. It is not a loader PASS.

The next execution adapter revision first resolves and physically checks all
references and conflicts, then uses eight threads for complete byte hashing
in one MiB chunks. It assembles the file map in the original order. Different
canonical hardlink paths may still be hashed separately; no input check is
omitted. Its cache remains local to one load invocation. The real verifier's
final complete rehash also uses eight threads with fresh content reads and no
reuse of the loader's verified hashes. An exception waits for submitted pool
work to settle; the independent process timeout still bounds the whole run.

The accepted serial execution source is retained at
`web/tools/experiments/multiplayer_heuristic_dataset_v2_unique_serial.py`,
SHA-256 `4fe74eef5e012fb102bee0a7bbce48f38bc382dc9dccd4287da5b878f1be1e73`.
The parallel revision has not yet passed its targeted fixture or real loader
acceptance. All candidate-only and closed promotion boundaries remain.

## Parallel fixture, episode cost, and explicit scope change

The parallel IO fixture subsequently passed nine checks in 7.704 seconds
(`heuristic-loader-parallel-io-v2-r1.json`). The real r3 stopped on a transient
Windows diagnostic-file sharing error. A bounded one-second replace retry was
added only to that verifier, and active partial-file reads were avoided.
Real r4 then reached episode108 of129 before its unchanged external90-second
limit. At89.641 seconds, unique-reference normalization/hash took3.515/3.422
seconds, sealed JSON processing44.969 seconds, and sample validation32.423
seconds. The outer process killed/reaped at90.140 seconds. This remains a
failed acceptance with preserved phase evidence, not a successful load.

The parent approved a new loader acceptance with an external240-second limit,
followed by a distinct actual entry recovery scope of300-second workers and
candidate validation every25 updates. The original60-second scope and all its
evidence remain unchanged. Durable checkpoints still occur every update.
The absolute budget for any later real fit remains at most7,200 seconds and
must be frozen only after costs and supervised cold acceptance.

`require_proof_bundle` first validates the new actual entry-scope proof and
then validates the original core proof using that proof's original5/60 fixture
configuration. The latter is explicitly only a numerical/device/source
anchor. It cannot by itself authorize300/25. The new derived scope verifier
runs52 synthetic updates, interrupts validation at25, kills after committed50,
compares resumed and clean optimizer/model/RNG/sampler state, checks retained
candidate bytes, and exercises independent supervisor recovery without moving
its original total deadline. The old numerical core and supervisor are not
modified. These new scope checks are prepared, not yet accepted.

The new scope300 draft retains the same parent, losses and400-update sampling
schedule. The fresh cost processes have internal240/external270-second limits.
Candidate calibration covers25 updates with the actual double-stat input
controls and full optimizer/model/RNG/sampler serialization, atomic persistence,
checkpoint/progress writes and two-state retention. Those local cost-only
checkpoints use a distinct schema and cannot resume formal training. Their
total step timing, not the isolated numerical update timing, informs budgeting.
The cold probe uses a300-second worker,330-second supervisor total, and360-second
independent monitor. None of these prepared settings is a completed run.

## Completed real loader acceptance r5

`heuristic-real-loader-v2-r5.json` records
`PASS_REAL_UNQUALIFIED_HEURISTIC_LOADER_V2`: 3,431 samples, 129 episodes and
5,977 bound input files. The loader completed at 124.313 seconds, and the
phase-tracked verifier plus independent complete rehash finished in 128.907
seconds. The external 240-second wrapper exited 0 and reaped the process in
129.797 seconds. These are diagnostic acceptance timings, not a controlled
exclusive benchmark or actual supervised-training throughput measurement.
No repeat is needed to select a faster timing. The earlier failed/interrupted
receipts remain unchanged.

Static review found that a preliminary scope self-check proof could survive
a later test failure with a consumable PASS status. The verifier now writes
every disk self-check artifact with `SELF_TEST_ONLY_SCOPE_GATE_FIXTURE`, verifies
that the normal gate refuses it, and uses a process-local mock only for exact
self-check paths. It stops the mock in success and exception cleanup paths.
Only after all checks finish does it write the final accepted proof. The
production gate has no provisional-proof bypass. Root and the independent data
reviewer both confirmed this static fix; runtime recovery acceptance remains
a separate pending step.

## Completed execution after actual scope recovery

The actual scope proof, two complete cost calibrations, typed-launch recovery
and one real supervised cold segment subsequently passed. The authorized
scope300 real fit completed 400 updates and 16 candidate validations within
the unchanged original 7,200-second budget. It used five worker attempts,
including two hard-kill recoveries from durable states at updates 296 and 400.
The saved validation rule selected update 325.

The selected candidate passed complete saved-metric revalidation, Float32
round-trip, CPU/CUDA parity and actual Node inference on 96 probes. The
numerical wrapper exited 0 without timeout in 150.938 seconds. All processes
were reaped; the final guard status was `COMPLETE_BEFORE_ORIGINAL_DEADLINE`.
Exact receipts, config/source hashes, candidate metrics and all timeout events
are recorded in `heuristic-training-scope300-v2-r1-summary.json` and explained
in `heuristic-v2-fit-result-20261023.md`. Lower new-target CE accompanies higher
old-data CE, so no broad capability gain is claimed. The four candidate-only
flags and all separate strength/browser/promotion gates remain unchanged.
