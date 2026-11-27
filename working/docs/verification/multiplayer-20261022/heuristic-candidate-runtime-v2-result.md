# Real candidate runtime composition v2

The single real-candidate attempt passed **133 checks** with `fixture:false` and `PASS_HEURISTIC_CANDIDATE_RUNTIME_V2`. No synthetic-only run or retry was performed. This is composition correctness, not playing-strength, browser, product-admission or deployment evidence.

Receipt: `heuristic-runtime-v2-real-r1.json`, SHA256 `637c4c26f8fb926bceb818291e4f1755911221720f5efbdae31628847c08a9ea`. The sealed receipt records the complete source closure, candidate identity, commands, per-case results and limitations. Both source and input rehashes passed.

The candidate came from `local_artifacts/multiplayer-20261023/heuristic-numerics-scope300-v2-r1`, selected update 325:

| Artifact | SHA256 |
| --- | --- |
| Candidate float32 asset | `03ce98c82fdd79d1fe9521d0231ed3c77c6e0dd9841d4a9d7e8e025fbf7906f0` |
| Output manifest | `c4a93e37b813a170a3d33250e61ec570b293e57fdb6c6c7c3d32705c092e7926` |
| Numerical verification | `ad7489762543eb2229295196d9f46d04e9c9adf99d9d5b2edfdd44d0ca5aa485` |

Four new JavaScript files passed one syntax-check pass before execution. The real composition run reused the numerical output's existing parity probes, checked exact priors and original Hard fixed-work behavior, and included synthetic tie/underflow/history boundaries, native terminal/PASS behavior, isolated admission, model/context binding, and both deadline outcomes. The two injected-clock checks confirmed that incomplete inference throws without a fabricated PASS and that an already established exact fallback survives root-search deadline exhaustion without extra budget. Canonical-lazy remained only a same-weight fixed-work control.

The four additional real-runtime opening checks produced these Node measurements. They are diagnostic rows, not a timing benchmark or browser acceptance:

| Players | Elapsed ms | Completed root comparisons |
| --- | ---: | ---: |
| 3 | 77.8901 | 12 |
| 4 | 650.1715 | 23 |
| 5 | 650.1044 | 24 |
| 6 | 650.1324 | 22 |

All four selected evaluations were `complete-response-prefix`. The runtime deadline is cooperative; these observed fractions of a millisecond past 650 ms are preserved rather than rounded into a hard time guarantee.

```powershell
node web/tools/experiments/verify-multiplayer-heuristic-candidate-runtime-v2.mjs --candidate-output local_artifacts/multiplayer-20261023/heuristic-numerics-scope300-v2-r1 --output docs/verification/multiplayer-20261022/heuristic-runtime-v2-real-r1.json --max-ms 110000
```

The parent allocated at most 120 seconds. The verifier used an internal 110-second limit to reserve cleanup; its measured elapsed was 13,265.8753 ms. The UTC observation before launch was 2026-10-23 02:35:59; the final process-inventory observation was 02:37:35, about 96 seconds including tool and coordination gaps. Session 46883 exited 0, and the final inventory contained no Node process running this verifier. The compute slot was returned to the parent for the arena recovery stage. No application source or original 32-game gate was changed.
