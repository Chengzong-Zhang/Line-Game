# Actual v2 candidate fitting and numerical verification

The real v2 run completed 400 updates and all 16 scheduled candidate validations.
The frozen validation rule selected update 325. Its export passed Float32,
CPU/CUDA and actual Node inference checks. It remains an **unqualified heuristic
candidate**: `teacherQualified=false`, `strengthVerified=false`,
`productionPromoted=false`, `candidateOnly=true`.

The compact machine-readable evidence is
`heuristic-training-scope300-v2-r1-summary.json` (SHA256
`9dc792e20a4d98f7c69bb34902be1d3033522b78086ccfeffb94a553c5978e28`).
It retains every candidate's two validation metrics, all execution attempts,
source/config/evidence hashes, sampling counts and the exact numerical command.
Raw training states, episodes and exported assets remain local.

## Data, lineage and fixed selection

The accepted real assembly contains 3,431 samples from 129 episodes. The fit
continued the fixed multiplayer GNN parent whose asset SHA256 is
`34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a`.
The two-player SAC policy enters through existing replay/distillation labels;
its incompatible MLP tensors were not copied into the GNN. Across the 400
executed updates, sampling used 240 new heuristic updates, 120 old multiplayer
replay updates and 40 SAC replay updates.

The selected candidate is the minimum saved late conditional validation CE,
with earlier step as the tie-breaker. No game outcomes or post-hoc candidate
selection entered this decision.

| Saved state | New conditional validation CE | Old full-legal validation CE |
| --- | ---: | ---: |
| Parent baseline | 2.199431434 | 1.841747327 |
| Selected update 325 | 1.627553646 | 2.285482030 |
| Final update 400 | 1.633845113 | 2.270738605 |

The new-target validation loss decreased while the old-data validation loss
increased. This retention regression must be considered alongside any future
game results. These losses do not establish playing strength, calibrated win
probabilities, or an ordering of the four difficulty levels.

## Complete execution and recovery record

Run: `local_artifacts/multiplayer-20261023/heuristic-training-scope300-v2-r1`.
Training identity:
`d17dbeae3ef0d59aa4348052761572efc9590e8d811c78b791dbb9f7be91cf6e`.
The original 7,200-second deadline was unchanged. The supervisor completed
1,357.026 seconds after budget creation, with five attempts, two abnormal exits
and zero exits without progress.

| Attempt | Committed updates before / after | Full host interval | Exit |
| --- | --- | ---: | --- |
| 1 | 0 / 100 | 296.575 s | Cooperative code 75 |
| 2 | 100 / 200 | 300.697 s | Code 75, also marked `WORKER_TIMEOUT` |
| 3 | 200 / 296 | 306.990 s | `WORKER_TIMEOUT`, `SIGKILL` |
| 4 | 296 / 400 | 304.927 s | `WORKER_TIMEOUT`, `SIGKILL` |
| 5 | 400 / 400 | 124.764 s | Exit 0; final candidate validation and receipt |

The timeout intervals include cancellation/finalization overhead; they are
not evidence that every worker naturally exited inside 300 seconds. Attempts
3 and 4 resumed their committed states. All 400 updates were preserved, and
the final attempt completed the pending update-400 validation without adding
updates. The final supervisor status was `COMPLETE`, its worker PID was null,
and the guard recorded `COMPLETE_BEFORE_ORIGINAL_DEADLINE`. A subsequent Windows
process inventory found no Node/Python processes matching the training or
numerical run roots.

## Export and inference evidence

Candidate package:
`local_artifacts/multiplayer-20261023/heuristic-numerics-scope300-v2-r1`.

- Model: `multiplayer-ultimate-heuristic-unqualified-v2-candidate`, update 325.
- Asset SHA256: `03ce98c82fdd79d1fe9521d0231ed3c77c6e0dd9841d4a9d7e8e025fbf7906f0`.
- Package manifest SHA256: `c4a93e37b813a170a3d33250e61ec570b293e57fdb6c6c7c3d32705c092e7926`.
- Numerical receipt: `heuristic-numerics-scope300-v2-r1.json`, SHA256
  `ad7489762543eb2229295196d9f46d04e9c9adf99d9d5b2edfdd44d0ca5aa485`.
- 96 probes cover all 3–6-player / 5–15-board cells; real engine legal masks
  and state preservation passed.
- Float32 round-trip bytes and frozen head parameters are identical. The
  trained backbone changed, so frozen head parameters do not imply unchanged
  value or PASS predictions.
- Maximum CPU/CUDA logit error: `1.2367963790893555e-6`; maximum Node logit
  error: `1.1324882507324219e-6`.
- Numerical process: 145.203 seconds internally, 150.938 seconds externally;
  exit 0, no timeout, child reaped, verifier source unchanged.

The numerical rehash helper passed five stdlib-only checks before the actual
candidate run. Both initial and final input passes reread complete content with
eight threads and no cross-pass cache. The full model, saved-metric comparison,
candidate selection and Node parity tolerances were not weakened.

Teacher qualification, the frozen 32-game comparison, browser timing and
Ultimate admission remain separate gates. No production assets were replaced
by this fitting or numerical procedure.
