# Relation g11 parity and kill/recovery fixtures: static review

Independent read-only inspection on 2026-11-18; no model, search, game or fixture was run. Findings apply only to the following bytes:

- `web/tools/verify-relation-g11-parity-20261118.mjs`: SHA-256 `aba1fdd6678282ec5dfa03a9aac87c3b644e3f8412bf96eef31eb54da5b1072a`.
- `web/tools/verify-relation-arena-kill-recovery-20261118.mjs`: SHA-256 `ecf122fe7ab1fe9aac6f580a4215b36dbaed0408431e898200a47adfc68f9d76`.
- The design document at inspection had SHA-256 `2a6fe519211a7818dbd671eb58d63d35d28905abfe2b0ed21f16e7d86f6a10f0`.

## Parity fixture

The fixture validates the qualified real candidate and dataset via the adapter, ties the preparation checkpoint and its 40 ordered prepared units to the fit receipt and source samples, and compares each prepared encoding with a fresh live JS encoding. It then compares all logits, legal probabilities and legal argmax for those 40 states plus four development opening/history states, using the same observations and candidate weights as input to JS and PyTorch CPU float32. It records per-state differences and fails on the stated tolerance or argmax mismatch. No blocking defect was found in the inspected path.

A future pass would establish agreement on those inputs within the stated tolerance, not independent Python rules or encoder correctness, all possible game states, GPU/browser parity, playing strength, or product admission. Neither a pass nor a completed fit is claimed here.

## Windows kill/recovery fixture

The fixture schedules a kill only after a durable relation action exists, cross-checks supervisor state and launch receipt, validates process creation time from CIM and an acquired process handle, then attempts to terminate the identified worker. It subsequently requires a non-success exit receipt, automatic resumed completion, preservation of the original action prefix and opening, candidate hashes, unit counts, independent native replay, and absence of matching scratch/guardian processes on the success path. These are intended checks, not observed results.

The inspected version checks that the worker command line contains three expected paths; despite its comment, this is not an exact full-command comparison. Its `finally` writes STOP then awaits supervisor exit without a timeout, so the fixture alone does not guarantee its stated 120-second hard completion if supervision itself hangs. The job sets an absolute 95-second worker/supervisor deadline, which is a separate operational control. The fixture creates an `orphan.tmp` but does not assert that it was isolated, so this version cannot claim that assertion was verified. These limitations were sent to the author and task owner; reassess any later revision by its new hash.
