# Conditional training v2 adapter

Latest launcher evidence: `conditional-launch-v2-r2.json` passed all twelve
synthetic launch/pause/resume/deadline cases in 63.722 seconds, exit 0, under
the 180-second internal / 210-second outer caps. Exact run-command inspection
confirmed no remaining worker/supervisor/guard process. The main root completed;
the lost-ack root stopped. This supersedes the launch `NOT_RUN` statement in
item 4 below, while preserving the historical preparation description.
See `conditional-launch-v2-fixture-plan.md` for the preserved r1 failure and
the minimal mutable-read fix. No real conditional dataset or full-model fit
was prepared. The original teacher's failed natural-terminal qualification
and subsequent failed append evidence cannot satisfy this v2 adapter's real
data gate; any heuristic-only candidate route must use a distinct contract.

Status: current stdlib loader r3 passed 11 checks in 1.281 seconds on the new
append fixture; see `conditional-loader-v2-r3.json`. Loader r2 was stopped by
its five-second external cap; its directory remains preserved. CPU recovery r1
failed to reach step 10 within its 25-second child window (only step 0 persisted).
A one-update diagnostic then yielded normally in 11.347 seconds, without proving
the original startup cause. The r1 verifier is archived byte-for-byte and the
current verifier adds persistent child logs and 40-second child windows under
the unchanged 200/240-second total limits. CPU recovery r2 passed 11 checks in
134.703 seconds; CUDA recovery r1 passed the same 11 checks in 137.360 seconds on
Torch 2.7.1+cu118 / CUDA 11.8 / RTX 4060 Laptop. Both bind the same revised verifier
and unchanged worker source. No real fitting or full-model parity is claimed.
The v1 trainer and historical recovery
evidence remain unchanged with its constant `False`. V2 now has
`REAL_DATA_CONTRACT_FINALIZED = True`, meaning its exact input schema is fixed
before device recovery. This is not run authorization: actual real data and a
current device-specific recovery receipt are mandatory at the worker entry.

## Accepted input boundary

`multiplayer_conditional_dataset_v2.py` reads only
`lifeline-multiplayer-conditional-dataset-v2` with a separately supplied
`lifeline-multiplayer-conditional-assembly-audit-v2` receipt. The caller provides
the receipt path and byte SHA256; the training config freezes that hash as
`assemblyAuditSha256`. It checks the exact fixture or real audit status, exact
manifest bytes, 48 qualification units, zero heldout bodies, player-specific
teacher identities and separate trial/full/qualification/data/leaf identities.
It checks the current independent auditor/IO source hashes and every file
identity consumed by the audit. An arbitrary `PASS_*` report is rejected.

The adapter verifies saved JSON numeric tokens directly so a JavaScript
`1e-7` or Python `1e-07` is not silently respelled before seal validation.
It reads source manifest metadata before hashing audited files and rejects any
heldout-body alias before opening it. It preserves assembled trajectory splits,
permanent cost exclusions, conditional comparison masks and early/SAC targets.
It validates source and phase buckets against the independent audit.

`train-multiplayer-conditional-v2.py` accepts `--assembly-audit` in addition to
the existing data, cost exclusion, parent, config and run paths. Its config
schema is `lifeline-multiplayer-conditional-training-v2`. New checkpoint,
identity and candidate schemas use v2; the candidate ID is
`multiplayer-ultimate-conditional-v2-candidate`. It cannot resume a v1 run.
Parent weights are still selected through the existing accepted parent provider.
No model has been promoted or production asset replaced.

The real worker requires `--recovery-verification` and a config-bound
`recoveryVerificationSha256`. It checks the exact CPU/CUDA v2 recovery status,
fixture/recovery type, source hash dictionary, verifier and supervisor bytes,
and the receipt's accepted configuration scope. Currently that scope is one
thread, train batches at most two, validation batches at most four, candidate
interval five and worker segments from ten to sixty seconds. These limits come
directly from the synthetic recovery config. Higher settings require a separate
recovery configuration and receipt; they are not silently assumed equivalent.
Fixture recovery bypasses this future receipt dependency, avoiding a cycle.
The worker's gate will therefore not need a source edit after recovery passes.

## Preserved optimization and transaction behavior

The v2 worker retains the v1 conditional-only teacher loss, full-legal parent KL,
and 6 late / 3 old multiplayer / 1 SAC schedule. Within the late source, one in
five draws uses ply 32/64 and the remainder uses ply 96 or later. Players rotate
across 3–6. Validation distinguishes conditional late CE from old full-target CE.

Transactions retain model/optimizer state, Python sampler RNG, Torch CPU and
CUDA RNG, committed sampler step and sample chain. Atomic file replacement,
two-generation state retention, partial-file quarantine, completed-candidate
preservation, duplicate-worker lease, PAUSE/STOP and normal worker yield remain.
Real execution also requires independent supervision and a sealed original
absolute deadline bound to the protocol and supervised job; a restart cannot
extend it. These reused code paths still need v2 execution evidence.

## Bounded validation still required

1. The fresh append/native-control fixture r1 passed 17 checks in 20.840 seconds
   under a 25-second external cap, using 42 synthetic samples and 18 trajectories.
2. `verify-multiplayer-conditional-loader-v2.py` r3 passed the current snapshot.
   The adapter code itself was unchanged after r1. The test uses
   only the Python standard library, checks exact receipt/gate failures, and
   imports no Torch or GPU runtime.
3. The CPU r2 and CUDA r1 `verify-multiplayer-conditional-v2.py --mode recovery`
   runs passed with fresh roots and receipts. Recovery mode includes the unit
   loss/sampler checks, so a redundant separate unit run was not performed.
   The verifier consumes the independently audited synthetic assembly instead
   of inventing a second data schema. Recovery tests kill/resume at a committed
   6/3/1 cycle boundary, compare model/optimizer/RNG/sampler state bit for bit,
   preserve completed candidate bytes, exercise markers and corruption, and
   check the existing independent supervisor's worker-exit recovery.
4. `prepare-multiplayer-conditional-v2.py` and
   `multiplayer-conditional-launch-v2.mjs` are statically implemented and still
   need bounded launch/pause/resume/deadline testing. Preparation imports no
   Torch, checks exact audited inputs, accepted parent bytes and current
   device/config recovery, and writes a new protocol/job only. Native JS seals
   are emitted by a bounded JSON bridge. Launch reuses the existing detached
   supervisor and original-deadline guard, preflights all leases, requires an
   acknowledgement from the newly dispatched supervisor, and validates outputs
   before reporting an already complete run. Failed acknowledgement requests
   STOP even when dispatch output could not be parsed. No real run is prepared
   or dispatched by these static files.
5. Complete real teacher qualification and full labels, assemble and audit them,
   and check full-model CPU/CUDA/export/browser numerical parity. A small
   synthetic CUDA recovery receipt alone cannot establish that parity.

All CPU/GPU runs require the parent's explicit resource window. Current CPU/CUDA
receipts cover the six-node/four-channel synthetic model only. No old CPU or
CUDA receipt is reused as a PASS for this version. Neither receipt authorizes
real fitting without qualified full data, nor proves numerical parity of the
actual full model or improved playing strength.
The v2 recovery fixture has a 200-second internal wall limit with bounded
remaining time for each child and a finalizer that requests supervisor STOP.
The planned outer limit is 240 seconds per device, sequentially. The older v1
CPU recovery took about 135 seconds; that is a sizing reference, not a v2 result.
