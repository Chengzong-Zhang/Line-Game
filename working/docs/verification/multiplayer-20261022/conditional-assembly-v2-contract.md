# Conditional data assembly v2

Historical implementation status: v3 fixture r3 passed 29 checks on 42 synthetic samples,
18 trajectories and 48 synthetic qualification units in 9.683 seconds; see
`conditional-assembly-v3-fixture-r3.json`. This includes player-specific teacher
identities, early-audit manifest-byte binding, trial-to-qualification action
binding and explicit v3 proposal-strategy identities. Prior r2 and the initial
22-check v2 receipts remain historical snapshots. No real inputs have been
assembled. The v1 trainer remains closed; v2's exact schema is finalized before
recovery, and real fitting requires current device recovery plus real data audit.
The subsequent explicit append-provenance adapter passed its separate r1 fixture:
17 checks in 20.840 seconds, including a fresh native control and 47 inherited
terminals plus one synthetic suffix. See `conditional-append-fixture-v1-r1.json`.
The earlier r3 remains a historical snapshot, not a current-adapter receipt.

## Entry points

- `web/tools/assemble-multiplayer-conditional-v2.mjs CONFIG OUTPUT` creates a new
  dataset. It never runs a teacher, a game, a network fit, or a GPU operation.
- `web/tools/verify-multiplayer-conditional-assembly-v2.mjs OUTPUT REPORT`
  independently reconstructs source joins, target probabilities, source coverage,
  episode splits, exclusions, sampler buckets and qualification outcomes. It does
  not import the assembler or its validators. Both use a format-only IO helper.
- `web/tools/verify-multiplayer-conditional-assembly-fixture-v2.mjs ROOT REPORT`
  exercises synthetic six-node records and deliberately missing heldout files.
  Fixture outcomes cannot qualify real labels or enable fitting.

The configuration schema is
`lifeline-multiplayer-conditional-assembly-config-v2`. `fixture` is explicitly
boolean. Every entry in `inputs` has a saved `path` and exact byte `sha256`:

`lateManifest`, `canonicalAudit`, `selection`, `costExclusions`,
`qualificationProtocol`, `qualificationVerification`,
`qualificationTeacherProtocol`, `qualificationTeacherVerification`,
`fullLabelProtocol`, `fullLabelVerification`, `earlyManifest`, `earlyAudit`,
`sacManifest`, and `sacAudit`.

An explicit `qualificationEvidence: "native-v3-append-v1"` additionally requires
`qualificationAppendProtocol` and `qualificationAppendVerification`. The original
`qualificationProtocol` / `qualificationVerification` still reference the failed
parent v3 evaluation. No original receipt is rewritten or relabeled as passing.
The default qualification path remains `native-v2` or `native-v3`.

`teacherVersion` is explicitly 2 or 3. Every teacher/qualification protocol,
verification, unit and label schema must carry that same version; v1 is rejected.
The v3 real job completion status is `COMPLETE_FIXED_TEACHER_V3_JOB`. Leaf math
still carries the distinct v2 leaf-contract identity.

JavaScript seals retain native `JSON.stringify` identity. The IO reader also
validates existing Python seals against their saved numeric tokens, preserving
the distinctions between `1.0` and `1`, exponent spelling, and negative zero.
Neither algorithm treats an arbitrary `PASS_*` string as accepted evidence.

## Required upstream evidence

The real late canonical audit retains the exact status and verifier hash from
`teacher-qualification-contract-v1.md`. The fixed selection is exactly sixteen
train states at ply 96 or later, with eight qualification states and four permanent
cost exclusions. Qualification must retain the selected v2/v3 schema, exact real completion
status and evidence tier, all 48 result/audit references, the twelve-label/two-per-
player gate, and all eight qualified first choices. The assembler and independent
auditor recompute teacher-minus-medium and teacher-minus-GNN from the 48 saved
terminal outcomes under both response policies. They validate native replay
receipt hashes but do not rerun expensive native scoring.

For each of the sixteen trial samples, the saved proposal and optional label
must match the fixed source state, teacher and leaf identities; reported
eligibility is reconstructed from those artifacts. Each qualified sample binds
the proposal and label byte hashes and the exact teacher, medium and GNN first
choices. Each of the 48 protocol units, result unit identities, source-state
hashes and first recorded actions must agree with those choices. The fixture
rebinds outer hashes before checking deliberately changed first choices, unit
identities and initial-state hashes in both the assembler and independent audit.

The full-label job is a separate protocol, prepared only after qualification.
The current teacher job deliberately refuses this scope; the following fields
are a required future interface, not evidence that a real full job exists:

| Full-label field | Required value |
| --- | --- |
| protocol schema | `lifeline-fixed-teacher-protocol-v2` or `-v3`, matching the trial |
| `config.mode`, `config.labelScope` | `labels`, `full` |
| `qualificationIdentity` | accepted qualification protocol identity |
| `qualificationTeacherProtocolIdentity` | fixed-sixteen teacher protocol identity |
| `sourceLateDatasetIdentity` | canonical late manifest identity |
| `selectionSha256`, `exclusionsSha256` | fixed source file byte hashes |
| leaf contract/settings | exact qualified v2 contract and settings |
| horizon/responses/temperature/minimax budget | unchanged from qualified trial |
| frozen runtime/model dictionary | identical to qualified trial |
| teacher/helper implementation hashes | identical to qualified trial; a separate full-job driver may add qualification fields |
| `teacherCore` | explicit `{path, sha256}` matching the trial/full implementation dictionaries |
| `proposalStrategy` | explicit strategy schema and `maxCandidates`; the complete object must match trial/full |
| verification schema/status | matching `lifeline-fixed-teacher-verification-v2`/`-v3` and `COMPLETE_FIXED_TEACHER_V2_JOB`/`V3_JOB` |
| verification evidence tier | `TRAIN-VALIDATION-FULL-LABELS` |
| `exhaustedCells` | zero |
| `artifactRefs` | unique fixed byte references, including every emitted label |

The full selection must equal every accepted source train/validation sample
except the four excluded IDs or matching observation hashes. It may not select
only convenient successful states. Ineligible PASS or single-placement labels
are recorded as omissions without replacement. Missing/unfinished label jobs
fail before assembly. Required early/late player-count buckets must survive.

The existing frozen v2 trial does not contain the new explicit core/strategy
descriptor; it must not be patched to add it. The v2 fixture declares a
four-first-choice strategy. The v3 adapter requires v3 schemas, an explicit
eight-candidate strategy and its separately hashed core. The leaf math stays
at v2 without hiding the proposal algorithm change.
For v3, the strategy identity is recomputed and matched in trial/full protocols,
their completion reports, qualification protocol/report, every trial proposal
and every trial/full label. Core and strategy objects in the reports must match
their qualified trial values.

## Explicit additional qualification

The append path requires a complete original set of 48 results and native audits,
an original `FAIL_DEVELOPMENT_TEACHER_QUALIFICATION` receipt caused by at least one
truncation, and a separate append protocol/report. Real append caps are explicitly
256 parent continued plies, 512 additional plies, and 768 total continued plies.
Smaller synthetic caps require the fixture marker and exact parent-cap binding.

Both independent implementations validate the same original units, first choices,
source-state hashes, parent result/audit bytes, parent final-state/action hashes,
and inherited-versus-continued classification. A natural terminal is inherited
without changing its state or outcome. A truncated parent must have no outcome;
its added suffix starts at the audited parent final state and chains to the new
terminal state. The final audit binds both parent references, result bytes,
protocol/unit identity, audit kind, prefix/suffix counts, and actor score. The
terminal paired margins are recomputed from the final 48 outcomes under each
response policy; a claimed passing wrapper is insufficient.

The new accepted `qualificationIdentity` belongs to the append protocol. Explicit
`qualificationProvenance` in the dataset identity and independent audit preserves
the failed parent identity/receipt hash and the exact accepted append refs/counts.
The full-label protocol must carry that same identity and provenance before labels
may be assembled. Native-only full-label protocols retain their existing format.

`verify-multiplayer-conditional-append-fixture-v1.mjs SOURCE_FIXTURE_ROOT ROOT REPORT`
is a separate synthetic test, passed as r1. It builds a fresh native control,
47 inherited terminals and one synthetic suffix, then reseals malformed sources
to exercise both validators below the outer hash layer. Cases cover parent digest,
first choice, inherited state/outcome, suffix start/end, missing unit, source state,
cap, audit kind, final margin, and missing full-label provenance. Rejection must
occur in the intended append/source contract, not a later stale output binding.
The synthetic test is not a native engine replay or a teacher qualification result.

The independent append helper's bytes are included in `audit.files`, so the
existing Python loader checks them without changing its schema or worker source.

## Dataset and independent receipt

Output schema: `lifeline-multiplayer-conditional-dataset-v2`.
Output status: `ASSEMBLED_PENDING_INDEPENDENT_AUDIT`.
The independent receipt uses schema
`lifeline-multiplayer-conditional-assembly-audit-v2` and exact real status
`PASS_EXACT_CANONICAL_TEACHER_QUALIFIED_CONDITIONAL_ASSEMBLY_V2`.
It binds the manifest byte hash and dataset identity. The manifest does not
reference the receipt's hash, avoiding a circular hash dependency.

The new dataset identity is separate from `sourceLateDatasetIdentity`,
`qualificationTeacherProtocolIdentity`, `fullLabelProtocolIdentity`,
`qualificationIdentity`, `teacherIdentitiesByPlayerCount`, and `teacherLeafContractIdentity`.
All are retained separately and compared to the original inputs.
Each player count has one qualified teacher identity. Three-player and hexagonal
policies may use different medium weights, so a single identity across all
counts is neither assumed nor required. Labels bind to their source player count.

Each output sample carries source episode, ordinal, sample hash and serialized
state hash. Late samples also carry the exact v2 label reference. Conditional
targets are recomputed from compared scores and their temperature; unscored legal
placements never receive negative labels. Old multiplayer replay targets and
two-player SAC overlay targets retain their original episode membership and
probabilities. Cost exclusions apply to all three source groups by ID **or**
Float32 model-observation hash.
The native early replay audit must match the exact early manifest byte hash as
well as its dataset identity; an identity containing source/config hashes alone
cannot prove the episode list was natively replayed.

Sampling remains six new-data, three old-multiplayer and one SAC draw per ten
updates. Within new data, every fifth draw uses ply 32/64 and the other draws use
ply 96+. Players 3/4/5/6 rotate as in the existing conditional trainer. Both phases
and every player count must exist in train and validation. Early replay preserves
its own train/validation buckets. New-data observations cannot cross a split or
collide across splits with old replay. Legacy replay overlap is disclosed rather
than silently repartitioned.

Manifest metadata is read first to block heldout paths. Full qualification and
label gates pass before any late validation episode is opened. Heldout episode
bodies are never opened, including when another reference aliases their paths.
Output files use fresh paths and refuse overwrite; a failed assembly preserves
its partial output and must be retried in a new directory.

A new v2 loader/trainer adapter is implemented; see
`conditional-training-v2-contract.md`. Its current stdlib loader r3 passed 11
checks in 1.281 seconds on the append fixture. The earlier r2 was stopped at its
five-second external limit and is not a completed check. Real fitting remains gated on actual qualification, a
complete full-label run, independent assembly audit, the training launcher/
deadline contract, device-specific recovery and numerical parity.
