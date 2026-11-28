# Teacher qualification and assembly boundary v1

Status: **DRAFT_EXACT_CONTRACT_NOT_A_REAL_QUALIFICATION_OR_ASSEMBLY**.
The 16/8 selection is already frozen. Teacher horizon and total labelling budget
remain undecided. There is no real label run, qualification run or conditional
dataset assembly at this stage. The conditional trainer's real-data gate remains
closed. Do not treat this document, a recovery fixture or a complete cost job as
permission to promote a model.

## Exact existing inputs

All paths below are repository-relative unless a future protocol records an
absolute path. JSON byte hashes include the saved formatting and trailing newline.

| Input | Exact schema/status | Identity |
| --- | --- | --- |
| `local_artifacts/multiplayer-20261023/late-data-v1/manifest.json` | sealed `lifeline-multiplayer-late-dataset-v1`; `COMPLETE` | SHA256 `408301889d59183c8ffcf2e74aa74e82f16e64dda5ba3d2da777836a751c2298`; `identity=6c095740ba5918a4148e0641d7a440bdf8e715ac4c5b7a6fc60be98c79eee9d5` |
| `docs/verification/multiplayer-20261022/late-data-v1-canonical.json` | ordinary unsealed JSON, **no top-level schema**; `PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS` | SHA256 `a69ebab08bc55f1556087f4f8c7bc495f18989312fd6c29112aebf93c48a81e4`; `identity` equals manifest identity; `manifestSha256` equals manifest byte hash |
| `teacher-cost-exclusions-v1.json` in this directory | sealed `lifeline-teacher-cost-fit-exclusions-v1` | Four sample IDs and four `modelObservationHash` values are permanently excluded from all fitting |
| `teacher-qualification-selection-v1.json` in this directory | sealed `lifeline-teacher-trial-and-qualification-selection-v1`; `FROZEN_SELECTION_NO_LABELS_OR_CONTINUATIONS_RUN` | Bytes and source hashes bind fixed `trial` 16 and `qualification` 8 |

The canonical report's `verifierSha256` must equal
`4924a53da913f4ce0bd2af2a0768394c3b6bc4420bae9c3d98ab391426dfc120`.
Acceptance requires the exact status and identities, not a `PASS_` prefix.
The canonical audit confirms transition/legal/input/split integrity, not response
policy argmax. It does not authorize reading validation/heldout episodes to select
qualification states. Selection reads only train episode contents.

The existing JavaScript seal is the SHA256 of `JSON.stringify(body)` in its saved
property insertion order, excluding `integrity`. A Python reader must use the
JavaScript-compatible seal verifier for these files, not the trainer's sorted-key
Python fixture seal. This distinction also applies to teacher and qualification
records below.

## Future label job input contract

The input job uses `web/tools/multiplayer-fixed-teacher-job-v1.mjs` and preserves
the existing label semantics in `multiplayer-fixed-teacher-v1.mjs`.

* `protocol.json` is sealed, schema `lifeline-fixed-teacher-protocol-v1`,
  `config.mode === 'labels'`, with `config.singleRoot` false/absent. Its exact
  `selections` must match all 16 frozen trial sample IDs, without replacement.
* `verification.json` is sealed, has no required schema, and must have exact
  `status='COMPLETE_FIXED_TEACHER_JOB'`, `mode='labels'`, and
  `identity=SHA256(JSON.stringify(unsealed protocol))`.
* Each `units/<sampleId>/proposal.json` is sealed `{identity, proposal}`.
  Its `identity` is the job identity; `proposal.sourceIdentity` is the exact
  serialized source-state hash. `proposal.teacherIdentity` is the teacher's own
  identity, which is distinct from the job identity.
* Each available `units/<sampleId>/label.json` is sealed
  `{identity, label, calibrationOnly:false}`. `label.schema` is
  `lifeline-fixed-candidate-label-v1`; its source/teacher identities match the
  proposal and its `horizons`/`responses` match the label protocol.
* A usable label has `complete=true`, `eligible=true`, `selectedPass=false`, and
  a legal placement `selectedPoint`. There must be at least 12 usable labels,
  at least 2 per player count, and all 8 fixed qualification labels usable.
  Missing, incomplete, PASS or ineligible labels are never replaced or filled by
  medium. An operationally complete job can still fail this coverage gate.

The label's full legal action set remains `legal`. The compared placement subset
is `comparisonIndices` and its boolean `comparisonMask`; these must describe the
same unique subset, containing at least two placements, within full legal.
`conditionalTarget` has exactly one finite nonnegative probability for each
compared action and sums to 1. The loss is conditional softmax/CE over this subset
only. Uncompared legal placements are unlabelled. Teacher PASS makes the whole
sample ineligible for placement fitting.

## Future qualification protocol and output

`web/tools/multiplayer-teacher-qualification-v1.mjs prepare --config ... --root ...`
requires an explicit `lifeline-teacher-qualification-config-v1` config, exact
`expectedTeacherProtocolSha256` and `expectedTeacherVerificationSha256`, and an
explicit bounded wall budget. It does not generate labels or call minimax/GNN to
replace the already frozen first choices. Real prepare rejects recovery metadata.

The resulting sealed protocol schema is
`lifeline-teacher-qualification-protocol-v1`. Its `identity` is computed as the
SHA256 of its unsealed JSON body, not stored as a self-referential protocol field.
It binds the data, selection, full label job, immutable source/runtime files, and
exact 48 units: 8 fixed states × medium/simple responses × teacher/medium/GNN
first choices. Medium/GNN choices come from proposal origins `medium-linear` and
`gnn-v4-placement-argmax`; teacher comes from the complete label's `selectedPoint`.

After the forced first choice, the source actor always uses the frozen medium
linear policy. Other seats use the selected frozen medium or simple300 linear
policy. These are deterministic full-placement rankings; PASS is allowed only
when no legal placement exists. Up to 256 further actions follow the first choice.
Unfinished states remain `truncated=true`, `terminal=false`, `outcome=null`.
Only a natural terminal receives exact native territory areas and winner shares.

Every action checkpoint stores actor, point, before/after full-state hashes, and
full current state. Completed units and separate native replay audits are
immutable. Recovery replays only the incomplete prefix and preserves completed
unit/audit bytes. The replay independently checks transitions, legal PASS,
history/current actor, first choice, final state and exact terminal outcome; it
does not independently recompute every response-policy argmax.

The real final `verification.json` must have all of:

| Field | Required value |
| --- | --- |
| `schema` | `lifeline-teacher-qualification-verification-v1` |
| `status` | `COMPLETE_48_QUALIFICATION_CONTINUATIONS_AND_NATIVE_REPLAY` |
| `evidenceTier` | `TRAIN_DEVELOPMENT_QUALIFICATION` |
| `identity` | exact qualification protocol identity |
| `dataIdentity` | exact source late manifest identity above |
| `selectionSha256` | exact saved fixed selection file byte hash |
| `teacherProtocolIdentity` | exact full label job protocol identity |
| `trialCoverage` | all fixed 16 rows; complete/eligible/PASS status, with the coverage gate above |
| `completed`, `audited` | both 48 |
| `resultRefs`, `auditRefs` | each 48 unique fixed unit IDs with relative path and byte hash |
| `qualificationGate.status` | `PASS_DEVELOPMENT_TEACHER_QUALIFICATION` |

`qualificationGate.checks` must have four true booleans:
`all48NaturalTerminals`, `allPairedComparisonsComplete`,
`aboveMediumUnderEachResponse`, `aboveGnnUnderEachResponse`.
Its `byResponse` has medium and simple, each 8 complete matched state triplets;
teacher's paired mean terminal share difference is strictly positive against
both baselines separately under each response. Truncation cannot be counted as
zero, a draw or a win. These eight train states are a development screen, never
an independent heldout strength result.

Fixture final reports deliberately use status
`COMPLETE_RECOVERY_FIXTURE_CONTINUATIONS_AND_NATIVE_REPLAY` and
`evidenceTier='RECOVERY-FIXTURE'`; both disqualify them from real assembly.

## Qualification does not provide the full training labels

The fixed 16 trial labels are all train states at ply 96 or later. The chain
`16 trial labels -> 8 fixed qualification states -> 48 continuations` only screens
the teacher's development behavior. Even a PASS cannot directly populate the
conditional trainer: that trainer's schedule requires both ply 32/64 and ply 96+
new-data train buckets, plus separate new-data validation labels.

Only after development qualification passes may a separately frozen full-label
protocol be prepared. It must hold the selected teacher implementation, horizon,
responses and label semantics fixed, predeclare the remaining eligible train and
validation sample IDs, and exclude the four cost IDs/observations. It must never
read heldout samples, use validation to choose a teacher/horizon, or replace
failed/PASS labels after observing results. Its completion and eligible coverage
must be checked separately; a missing training bucket or missing independent
validation data keeps the real trainer closed.

The trial qualification label job and the full label job have different protocol
identities because their sample lists differ. Assembly therefore records both
`qualificationTeacherProtocolIdentity` and `fullLabelProtocolIdentity`, and checks
that their teacher implementation/configuration identities match the approved
teacher. The qualification report's existing `teacherProtocolIdentity` refers
only to the fixed-16 job. No full-label protocol has been frozen or run yet.

## Conditional dataset assembly: proposed, not executed

The trainer already uses manifest schema
`lifeline-multiplayer-conditional-dataset-v1`. The proposed real completion status
is `COMPLETE_CANONICAL_AND_TEACHER_QUALIFIED` with `fixture=false`. No such real
manifest exists yet. Its `identity` is the identity of the newly assembled data,
and is **not** the source late-data identity; it also must record a separate
`sourceLateDatasetIdentity` equal to the verified late manifest identity.

`canonicalAudit`, `teacherQualification`, and `assemblyAudit` references must
record byte hashes and resolve to the exact reports, not arbitrary reports whose
status starts with PASS. In particular, qualification completion has a COMPLETE
status and a separate PASS development gate. The assembly verifier must join
every sample to its source sample hash/source-state hash and exact complete label,
validate both seals and all references, preserve whole-trajectory split metadata,
and exclude cost inputs by sample ID **or** model observation hash across every
source group. It must reject fixture evidence and heldout fitting inputs.

Proposed assembly receipt schema: `lifeline-multiplayer-conditional-assembly-audit-v1`;
status: `PASS_EXACT_CANONICAL_TEACHER_QUALIFIED_CONDITIONAL_ASSEMBLY`;
`datasetIdentity` is the assembled manifest identity, with
`sourceLateDatasetIdentity`, `qualificationTeacherProtocolIdentity`,
`fullLabelProtocolIdentity`, `qualificationIdentity`, `selectionSha256`, and exact
input/episode/label hashes recorded separately.
This proposal needs the training agent's final agreement and a tested assembler
before the real trainer gate can open. No generic PASS-prefix acceptance is valid.

Early/SAC replay source manifests and matching observation encoders must be
explicitly frozen for assembly. Validation may select checkpoints only under a
future frozen training protocol; it cannot choose teacher samples, horizons or
qualification replacements. Raw trajectories and checkpoints remain local;
only compact configs, hashes and verification summaries belong in version control.

## Supervision and recovery

Launch real prepared jobs only through
`multiplayer-teacher-qualification-launch-v1.mjs --root ...`; resume adds
`--resume`. The wrapper prechecks all six lease ports before any budget creation,
uses the unchanged fixed-teacher supervisor launcher, and waits for the actual
new supervisor/worker acknowledgement rather than accepting an old worker ID.
`PAUSE` and `STOP` are explicit files in the run root. A detached guard and the
worker enforce the original immutable absolute deadline across resumes.
Unexpected exits recover durable units with bounded retries; corrupt identity or
checkpoint evidence fails closed. An exhausted original budget requires a new
reviewed execution decision, never silently extending the saved deadline.
