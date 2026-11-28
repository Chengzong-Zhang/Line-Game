# Heuristic distillation v2: explicit new execution and mixed cell provenance

This is an appended implementation contract. The v1 protocol, original global
deadline, completed artifacts, four exhausted cells, stopped worker, failure
receipts and missing complete union remain unchanged. V2 is a new experiment;
it is not a successful resume of v1, a refund or an extension of an old budget.
No real job is authorized by this document alone.

## Unchanged scientific inputs

Keep the exact fixed 109 source states (85 train, 24 validation), including the
16 original v3 trial states and the other 93 states. Keep exclusions, source
observations, trajectories, splits, frozen runtime/weights, minimax proposals,
candidate order, teacher identity, 12/24 horizons, medium/simple responses,
temperature and leaf settings. Never read heldout episode bodies, replace a
failed state, relabel PASS, relax coverage or promote an unqualified model.

All protocols, ledgers, unions, proofs, assembled datasets, audits and candidates
retain these exact booleans:

```json
{"teacherQualified":false,"strengthVerified":false,"productionPromoted":false,"candidateOnly":true}
```

The evidence tier remains `UNQUALIFIED_HEURISTIC_DISTILLATION_DEVELOPMENT`.

## Schemas and producers

The producer is `web/tools/multiplayer-heuristic-distillation-unqualified-job-v2.mjs`.
Its library and typed launcher use the same basename with `lib-v2.mjs` and
`launch-v2.mjs`. New schemas use the unchanged prefix
`lifeline-heuristic-distillation-unqualified` and these suffixes:

- `job-v2`, `protocol-v2`, `inheritance-ledger-v2`, `failure-ledger-v2`;
- `proposal-record-v2`, `cell-record-v2`, `checkpoint-record-v2`,
  `cell-absolute-budget-v2`, `label-record-v2`, `progress-v2`;
- `manifest-v2`, `verification-v2`, `recovery-verification-v2`.

The real producer completion status is `COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_V2`;
the fixture status is `COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_FIXTURE_V2`.
Proofs retain `verifierRole: "producer-completion-integrity-only"` and
`independentAuditRequired: true`. Completion remains separate from independent
assembly audit, fitting, numerical parity, playing strength and promotion.

## Per-cell origin contract

Keep the v1 union's top-level source, selection, trial, teacher, settings, flags,
qualification-failure and exhaustive-selection fields. Add
`oldFailureLedgerRef` and `inheritanceLedgerRef`. A reference is
`{path, sha256}`; a protocol reference also has `identity`, the hash of its
unsealed body. Paths are absolute. Each entry keeps
`sampleRef`, `status`, `fitEligible` and has this exact origin layout:

```text
origin: {
  proposalOrigin: { protocolRef, proposalRef },
  cellOrigins: [{
    computationCellIdentity, protocolRef, cellRef, budgetRef,
    supersededFailureRefs: [{
      protocolRef, status: "BUDGET_EXHAUSTED" | "INCOMPLETE",
      computationCellIdentity, cellRef: ref | null,
      budgetRef, checkpointRef: ref | null
    }]
  }],
  labelOrigin: { protocolRef, labelRef } | null
}
```

`cellOrigins` follows proposal candidate order, then horizons `[12,24]`, then
responses `["medium","simple"]`. There is exactly one result origin per
expected calculation. Its protocol schema determines its wrapper schema; old
v3 and v1 records are never resealed as v2. Failure references must appear in
the frozen old failure ledger, must match this same calculation and source,
and must never identify a COMPLETE result. An untouched calculation has no
old failure reference. The failure ledger binds the old STOP/partial and fixed
bucket failure receipts, old protocol and original global budget, and every
old exhausted/incomplete cell, budget and checkpoint that exists.

Its exact fields are `schema`, the four flags, `evidenceTier`, `fixture`,
`oldProtocolRef`, `oldAbsoluteBudgetRef`, `stoppedSupervisorRef`, `stopMarkerRef`,
`oldStopSummaryRef`, `oldCoverageFailureRef`, `failures` (the exact failure
objects above) and an explanatory `boundary`. The inheritance ledger has
`schema`, flags, `evidenceTier`, `fixture`, `oldProtocolRef`,
`oldFailureLedgerRef`, `exhaustiveSelectionRef`, `sourceLateDatasetIdentity`,
`entries`, `reusedCells`, `reusedLabels`, `selectionCount`, `inheritedEntries`
and `newEntries`. Each inheritance entry is
`{sampleRef, proposalOrigin: object|null, cellOrigins: [], oldFailures: [], labelOrigin: object|null}`.
Its cell origins contain only original COMPLETE results; its oldFailures are
the matching subset of the failure ledger. An inherited complete label must
match this ledger entry's original complete cell set, proposal and label refs.

Every completed old cell is inherited byte for byte. Every completed old label
is inherited byte for byte with its original full cell set and proposal. Only
mixed or entirely new completed comparisons receive a new v2 label wrapper.
The teacher's inner proposal/cell/label format remains v3, including its exact
conditional target meaning. An exhausted v2 cell remains a terminal omission
under v2 and cannot silently acquire another v2 budget.

## Computation identity versus execution identity

The teacher's inner `cell.cellIdentity` is unchanged:

```text
computationCellIdentity = H({teacher, sourceIdentity, point, response, horizon})
executionCellIdentity = H({protocolIdentity, computationCellIdentity})
```

A new v2 cell wrapper and checkpoint carry `executionCellIdentity` and
`computationCellIdentity`. Its original absolute budget carries both identities,
the new v2 protocol identity, `createdEpochMs`, `timeMs`,
`originalDeadlineEpochMs = createdEpochMs + timeMs`, and
`noResumeBudgetExtension: true`. The budget also keeps
`cellIdentity = executionCellIdentity` for an unambiguous execution identifier.
The wrapper binds its exact `cellBudgetSha256`.

After an unexpected v2 exit, the existing v2 execution and deadline are reused;
replay, startup and downtime count against that same deadline. New v2 execution
of a missing calculation has a new original budget only because it belongs to
this explicitly new experiment. Old artifacts and deadlines stay immutable.

## Execution repair

Worker segments remain 60 seconds and new cell budgets remain 30 seconds.
Freeze explicit safety and startup margins in the new config. Before creating
a new budget, require enough remaining segment time for the entire cell budget
plus both margins. During a cell, check control at the safe segment end, not
at the old segment midpoint. STOP, PAUSE and the new original global deadline
still apply. Synchronous overrun is not represented as successful completion.

Verify each immutable input once per worker, retaining the verified parsed
value for that worker. Do not repeat the full restoration scan and then rebuild
every completed state's engine/teacher before reaching the current state.
Completed results still receive complete source/hash/schema/identity checks.
Cache teacher construction only by explicit frozen model/policy/settings and
source-rule identity; preserve current-state source checks for every proposal
and calculation. A corrupt reference, checkpoint, budget, source or completed
result fails closed rather than being skipped by a cursor or cache.

## Counts, audit and release gates

Keep `selectionCount = entryCount = 109`, `inheritedEntries = 16` (original
trial ID membership) and `newEntries = 93` (the remaining fixed IDs). These
counts do not mean that v2 recomputed 93 states. Report reused v1/v3 cells and
labels, newly computed cells/labels, omissions and pending calculations
separately. Do not infer old trial membership from the new origin shape.

The independent v2 assembly audit must reconstruct every source join and target
from the mixed protocol refs, verify all inherited original bytes and failure
provenance, maintain heldout isolation and all existing nonempty coverage gates.
The pipeline remains producer proof, assembly, independent assembly audit,
loader, bounded actual cost calibration, then separately authorized fitting.

Before a real launch: new interruption/resume, hard exit, immutable inheritance,
checkpoint/result/source corruption, failure-origin rejection, duplicate lease,
STOP/PAUSE, original budget and complete-union recovery fixtures must pass.
Also measure actual restoration with the 1363 completed v1 cells; a tiny fixture
alone does not establish the repaired startup cost. Freeze the new total budget
from that explicit cost evidence, supervise independently, and retain clear
stop/pause controls. No real launch, training or promotion has happened here.

## Appended restoration observation and bounded I/O revision

The first actual preflight (`heuristic-v2-actual-restoration-cost-r1.json`)
measured 31.927 seconds from supervisor spawn to the first admissible missing
cell. It inherited 1363 v1 and 296 trial complete cells and computed zero new
cells. Worker entry to admission was 10.233 seconds, including 9.904 seconds
of context validation. The remaining time includes supervisor/host startup and
their input checks; the measurement does not isolate each component. This
observation does not meet the unchanged 15-second restoration gate.

The dedicated `supervise-multiplayer-heuristic-job-v2.mjs` retains the original
supervisor's input list, poll checks, leases, interruption/recovery, deadlines
and failure behavior. Its only scheduling change is at most 16 concurrent
filesystem hash checks, with results reconstructed in the original input
order. `multiplayer-heuristic-transport-v2.mjs` selects that dedicated copy;
the old supervisor and transport remain unchanged. The v2 worker applies the
same bounded input concurrency after heldout paths and physical aliases have
been blocked. Its per-worker cache deduplicates concurrent reads, but even a
cache hit still performs the path/physical alias guard. All started checks
settle before a failure is returned. A fresh recovery receipt and fresh full
actual restoration measurement are required for these source bytes.

Recovery r4 exposed an existing cooperative-control race after input scanning
became faster: a worker could save `STOPPED` and exit 0 before the supervisor's
next poll set its cancellation flag. The old generic ordering rejected that as
an incomplete successful exit. Only the dedicated v2 copy now recognizes a
durable worker `PAUSED`/`STOPPED` state before checking whether exit 0 requires
`COMPLETE`; corrupt/fatal exits still take precedence. A deterministic fixture
must reproduce cancellation-null plus worker exit 0 and require terminal
`STOPPED`. The r4 failure receipt is preserved rather than reclassified.

The cooperative branch also requires the still-present matching control marker,
the current attempt and actual worker PID, expected supervisor identity, and
normal exit 0 without a signal. A stale `STOPPED` progress snapshot without
that marker must be rejected. The typed launcher and its new transport now
use the same bounded complete-input checks. Cost-only protocols expose explicit
validation-only commands and may use the actual typed handshake with
`restore-cost`; ordinary protocols cannot use this mode to produce completion
without cells. Separate validation stage timings are not an actual handshake;
the measurement records which launch boundary was directly observed.
