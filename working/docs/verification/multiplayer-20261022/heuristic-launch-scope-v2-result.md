# Scope300 launcher correction and first verification

The typed launcher and detached dispatcher now accept the separately verified
300-second worker / 25-update validation scope. Both call the existing stdlib
`require_proof_bundle` gate before selecting a startup allowance. The gate checks
the exact entry schema/status, source and verifier hashes, actual configuration,
required recovery checks, and the old core proof as its original-scope anchor.
No training core, entry gate, loader, supervisor or active cost source changed.

The previous launch/dispatch/launcher-verifier bytes were copied before editing
to `local_artifacts/multiplayer-20261023/heuristic-launch-scope-v2-before`.
The original launcher verifier remains byte-identical. Its earlier receipts
remain historical evidence rather than being relabeled as scope300 coverage.

Legacy startup bounds retain the original formulas: at most 60000 ms readiness
and 75000 ms transport, reduced when the worker segment is shorter. A valid new
scope permits at most its worker segment (up to 300000 ms), with at most 15000 ms
additional transport acknowledgement allowance. Startup, transport on resume,
and final typed acknowledgement are clipped to the immutable original deadline.
The existing deadline guard and worker segment still govern the detached job.
No resume extends the budget. ACKs now record the entry schema and actual
startup deadline as well as nominal/clipped wait allowances.

## First new fixture

`verify-multiplayer-heuristic-launch-scope-v2.mjs` passed syntax checking and its
first execution: **14 checks, 52 updates, 102990 ms**, status
`PASS_UNQUALIFIED_HEURISTIC_V2_SCOPE_LAUNCH_FIXTURE`. Launch and dispatch syntax
checks also passed. The fixture's own maximum is 300 seconds, with 10 seconds
reserved from work for cleanup. Its tiny training job has a 300-second segment
and 360-second original total budget; the enclosing fixture stops its owned jobs
on failure/timeout. It uses the existing fixture-only step-delay field (250 ms)
to make the pause observable, without adding a production delay bypass.

Executed checks include:

- Both launch entry points use the same authoritative proof bundle script;
  old/new allowance expressions and original-deadline clamps are checked
  statically. This does not wait for a 300-second startup timeout.
- Preparation rejects promotion flags, a 5-update interval under the new scope,
  and a 301-second segment.
- A freshly prepared fixture protocol is adversarially resealed with a widened
  scope proof. Both typed launch and direct dispatch reject it before creating
  any absolute budget, supervisor or STOP marker.
- A real new supervisor/worker acknowledges startup with scope300 metadata.
  Duplicate launch is rejected without stopping the existing worker.
- Pause exits the worker; resume starts a new supervisor PID and preserves the
  original budget bytes. The job completes all 52 updates and candidate files.
- Repeating launch after completion validates the preserved checkpoint,
  optimizer and candidate bytes. Corrupted candidate bytes are rejected.
- Losing the transport acknowledgement writes STOP and terminates the
  dispatched worker.

Progress receipts, original adversarial fixture inputs, child logs and prepared
jobs remain local under
`local_artifacts/multiplayer-20261023/heuristic-launch-scope-v2-cuda-r1`.
The result includes every child command and the exact verification invocation.
The old core/device recovery evidence and the new actual-scope recovery proof
remain distinct. This tiny fixture does not measure real-model cold-start time,
verify real training, certify candidate strength or open Ultimate admission.

## Cleanup and immutable handoff

The verifier process/session 17392/10773 exited 0. At 01:40:50 UTC on
2026-10-23, the process inventory contained no `node.exe` or `python.exe` matching
this exact fixture root. The main supervisor was COMPLETE with no worker and
its guard was COMPLETE_BEFORE_ORIGINAL_DEADLINE. The lost-ACK supervisor was
STOPPED with no worker and its guard was TERMINAL_SUPERVISOR. CPU/GPU/I/O was
then explicitly returned to training for the separately bounded real cold probe.

| Artifact | SHA256 |
| --- | --- |
| `multiplayer-heuristic-training-launch-v2.mjs` | `6ab75d06e746f8fa892ece391bc4ccebe7430a98b0063a4f83761a86adc6128f` |
| `multiplayer-heuristic-dispatch-v2.mjs` | `c959a928f462d847935c150d1d569b754c245b45c2c83dd5a425b750cdd0572a` |
| New `verify-multiplayer-heuristic-launch-scope-v2.mjs` | `2ebd0371cc48d913dff74ccb31af6931330f05ccdf14755f9288a6cff1569880` |
| Unchanged `verify-multiplayer-heuristic-launch-v2.mjs` | `c66f5de4a9431ca07ee245568b2c9dea5e04997f7c2ee6e9237aa199a4307a52` |
| `heuristic-launch-scope-v2-cuda-r1.json` | `8208272ba3ab2d3902e1a7bf6d73be7a101f0b03cb4841d38bc0d861b35e0147` |

No further launch/dispatch edits should occur while a cold probe or real run
binds these hashes. A new source change would require a new proof and prepared
run. Nothing was committed, pushed or deployed by this change.
