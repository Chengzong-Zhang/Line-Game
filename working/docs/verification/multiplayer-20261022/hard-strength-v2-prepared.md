# Isolated Hard V2 fresh comparison

Status: `STATIC_PREPARED_NOT_RUN`. Syntax checks passed. No arena preparation, recovery fixture, match, native audit or strength gate has run for this revision.

Frozen real configuration SHA-256: `2e309498d10918000a6447f7253d87fffe4e260da103291947b95eb17f2d887d`. The real preparation rejects different bytes.

The candidate remains the exact frozen `hard-heuristic-anytime-v2.manifest.json`, SHA-256 `8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc`. The runtime and manifest are unchanged. A later algorithm must use a new arena binding and new run root.

The 16 scheduled games pair candidate-versus-Medium and fresh baseline-Hard-versus-Medium on the same eight native size-5 empty boards: 3, 4, 5 and 6 players, first and last seat. Other seats all use the original Medium policy. The order alternates by seat. The original evaluator has no randomized opening or seed; this protocol records `seed=null` instead of inventing a seed. Searches remain sensitive to wall-clock scheduling.

The existing `hard-only-development-screen-v1` candidate gate is preserved: all eight candidate games must end naturally, every action and identity must pass native replay, and candidate mean terminal winning share must exceed 0.2375. A separate mandatory `same-eight-opening-nonnegative-share-v1` gate requires all eight fresh candidate/baseline pairs to naturally finish and their total candidate-minus-baseline terminal share to be nonnegative (numerical tolerance 1e-12). Both gates must pass before this fixed-opening comparison supports advancement. For example, candidate 2/8 versus a fresh baseline 3/8 passes the old reference-share threshold but fails the new paired gate.

Games stop after at most 200 actions; a truncation receives no surrogate score. Paired total/mean differences are emitted only when all eight pairs naturally finish. The second gate is a development requirement on these fixed openings, not statistical noninferiority or a general strength-preservation guarantee. This does not replace the original 32-game four-tier gate or browser latency gate. The protocol is frozen before any actual games are observed.

## Source and recovery contract

The run uses a fresh directory with a frozen repository-shaped tree, so the adapter's relative imports resolve to the copied runtime. All 30 Hard source/model entries and the original manifest are copied byte-for-byte. The arena worker, launcher, independent auditor, recovery verifier, shared IO/action helpers, supervisor, original-budget launcher and deadline guard have separate implementation hashes. The successful r3 Hard correctness receipt and its verifier hash are required for a real preparation.

Every action is committed before its checkpoint. A recovered checkpoint replays every committed native action and validates actor, role/model identity, before-state hash, action legality, after-state hash and full serialized state. An action committed just before a crash is replayed without calling the policy again. Each completed game's bytes and step references are checked before skipping it. Partial temporary writes are quarantined inside the run directory. The independent auditor imports only the frozen native engine/state codec and checks the complete action chain, natural terminal scores, same-opening pairing, original candidate gate and descriptive fresh delta.

The launcher reuses the existing detached supervisor and original absolute deadline guard. It checks lease conflicts before launch, confirms the actual new supervisor PID/worker identity, preserves the immutable original deadline across pause/resume, and writes STOP if dispatch occurs without an acknowledged PID. The real budget is 1,800 seconds with 60-second worker segments; recovery never extends the original deadline.

The bounded recovery fixture is a new prerequisite tied to the current implementation hashes and Node version. It uses four synthetic five-step native games, crashes once after a durable action and once after a durable game, checks clean/recovered byte parity, independent native replay, pause/resume, duplicate launch, temporary-write quarantine, resealed orphan corruption, obsolete checkpoint rejection, frozen-source drift, exhausted original budget, explicit STOP, missing transport acknowledgement and supervisor death. Its maximum total duration is 180 seconds. It has not run.

Prepared commands, to be run only after the parent grants the CPU window:

```powershell
node web/tools/experiments/verify-hard-strength-recovery-v2.mjs docs/verification/multiplayer-20261022/hard-strength-recovery-v2-r1.json
node web/tools/experiments/hard-strength-v2.mjs prepare --root local_artifacts/multiplayer-20261023/hard-strength-v2 --config web/tools/configs/hard-strength-v2.json --recovery-verification docs/verification/multiplayer-20261022/hard-strength-recovery-v2-r1.json
node web/tools/experiments/hard-strength-launch-v2.mjs --root local_artifacts/multiplayer-20261023/hard-strength-v2
node web/tools/experiments/verify-hard-strength-v2.mjs local_artifacts/multiplayer-20261023/hard-strength-v2 docs/verification/multiplayer-20261022/hard-strength-v2-native-audit-r1.json
```

Create `PAUSE` or `STOP` in the run directory to request control. Resume only through the same launcher with `--resume`, within the original deadline. Completed artifacts and failed receipts must remain unchanged.

## Known limitation

The parent's separate 18-position timing run reported all decisions within 656.394 ms and legal. However, all nine size-15 positions with 4–6 players completed zero root comparisons and retained the linear fallback. This arena therefore does not assume V2 solved multiplayer strength; it tests the actual frozen candidate as it is. A future root-validation optimization is a separate candidate and cannot silently change this run.
