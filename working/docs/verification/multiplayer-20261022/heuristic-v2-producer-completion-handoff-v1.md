# Heuristic v2 producer completion handoff

The real `heuristic-distillation-unqualified-v2` producer completed within its original 7,200-second absolute budget. Its supervisor recorded 624,807 ms elapsed, 19 attempts, zero abnormal exits, and zero no-progress exits. No producer restart or producer `verify` invocation was used for this handoff.

| Item | Count |
| --- | ---: |
| Reused complete cells | 1,659 |
| Reused labels | 93 |
| New complete cells | 213 |
| New exhausted cells | 0 |
| New labels | 16 |
| Total labels | 109 |
| Fit-eligible labels | 108 |

The read-only completion checker verified 5,726 source hash entries, 3,962 artifact references, and 5,727 distinct inputs. It checked the existing seals, protocol identity, union references, counters, original budget, and terminal supervisor/guard/watcher states. It did not reconstruct targets or read heldout bodies.

Verification command (repository root):

```text
node web/tools/verify-multiplayer-heuristic-v2-completion-receipt.mjs local_artifacts/multiplayer-20261023/heuristic-distillation-unqualified-v2 docs/verification/multiplayer-20261022/heuristic-v2-producer-completion-readonly-v1.json
```

The first invocation failed because this newly written checker read `union.identity` instead of the existing schema's `union.protocolRef.identity`. Only the checker was corrected; producer source, frozen inputs and data artifacts remained unchanged. The failed `heuristic-v2-completion-readonly-r1` invocation and logs remain under `local_artifacts/multiplayer-20261023`. The separate r2 invocation exited 0 in 2,755 ms under a 60,000 ms external limit; checker elapsed time was 2,544 ms.

| Artifact | SHA256 |
| --- | --- |
| `local_artifacts/multiplayer-20261023/heuristic-distillation-unqualified-v2/union-manifest.json` | `3d6398c81d84f79dfee77d0eb2864365a585a597a3bfc34d6a2769575781443d` |
| `local_artifacts/multiplayer-20261023/heuristic-distillation-unqualified-v2/verification.json` | `da861f01b0b8cc291275463639a5abc93a52b19a11b433eee23fd3981c2c61bb` |
| `docs/verification/multiplayer-20261022/heuristic-v2-producer-completion-readonly-v1.json` | `e081e96267716d953aa445e124ca03baa17d5ad779774a60f831c085a5ac2ea8` |
| `docs/verification/multiplayer-20261022/heuristic-v2-completion-process-observation-v1.json` | `9960468cc379bb0611e8813143d2feeb3089bc8283afdb06750204af097de212` |
| `web/tools/verify-multiplayer-heuristic-v2-completion-receipt.mjs` | `cdfd1f6b0f1a09c18e9d29c4a1696292247c03a855676a90a5429a261c24db12` |

At 2026-10-23 08:13:30 Asia/Shanghai, a point-in-time CIM observation found zero matching Node processes for this run and completion checker. CPU/I/O ownership was explicitly handed to the training agent, which acknowledged assembly, independent target audit, and loader verification before the parent agent's reserved short performance window and subsequent training cost/cold-validation work.

These are unqualified heuristic candidate labels. `teacherQualified=false`, `strengthVerified=false`, `productionPromoted=false`, and `candidateOnly=true` remain in force. Producer completion and integrity do not establish independent target correctness, fitting completion, numerical parity, playing strength, promotion, or AI move latency.
