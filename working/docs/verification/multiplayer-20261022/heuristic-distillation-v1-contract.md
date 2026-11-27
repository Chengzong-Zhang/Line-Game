# Heuristic distillation v1: candidate-only shared contract

Status: implementation authorized; shared interface fixed before new labels or
training. No new long training or label generation is started by this document.
The earlier qualified conditional v2 inputs, worker, evidence and acceptance gate
remain unchanged. Failed natural-terminal qualification and append evidence stay
failed. This route learns short-horizon heuristic preferences and must pass the
unchanged final strength and browser gates before promotion.

## Immutable shared boundary

Every new protocol, union manifest, assembled dataset, independent audit,
training identity/receipt and candidate manifest carries these exact booleans:

```json
{"teacherQualified":false,"strengthVerified":false,"productionPromoted":false,"candidateOnly":true}
```

`teacherQualificationPassed:false` may also be carried. Missing flags, truthy
substitutes and an arbitrary `PASS_*` string do not satisfy an input boundary.
The evidence tier is `UNQUALIFIED_HEURISTIC_DISTILLATION_DEVELOPMENT`.

The label union schema is
`lifeline-heuristic-distillation-unqualified-manifest-v1`. Its new job/protocol
schemas are distinct from the frozen v3 trial. Each immutable entry contains:

```text
sampleRef: {sampleId, split, playerCount, ply, path, episodeSha256,
            sampleSha256, modelObservationHash}
origin: {kind: "inherited-v3-trial" | "new-unqualified-v1",
         protocolRef: {path, sha256, identity},
         proposalRef: {path, sha256}, labelRef: {path, sha256} | null,
         cellRefs: [{path, sha256}], budgetRefs: [{path, sha256}]}
status: "complete-eligible" | "complete-ineligible" |
        "budget-exhausted" | "incomplete"
fitEligible: boolean
```

All paths are absolute; every referenced byte file retains its own seal.
`entries` is the complete fixed original train/validation selection after the
four permanent cost exclusions by sample ID OR Float32 observation hash. The
expected maximum is 109 states, including the 16 inherited trial states; the
list is computed from the original manifest, frozen, and independently checked,
not filled by convenient successes. Splits/trajectory membership never change.
Heldout paths are blocked from manifest metadata before reading any reference,
including aliased evidence files. Heldout episode bodies are never opened.

The union additionally contains `sourceLateDatasetIdentity`, `sourceManifestRef`,
`canonicalAuditRef`, `selectionRef`, `costExclusionsRef`, `trialProtocolRef`,
`trialVerificationRef`, `protocolRef`,
`teacherIdentitiesByPlayerCount`, `teacherCore`, `proposalStrategy`,
`proposalStrategyIdentity`, `teacherLeafContractIdentity`, `teacherLeafSettings`,
and `qualificationFailureRefs` (original v3 failure plus append STOP/partial
audit). Its identity binds all entries, provenance, fixed settings and flags.
The producer completion proof is a separate artifact with exact schema
`lifeline-heuristic-distillation-unqualified-verification-v1`, real status
`COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_V1` and fixture status
`COMPLETE_UNQUALIFIED_HEURISTIC_LABELS_FIXTURE_V1`. It binds `manifestRef` and
`manifestIdentity = jsHash(unsealed union)`. The union itself has no identity or
proof reference. The accepted proof producer is the source-bound new unqualified
job entry; `verifierRole` is `producer-completion-integrity-only` and
`independentAuditRequired` is true. This is distinct from the independent assembly
audit, which reconstructs source joins and conditional targets. The separate
`exhaustiveSelectionRef` matches the new protocol; `selectionRef` remains the
original sixteen/eight selection. No circular self-reference is allowed.

For inherited entries, proposal, label, cell and budget bytes retain their old
v3 schema and old trial identity. A new union reference never rewrites a saved
record's identity. New entries have new outer wrappers bound to the new protocol;
their inner proposal/cell/label objects retain the unchanged v3 teacher format.
The assembler verifies each origin against its actual protocol, source sample,
teacher identity, full cell set and leaf contract. Failed qualification is
provenance, not a passing prerequisite disguised under a new status.

## Label and loss meaning

Keep the exact v3 core/runtime/weights: 1200-node minimax, GNN, medium and
simple300 proposals; original first choices plus second placement proposals,
at most eight unique candidates; horizons 12 and 24; responses medium/simple;
temperature 0.12 and the frozen v2 nonterminal leaf settings. Every candidate
must finish every horizon/response cell before a conditional label exists.
Natural terminals use exact native territory shares. Nonterminals use the
explicit heuristic value. Neither is represented as a calibrated win rate.

Minimax upper-bound scores only propose actions. They are never softmax targets
or precise second-best claims. The teacher target is independently recomputed
from the complete subsequent candidate comparisons. If a separate direct
minimax route is ever used, it must require completedDepth >= 1 and an exact,
finite, native-legal top1 from a complete iteration; discarded later partial
iterations do not invalidate that incumbent. That alternative is not mixed into
this label version.

PASS remains a genuine proposal and continuation action. A label selecting PASS,
fewer than two placements, an exhausted cell or an unfinished comparison is
recorded as an omission with its original status/reason. No replacement state,
second-choice relabel, fallback teacher or negative targets are substituted.
Unfinished jobs cannot be assembled; completed jobs may disclose terminal budget
exhaustions as omissions, subject to the fixed coverage gate. The comparison
mask contains only fully compared legal placements. Uncompared legal actions
receive no teacher gradient.

The assembled dataset schema is
`lifeline-heuristic-distillation-unqualified-dataset-v1`; its independent audit
schema is `lifeline-heuristic-distillation-unqualified-assembly-audit-v1` with
real status `PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_V1` and fixture status
`PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_FIXTURE_V1`. The assembly config schema is
`lifeline-heuristic-distillation-unqualified-assembly-config-v1`, with exact
`inputs` refs: `labelManifest`, `labelVerification`, `lateManifest`,
`canonicalAudit`, `selection`, `costExclusions`, `earlyManifest`, `earlyAudit`,
`sacManifest`, `sacAudit`. The label manifest is the union above.

Assembled samples retain the v2 tensor/source-ref layout and inner v3
`conditionalLabel`. Bindings are `sourceLateDatasetIdentity`,
`labelManifestIdentity`, `trialTeacherProtocolIdentity`, `fullLabelProtocolIdentity`,
`teacherIdentitiesByPlayerCount`, `teacherCore`, `proposalStrategy`,
`teacherLeafContractIdentity`, `teacherLeafSettings`, and
`qualificationFailureRefs`. No `qualificationIdentity` is invented.

The existing conditional CE, full-legal parent KL, selected accepted parent,
network/Float32 layout, frozen value/PASS tensors, and simple300 policy are
retained. Sampling is 6 new / 3 old multiplayer / 1 SAC; within new data one in
five draws uses ply 32/64 and the remainder ply 96+, with players 3–6 rotating.
Each train/validation player/phase bucket must remain nonempty; report omissions
and the pre-existing planned late unique-state coverage thresholds separately.
No missing bucket is filled from another split. CE retains its conditional/full
separation and validation uses the unchanged macro selection rule.

## Training entry and bounded checks

Training config/identity/checkpoint/candidate schemas are distinct unqualified
v1 names. The new candidate ID is
`multiplayer-ultimate-heuristic-unqualified-v1-candidate`. Legacy qualified v2
receipts are rejected as unqualified data evidence, and vice versa.

Reuse numerical loss/batch/sampler/parent/export helpers from the unchanged v2
worker and core, plus the existing supervisor, original-deadline guard and
transaction semantics. New thin entries and any small shared adapter are source
bound. Do not clone the supervision system or modify accepted v2 evidence.
Existing device recovery is evidence for the unchanged core only; bounded new
entry tests must additionally bind the adapter and exercise new schema/flag,
source/union, inherited-byte, PASS/omission and completed-candidate boundaries,
including interrupted/resumed sample/model/optimizer/RNG equivalence. Real
preparation requires both the current core recovery and new entry evidence.

No long training begins until independent real assembly and entry checks pass.
Preparation writes a new protocol/job only; launch requires fresh process ACK,
leases, PAUSE/STOP, original absolute deadline, bounded retry and persistent
child logs. Candidate training completion is separate from full-model numerical
parity, the original 32-game strength gate, fresh size15 games and browser timing.
Those gates remain required and failed/truncated games never become wins.
